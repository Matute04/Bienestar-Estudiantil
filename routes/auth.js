const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const pool = require('../db/pool');
const { sendMail } = require('../utils/mailer');

const router = express.Router();

async function getRoleIdByName(client, nombre) {
  const r = await pool.query('SELECT id FROM roles WHERE nombre=$1', [nombre]);
  if (!r.rowCount) throw new Error('ROL_INVALIDO');
  return r.rows[0].id;
}

router.post('/register', async (req, res) => {
  const { 
    nombre, 
    email, 
    password, 
    rol = 'estudiante', 
    ci = null, 
    curso_id = null,
    tutor_nombre = null,
    tutor_email = null,
    cursos_orientador = []
  } = req.body || {};
  
  if (!nombre || !email || !password) return res.status(400).json({ error: 'FALTAN_DATOS' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const u = await client.query(
      `INSERT INTO usuarios (nombre, email, ci, activo)
       VALUES ($1,$2,$3,true)
       ON CONFLICT (email)
       DO UPDATE SET nombre=EXCLUDED.nombre, ci=EXCLUDED.ci, activo=true
       RETURNING id, email, nombre`,
      [nombre, email, ci]
    );
    const usuario = u.rows[0];

    const hash = await bcrypt.hash(password, 10);
    await client.query(
      `INSERT INTO credenciales_locales (usuario_id, email, password_hash)
       VALUES ($1,$2,$3)
       ON CONFLICT (usuario_id)
       DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash`,
      [usuario.id, usuario.email, hash]
    );

    const rolId = await getRoleIdByName(client, rol);
    await client.query(
      `INSERT INTO user_roles (usuario_id, rol_id)
       VALUES ($1,$2)
       ON CONFLICT (usuario_id, rol_id) DO NOTHING`,
      [usuario.id, rolId]
    );

    if (rol === 'estudiante') {
      await client.query(
        `INSERT INTO perfil_estudiante (usuario_id, curso_id, tutor_nombre, tutor_email)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (usuario_id) 
         DO UPDATE SET 
           curso_id = EXCLUDED.curso_id,
           tutor_nombre = EXCLUDED.tutor_nombre,
           tutor_email = EXCLUDED.tutor_email`,
        [usuario.id, curso_id, tutor_nombre, tutor_email]
      );
    } 
    else if (rol === 'orientador') {
      await client.query(
        `INSERT INTO perfil_orientador (usuario_id)
         VALUES ($1)
         ON CONFLICT (usuario_id) DO NOTHING`,
        [usuario.id]
      );

      const diasSemana = [1, 2, 3, 4, 5];
      for (const dia of diasSemana) {
        await client.query(
          `INSERT INTO disponibilidad_orientador (orientador_id, dia_semana, hora_inicio, hora_fin, activo)
           VALUES ($1, $2, '08:00', '12:00', true)
           ON CONFLICT (orientador_id, dia_semana, hora_inicio) DO NOTHING`,
          [usuario.id, dia]
        );

        await client.query(
          `INSERT INTO disponibilidad_orientador (orientador_id, dia_semana, hora_inicio, hora_fin, activo)
           VALUES ($1, $2, '14:00', '17:00', true)
           ON CONFLICT (orientador_id, dia_semana, hora_inicio) DO NOTHING`,
          [usuario.id, dia]
        );
      }
      
      if (Array.isArray(cursos_orientador) && cursos_orientador.length > 0) {
        for (const cur_id of cursos_orientador) {
          await client.query(
            `INSERT INTO orientador_cursos (orientador_id, curso_id)
             VALUES ($1, $2)
             ON CONFLICT (orientador_id, curso_id) DO NOTHING`,
            [usuario.id, parseInt(cur_id)]
          );
        }
      }
    } 
    else if (rol === 'direccion') {
      await client.query(
        `INSERT INTO perfil_direccion (usuario_id)
         VALUES ($1)
         ON CONFLICT (usuario_id) DO NOTHING`,
        [usuario.id]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      ok: true,
      usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol }
    });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[REGISTER]', e);
    if (String(e.message).toLowerCase().includes('duplicate key')) {
      return res.status(409).json({ error: 'EMAIL_YA_REGISTRADO' });
    }
    res.status(400).json({ error: e.message || 'REGISTER_ERROR' });
  } finally {
    client.release();
  }
});

router.post('/login', async (req, res) => {
  const { email, password, rol } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'FALTAN_DATOS' });

  try {
    const r = await pool.query(
      `SELECT u.id, u.nombre, u.email, u.activo,
              cl.password_hash,
              array_agg(r2.nombre ORDER BY r2.nombre) AS roles
       FROM usuarios u
       JOIN credenciales_locales cl ON cl.usuario_id = u.id
       LEFT JOIN user_roles ur ON ur.usuario_id = u.id
       LEFT JOIN roles r2 ON r2.id = ur.rol_id
       WHERE u.email = $1
       GROUP BY u.id, u.nombre, u.email, u.activo, cl.password_hash`,
      [email]
    );

    if (!r.rowCount) {
      return res.status(400).json({ error: 'CREDENCIALES_INVALIDAS' });
    }

    const u = r.rows[0];
    if (!u.activo) return res.status(403).json({ error: 'USUARIO_INACTIVO' });

    const ok = await bcrypt.compare(password, u.password_hash);
    if (!ok) return res.status(400).json({ error: 'CONTRASEÑA INCORRECTA' });

    const userRoles = u.roles || [];
    if (rol) {
      const rolNormalizado = rol.trim().toLowerCase();
      const tieneRol = userRoles.some(r => r && r.trim().toLowerCase() === rolNormalizado);
      if (!tieneRol) {
        return res.status(403).json({ error: 'ACCESO_DENEGADO', message: `No tienes permisos de ${rol}`, roles: userRoles });
      }
    }

    res.json({ ok: true, user: { id: u.id, nombre: u.nombre, email: u.email, roles: userRoles } });
  } catch (e) {
    console.error('[LOGIN] Error:', e);
    res.status(500).json({ error: 'LOGIN_ERROR', details: e.message });
  }
});

router.post('/bulk-upsert', async (req, res) => {
  const { rows = [] } = req.body || {};
  if (!Array.isArray(rows) || rows.length === 0) return res.status(400).json({ error: 'SIN_FILAS' });

  const client = await pool.connect();
  let ok = 0, fail = 0, errors = [];
  try {
    await client.query('BEGIN');

    const rolesCache = new Map();
    const cursosByName = new Map();
    const cursosById = new Map();
    const { rows: cursos } = await client.query('SELECT id, nombre FROM cursos');
    cursos.forEach(c => { cursosById.set(String(c.id), c.id); cursosByName.set(c.nombre.trim().toLowerCase(), c.id); });

    async function getRolId(nombre) {
      const key = nombre.trim().toLowerCase();
      if (rolesCache.has(key)) return rolesCache.get(key);
      const r = await client.query('SELECT id FROM roles WHERE LOWER(nombre)=$1', [key]);
      if (!r.rowCount) throw new Error(`ROL_INVALIDO: ${nombre}`);
      const id = r.rows[0].id;
      rolesCache.set(key, id);
      return id;
    }

    for (const raw of rows) {
      try {
        const nombre = String(raw.nombre || '').trim();
        const email  = String(raw.email || '').trim().toLowerCase();
        const rol    = String(raw.rol || '').trim().toLowerCase();
        const ci     = raw.ci ? String(raw.ci).trim() : null;
        const pass   = raw.password ? String(raw.password) : '123456';
        const curso  = raw.curso != null ? String(raw.curso).trim() : '';
        const tutor_nombre = raw.tutor_nombre ? String(raw.tutor_nombre).trim() : null;
        const tutor_email = raw.tutor_email ? String(raw.tutor_email).trim().toLowerCase() : null;

        if (!nombre || !email || !rol) throw new Error('FALTAN_DATOS_FILA');

        const u = await client.query(
          `INSERT INTO usuarios (nombre, email, ci, activo)
           VALUES ($1,$2,$3,true)
           ON CONFLICT (email)
           DO UPDATE SET nombre=EXCLUDED.nombre, ci=EXCLUDED.ci, activo=true
           RETURNING id, email`,
          [nombre, email, ci]
        );
        const userId = u.rows[0].id;

        const hash = await bcrypt.hash(pass, 10);
        await client.query(
          `INSERT INTO credenciales_locales (usuario_id, email, password_hash)
           VALUES ($1,$2,$3)
           ON CONFLICT (usuario_id)
           DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash`,
          [userId, email, hash]
        );

        const rolId = await getRolId(rol);
        await client.query(
          `INSERT INTO user_roles (usuario_id, rol_id)
           VALUES ($1,$2) ON CONFLICT (usuario_id, rol_id) DO NOTHING`,
          [userId, rolId]
        );

        if (rol === 'estudiante') {
          let cursoId = null;
          if (curso) {
            if (/^\d+$/.test(curso) && cursosById.has(curso)) { cursoId = cursosById.get(curso); }
            else {
              const key = curso.toLowerCase();
              if (!cursosByName.has(key)) {
                const ins = await client.query(
                  `INSERT INTO cursos (nombre) VALUES ($1)
                   ON CONFLICT (nombre) DO NOTHING
                   RETURNING id`, [curso]
                );
                cursoId = ins.rowCount ? ins.rows[0].id :
                  (await client.query('SELECT id FROM cursos WHERE nombre=$1',[curso])).rows[0].id;
                cursosByName.set(key, cursoId);
                cursosById.set(String(cursoId), cursoId);
              } else { cursoId = cursosByName.get(key); }
            }
          }
          await client.query(
            `INSERT INTO perfil_estudiante (usuario_id, curso_id, tutor_nombre, tutor_email)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (usuario_id) 
             DO UPDATE SET 
               curso_id = EXCLUDED.curso_id,
               tutor_nombre = EXCLUDED.tutor_nombre,
               tutor_email = EXCLUDED.tutor_email`,
            [userId, cursoId, tutor_nombre, tutor_email]
          );
        } else if (rol === 'orientador') {
          await client.query(
            `INSERT INTO perfil_orientador (usuario_id)
             VALUES ($1)
             ON CONFLICT (usuario_id) DO NOTHING`,
            [userId]
          );

          const diasSemana = [1, 2, 3, 4, 5];
          for (const dia of diasSemana) {
            await client.query(
              `INSERT INTO disponibilidad_orientador (orientador_id, dia_semana, hora_inicio, hora_fin, activo)
               VALUES ($1, $2, '08:00', '12:00', true)
               ON CONFLICT (orientador_id, dia_semana, hora_inicio) DO NOTHING`,
              [userId, dia]
            );

            await client.query(
              `INSERT INTO disponibilidad_orientador (orientador_id, dia_semana, hora_inicio, hora_fin, activo)
               VALUES ($1, $2, '14:00', '17:00', true)
               ON CONFLICT (orientador_id, dia_semana, hora_inicio) DO NOTHING`,
              [userId, dia]
            );
          }
        } else if (rol === 'direccion') {
          await client.query(
            `INSERT INTO perfil_direccion (usuario_id)
             VALUES ($1)
             ON CONFLICT (usuario_id) DO NOTHING`,
            [userId]
          );
        }

        ok++;
      } catch (e) {
        fail++;
        errors.push({ fila: raw, error: e.message });
      }
    }

    await client.query('COMMIT');
    res.json({ ok, fail, errors });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[BULK]', e);
    res.status(400).json({ error: e.message || 'BULK_ERROR' });
  } finally {
    client.release();
  }
});

router.post('/forgot_password', async (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'EMAIL REQUERIDO' });

  try {
    const user = await pool.query('SELECT id FROM usuarios WHERE email = $1 AND activo = true', [email]);
    if (!user.rowCount) return res.json({ ok: true, message: 'Si el correo existe, recibirás un enlace de recuperación' });

    const token = crypto.randomBytes(32).toString('hex');
    const expira = new Date(Date.now() + 3600000);

    await pool.query(
      `UPDATE credenciales_locales SET reset_token = $1, reset_expira = $2 WHERE usuario_id = $3`,
      [token, expira, user.rows[0].id]
    );

    const baseUrl = process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;
    const link = `${baseUrl}/reset_password.html?token=${token}`;

    try {
      await sendMail({
        to: email,
        subject: 'Recupera tu contraseña',
        html: `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto">
                <h2>Recuperar contraseña</h2>
                <p>Usa este enlace (expira en 1 hora):</p>
                <p><a href="${link}" style="display:inline-block;padding:10px 16px;background:#16a34a;color:#fff;border-radius:8px;text-decoration:none">Restablecer contraseña</a></p>
                <p style="font-size:12px;color:#6b7280;word-break:break-all">${link}</p>
               </div>`
      });
    } catch (e) { console.error('[MAIL_ERROR]', e); }

    res.json({ ok: true, message: 'Si el correo existe, recibirás un enlace de recuperación', dev_token: process.env.APP_ENV === 'local' ? token : undefined });
  } catch (e) {
    console.error('[FORGOT_PASSWORD]', e);
    res.status(500).json({ error: 'ERROR SERVIDOR' });
  }
});

router.post('/verify_reset_token', async (req, res) => {
  const { token } = req.body || {};
  if (!token) return res.status(400).json({ error: 'TOKEN REQUERIDO' });

  try {
    const r = await pool.query(
      'SELECT u.email FROM credenciales_locales cl JOIN usuarios u ON u.id = cl.usuario_id WHERE cl.reset_token = $1 AND cl.reset_expira > NOW()',
      [token]
    );

    if (!r.rowCount) return res.status(400).json({ error: 'TOKEN INVALIDO O EXPIRADO' });
    res.json({ ok: true, email: r.rows[0].email });
  } catch (e) {
    console.error('[VERIFY_RESET_TOKEN]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.post('/reset_password', async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword) return res.status(400).json({ error: 'DATOS INCOMPLETOS' });
  if (newPassword.length < 8) return res.status(400).json({ error: 'CONTRASEÑA MUY CORTA' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query(
      'SELECT usuario_id FROM credenciales_locales WHERE reset_token = $1 AND reset_expira > NOW()',
      [token]
    );

    if (!r.rowCount) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'TOKEN_INVALIDO O EXPIRADO' }); }

    const userId = r.rows[0].usuario_id;
    const hash = await bcrypt.hash(newPassword, 10);
    await client.query(
      'UPDATE credenciales_locales SET password_hash = $1, reset_token = NULL, reset_expira = NULL WHERE usuario_id = $2',
      [hash, userId]
    );

    await client.query('COMMIT');
    res.json({ ok: true, message: 'Contraseña actualizada correctamente' });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[RESET_PASSWORD]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  } finally { client.release(); }
});

router.get('/roles', async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, nombre FROM roles ORDER BY nombre');
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ROLES_ERROR' });
  }
});

module.exports = router;