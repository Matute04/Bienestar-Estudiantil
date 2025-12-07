const express = require('express');
const crypto = require('crypto');
const axios = require('axios');
const pool = require('../db/pool');
const PDFDocument = require('pdfkit');

const router = express.Router();
const BASE_URL = process.env.APP_BASE_URL || 'http://localhost:3000';

const citasRouter = require('./citas');

function nivelPorReglas(reglasJson, puntaje100) {
  const def = { bajo: '>=60', medio: '40-59.99', alto: '<40' };
  const reglas = reglasJson || def;
  
  const test = (expr) => {
    if (!expr) return false;
    const e = String(expr).replace(/\s/g, '');
    if (e.includes('-')) {
      const [a, b] = e.split('-').map(Number);
      return puntaje100 >= a && puntaje100 <= b;
    }
    if (e.startsWith('>=')) return puntaje100 >= Number(e.slice(2));
    if (e.startsWith('<=')) return puntaje100 <= Number(e.slice(2));
    if (e.startsWith('>'))  return puntaje100 >  Number(e.slice(1));
    if (e.startsWith('<'))  return puntaje100 <  Number(e.slice(1));
    return false;
  };
  
  if (test(reglas.bajo))  return 'bajo';
  if (test(reglas.medio)) return 'medio';
  if (test(reglas.alto))  return 'alto';
  
  return (puntaje100 >= 60) ? 'bajo' : (puntaje100 >= 40 ? 'medio' : 'alto');
}

router.get('/courses', async (_req, res) => {
  try {
    const { rows } = await pool.query(`SELECT id, nombre FROM cursos ORDER BY id`);
    res.set('Cache-Control', 'no-store');
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'COURSES_ERROR' });
  }
});

router.get('/students', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.email, pe.curso_id, c.nombre AS curso
         FROM usuarios u
         JOIN user_roles ur ON ur.usuario_id = u.id
         JOIN roles r       ON r.id = ur.rol_id AND r.nombre='estudiante'
         LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
         LEFT JOIN cursos c ON c.id = pe.curso_id
        WHERE u.activo = true
        ORDER BY c.nombre NULLS LAST, u.nombre`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'DB_ERROR' });
  }
});

router.get('/surveys', async (_req, res) => {
  try {
    const { rows } = await pool.query(`SELECT id, titulo, activa FROM encuestas ORDER BY id DESC`);
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'LIST_SURVEYS_ERROR' });
  }
});

router.get('/orientador/encuestas', async (req, res) => {
  try {
    const { rows: encuestas } = await pool.query(`
      SELECT 
        e.id,
        e.titulo,
        e.activa,
        e.creada_en,
        p.nombre as periodo_nombre,
        COUNT(DISTINCT ep.pregunta_id) as total_preguntas,
        COUNT(DISTINCT r.id) as total_respuestas,
        COUNT(DISTINCT r.usuario_id) as estudiantes_respondieron
      FROM encuestas e
      LEFT JOIN periodos p ON p.id = e.periodo_id
      LEFT JOIN encuesta_preguntas ep ON ep.encuesta_id = e.id
      LEFT JOIN respuestas r ON r.encuesta_id = e.id
      GROUP BY e.id, e.titulo, e.activa, e.creada_en, p.nombre
      ORDER BY e.creada_en DESC
    `);
    
    res.json(encuestas);
  } catch (e) {
    console.error('[LISTAR_ENCUESTAS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.put('/orientador/encuestas/:id/toggle', async (req, res) => {
  try {
    const encuestaId = parseInt(req.params.id);
    const { activa } = req.body;
    
    if (activa) {
      await pool.query(`UPDATE encuestas SET activa = false WHERE id != $1`, [encuestaId]);
    }
    
    const result = await pool.query(
      `UPDATE encuestas SET activa = $1 WHERE id = $2 RETURNING *`,
      [activa, encuestaId]
    );
    
    if (!result.rowCount) {
      return res.status(404).json({ error: 'ENCUESTA_NO_ENCONTRADA' });
    }
    
    res.json({ 
      ok: true, 
      message: activa ? 'Encuesta activada' : 'Encuesta desactivada',
      encuesta: result.rows[0]
    });
  } catch (e) {
    console.error('[TOGGLE_ENCUESTA]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/orientador/encuestas/:id/detalle', async (req, res) => {
  try {
    const encuestaId = parseInt(req.params.id);
    
    const encuesta = await pool.query(`
      SELECT 
        e.id, e.titulo, e.activa, e.creada_en,
        p.nombre as periodo_nombre
      FROM encuestas e
      LEFT JOIN periodos p ON p.id = e.periodo_id
      WHERE e.id = $1
    `, [encuestaId]);
    
    if (!encuesta.rowCount) {
      return res.status(404).json({ error: 'ENCUESTA_NO_ENCONTRADA' });
    }
    
    const preguntas = await pool.query(`
      SELECT 
        p.id, p.texto, p.tipo, p.max_puntos,
        ep.peso
      FROM encuesta_preguntas ep
      JOIN preguntas p ON p.id = ep.pregunta_id
      WHERE ep.encuesta_id = $1
      ORDER BY p.id
    `, [encuestaId]);
    
    const stats = await pool.query(`
      SELECT 
        COUNT(DISTINCT r.usuario_id)::int as total_estudiantes,
        COUNT(DISTINCT CASE WHEN r.nivel = 'alto' THEN r.usuario_id END)::int as alto_riesgo,
        COUNT(DISTINCT CASE WHEN r.nivel = 'medio' THEN r.usuario_id END)::int as medio_riesgo,
        COUNT(DISTINCT CASE WHEN r.nivel = 'bajo' THEN r.usuario_id END)::int as bajo_riesgo,
        AVG(r.puntaje)::numeric(10,2) as promedio_puntaje
      FROM respuestas r
      WHERE r.encuesta_id = $1
    `, [encuestaId]);
    
    res.json({
      encuesta: encuesta.rows[0],
      preguntas: preguntas.rows,
      estadisticas: stats.rows[0] || { 
        total_estudiantes: 0, 
        alto_riesgo: 0, 
        medio_riesgo: 0, 
        bajo_riesgo: 0,
        promedio_puntaje: 0
      }
    });
  } catch (e) {
    console.error('[DETALLE_ENCUESTA]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.post('/orientador/encuestas/:id/generar-links', async (req, res) => {
  try {
    const encuestaId = parseInt(req.params.id);
    const { curso_id, horas_validez = 72 } = req.body;
    
    const vence = new Date(Date.now() + Number(horas_validez) * 3600 * 1000);
    
    let query = `
      SELECT u.id AS usuario_id, u.email, u.nombre
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r ON r.id = ur.rol_id AND r.nombre = 'estudiante'
      WHERE u.activo = true
    `;
    
    const params = [];
    if (curso_id) {
      query += ` AND EXISTS (
        SELECT 1 FROM perfil_estudiante pe 
        WHERE pe.usuario_id = u.id AND pe.curso_id = $1
      )`;
      params.push(curso_id);
    }
    
    const { rows: estudiantes } = await pool.query(query, params);
    
    const links = [];
    for (const est of estudiantes) {
      const pin = String(100000 + Math.floor(Math.random() * 900000));
      const suffix = crypto.randomBytes(14).toString('hex');
      const token = pin + suffix;
      
      await pool.query(
        `INSERT INTO tokens_encuesta (usuario_id, encuesta_id, token, vence_en, usado)
         VALUES ($1, $2, $3, $4, false)
         ON CONFLICT (usuario_id, encuesta_id)
         DO UPDATE SET token=EXCLUDED.token, vence_en=EXCLUDED.vence_en, usado=false, creado_en=now()`,
        [est.usuario_id, encuestaId, token, vence]
      );
      
      links.push({
        usuario_id: est.usuario_id,
        nombre: est.nombre,
        email: est.email,
        pin,
        link: `${BASE_URL}/survey.html?token=${token}`
      });
    }
    
    res.json({ 
      ok: true, 
      count: links.length, 
      links,
      mensaje: `Se generaron ${links.length} links válidos por ${horas_validez}h`
    });
  } catch (e) {
    console.error('[GENERAR_LINKS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/surveys/by-token/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim().toLowerCase();
    const isPin = /^\d{6}$/.test(token);
    
    let tk;
    if (isPin) {
      tk = await pool.query(
        `SELECT t.usuario_id, t.encuesta_id, t.usado, t.token,
                (t.vence_en > NOW()) AS valido,
                u.nombre AS estudiante
         FROM tokens_encuesta t
         JOIN usuarios u ON u.id = t.usuario_id
         WHERE LEFT(t.token, 6) = $1 
         LIMIT 1`,
        [token]
      );
    } else {
      tk = await pool.query(
        `SELECT t.usuario_id, t.encuesta_id, t.usado, t.token,
                (t.vence_en > NOW()) AS valido,
                u.nombre AS estudiante
         FROM tokens_encuesta t
         JOIN usuarios u ON u.id = t.usuario_id
        WHERE LOWER(t.token) = $1
        LIMIT 1`,
        [token]
      );
    }
    
    if (!tk.rowCount) return res.status(400).json({ error: 'TOKEN_INVALIDO_O_VENCIDO' });
    const T = tk.rows[0];
    if (T.usado || !T.valido) return res.status(400).json({ error: 'TOKEN_INVALIDO_O_VENCIDO' });

    const pq = await pool.query(
      `SELECT p.id, p.texto, p.max_puntos
         FROM encuesta_preguntas ep
         JOIN preguntas p ON p.id = ep.pregunta_id
        WHERE ep.encuesta_id = $1
        ORDER BY p.id`,
      [T.encuesta_id]
    );

    res.json({
      estudiante: T.estudiante,
      usuario_id: T.usuario_id,
      encuesta_id: T.encuesta_id,
      token: T.token,
      preguntas: pq.rows.map(r => ({
        id: Number(r.id),
        texto: r.texto,
        max_puntos: Number(r.max_puntos),
      })),
    });
  } catch {
    res.status(500).json({ error: 'LOAD_SURVEY_ERROR' });
  }
});

router.post('/surveys', async (req, res) => {
  const client = await pool.connect();
  try {
    const { titulo, periodo_id = null, preguntas = [], reglas = null } = req.body || {};
    if (!titulo || !Array.isArray(preguntas)) return res.status(400).json({ error: 'BAD_REQUEST' });

    await client.query('BEGIN');

    const enc = await client.query(
      `INSERT INTO encuestas (titulo, periodo_id, activa)
       VALUES ($1,$2,true) RETURNING id`,
      [titulo, periodo_id]
    );
    const encuestaId = enc.rows[0].id;

    for (const p of preguntas) {
      const q = await client.query(
        `INSERT INTO preguntas (texto, tipo, max_puntos, activo)
         VALUES ($1,$2,$3,true) RETURNING id`,
        [p.texto, p.tipo || 'escala', Number(p.max_puntos ?? 5)]
      );
      await client.query(
        `INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso)
         VALUES ($1,$2,$3)`,
        [encuestaId, q.rows[0].id, Number(p.peso ?? 1)]
      );
    }

    const reglasJson = reglas || { alto: '>=80', medio: '50-79.99', bajo: '<50' };
    await client.query(
      `INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
       VALUES ($1,1,$2::jsonb)`,
      [encuestaId, JSON.stringify(reglasJson)]
    );

    await client.query('COMMIT');
    res.status(201).json({ id: encuestaId });
  } catch {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'CREATE_SURVEY_ERROR' });
  } finally {
    client.release();
  }
});

router.post('/surveys/:id/links', async (req, res) => {
  const encuestaId = Number(req.params.id);
  const {
    curso_id = null,
    curso_nombre = null,
    usuario_ids = null,
    todos = false,
    horas_validez = 72,
  } = req.body || {};
  if (!encuestaId) return res.status(400).json({ error: 'BAD_REQUEST' });

  const vence = new Date(Date.now() + Number(horas_validez) * 3600 * 1000);

  try {
    let alumnos = [];

    if (Array.isArray(usuario_ids) && usuario_ids.length) {
      const { rows } = await pool.query(
        `SELECT u.id AS usuario_id, u.email
           FROM usuarios u
           JOIN user_roles ur ON ur.usuario_id = u.id
           JOIN roles r ON r.id = ur.rol_id AND r.nombre='estudiante'
          WHERE u.activo=true AND u.id = ANY($1::int[])`,
        [usuario_ids.map(Number)]
      );
      alumnos = rows;
    } else if (curso_id || curso_nombre) {
      let filtro = curso_id ? `pe.curso_id = $1` : `c.nombre = $1`;
      const valor = curso_id ? Number(curso_id) : String(curso_nombre);
      const { rows } = await pool.query(
        `SELECT u.id AS usuario_id, u.email
           FROM usuarios u
           JOIN user_roles ur ON ur.usuario_id = u.id
           JOIN roles r       ON r.id = ur.rol_id AND r.nombre='estudiante'
           JOIN perfil_estudiante pe ON pe.usuario_id = u.id
           JOIN cursos c ON c.id = pe.curso_id
          WHERE u.activo=true AND ${filtro}`,
        [valor]
      );
      alumnos = rows;
    } else if (todos) {
      const { rows } = await pool.query(
        `SELECT u.id AS usuario_id, u.email
           FROM usuarios u
           JOIN user_roles ur ON ur.usuario_id = u.id
           JOIN roles r ON r.id = ur.rol_id AND r.nombre='estudiante'
          WHERE u.activo=true`
      );
      alumnos = rows;
    } else {
      return res.status(400).json({ error: 'DEBES_ENVIAR_curso_id_o_curso_nombre_o_usuario_ids_o_todos' });
    }

    const out = [];
    for (const a of alumnos) {
      const pin = String(100000 + Math.floor(Math.random() * 900000));
      const suffix = crypto.randomBytes(14).toString('hex');
      const token = pin + suffix;
      
      await pool.query(
        `INSERT INTO tokens_encuesta (usuario_id, encuesta_id, token, vence_en, usado)
         VALUES ($1,$2,$3,$4,false)
         ON CONFLICT (usuario_id, encuesta_id)
         DO UPDATE SET token=EXCLUDED.token, vence_en=EXCLUDED.vence_en, usado=false, creado_en=now()`,
        [a.usuario_id, encuestaId, token, vence]
      );
      out.push({
        usuario_id: a.usuario_id,
        email: a.email,
        token,
        pin,
        link: `${BASE_URL}/survey.html?token=${token}`,
      });
    }
    res.json({ count: out.length, links: out });
  } catch {
    res.status(500).json({ error: 'CREATE_TOKENS_ERROR' });
  }
});

router.post('/submit', async (req, res) => {
  const client = await pool.connect();
  try {
    const { token, respuestas = [] } = req.body || {};
    if (!token || !Array.isArray(respuestas) || respuestas.length === 0) {
      return res.status(400).json({ error: 'BAD_REQUEST' });
    }

    const clean = String(token).trim().toLowerCase();
    await client.query('BEGIN');

    const tk = await client.query(
      `SELECT t.id, t.usuario_id, t.encuesta_id, t.vence_en, t.usado
         FROM tokens_encuesta t
        WHERE LOWER(t.token) = $1
        FOR UPDATE`,
      [clean]
    );
    if (!tk.rowCount) throw new Error('TOKEN_INVALIDO');
    const T = tk.rows[0];
    if (T.usado || new Date(T.vence_en) < new Date()) throw new Error('TOKEN_VENCIDO_O_USADO');

    const yaRespondio = await client.query(
      `SELECT id FROM respuestas 
       WHERE usuario_id = $1 
       AND encuesta_id = $2 
       AND enviado_en > NOW() - INTERVAL '7 days'`,
      [T.usuario_id, T.encuesta_id]
    );

    if (yaRespondio.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: 'YA_RESPONDIDO',
        mensaje: 'Ya completaste esta encuesta esta semana. Vuelve la próxima semana.'
      });
    }

    const m = await client.query(
      `SELECT ep.pregunta_id, ep.peso, p.max_puntos
         FROM encuesta_preguntas ep
         JOIN preguntas p ON p.id = ep.pregunta_id
        WHERE ep.encuesta_id=$1
        ORDER BY p.id`,
      [T.encuesta_id]
    );
    const meta = new Map(m.rows.map(r => [Number(r.pregunta_id), r]));

    const requeridas = m.rows.map(r => Number(r.pregunta_id));
    const provIds = new Set(respuestas.map(x => Number(x.pregunta_id)).filter(id => meta.has(id)));
    if (provIds.size !== requeridas.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: 'FORM_INCOMPLETO', 
        faltan: requeridas.filter(id => !provIds.has(id)) 
      });
    }

    const cab = await client.query(
      `INSERT INTO respuestas (usuario_id, encuesta_id, enviado_en)
       VALUES ($1, $2, now())
       RETURNING id, enviado_en`,
      [T.usuario_id, T.encuesta_id]
    );
    const respuestaId = cab.rows[0].id;
    const fechaRespuesta = cab.rows[0].enviado_en;

    let suma = 0, maxPond = 0;
    for (const r of respuestas) {
      const info = meta.get(Number(r.pregunta_id));
      if (!info) continue;
      const valorNum = Math.max(0, Math.min(Number(r.valor) || 0, Number(info.max_puntos)));
      await client.query(
        `INSERT INTO respuestas_detalle (respuesta_id, pregunta_id, valor, puntos)
         VALUES ($1,$2,$3,$4)`,
        [respuestaId, Number(r.pregunta_id), String(r.valor), valorNum]
      );
      suma += valorNum * Number(info.peso);
      maxPond += Number(info.max_puntos) * Number(info.peso);
    }

    const puntaje100 = maxPond > 0 ? Math.round((suma / maxPond) * 100) : 0;

    const rg = await client.query(
      `SELECT reglas_json
         FROM reglas_clasificacion
        WHERE encuesta_id=$1
        ORDER BY vigente_desde DESC, id DESC
        LIMIT 1`,
      [T.encuesta_id]
    );
    const reglasJson = rg.rowCount ? rg.rows[0].reglas_json : null;
    const nivel = nivelPorReglas(reglasJson, puntaje100);

    await client.query(
      `UPDATE respuestas SET puntaje=$1, nivel=$2 WHERE id=$3`, 
      [puntaje100, nivel, respuestaId]
    );
    await client.query(`UPDATE tokens_encuesta SET usado=true WHERE id=$1`, [T.id]);

    let nivelAlerta = null;
    let estadoAlerta = null;
    
    if (puntaje100 < 40) {
      nivelAlerta = 'alto';
      estadoAlerta = 'pendiente'; 
    } else if (puntaje100 < 60) {
      nivelAlerta = 'medio';
      estadoAlerta = null;
    } else {
      nivelAlerta = 'bajo';
      estadoAlerta = null;
    }

    if (nivelAlerta) {
      if (estadoAlerta) {
        await client.query(
          `INSERT INTO alertas (respuesta_id, usuario_id, nivel, estado, creada_en)
           VALUES ($1, $2, $3, $4, $5)`,
          [respuestaId, T.usuario_id, nivelAlerta, estadoAlerta, fechaRespuesta]
        );
      } else {
        await client.query(
          `INSERT INTO alertas (respuesta_id, usuario_id, nivel, creada_en)
           VALUES ($1, $2, $3, $4)`,
          [respuestaId, T.usuario_id, nivelAlerta, fechaRespuesta]
        );
      }
    }

    await client.query('COMMIT');

    try {
      await pool.query(
        `INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion)
         VALUES ($1, 10, 'completar_encuesta', 'Encuesta semanal completada')`,
        [T.usuario_id]
      );
    } catch (puntosErr) {
      console.error('[PUNTOS_ENCUESTA]', puntosErr);
    }

    res.json({ respuesta_id: respuestaId, puntaje: puntaje100, nivel });

    axios.post(
      `http://localhost:${process.env.PORT || 3000}/api/ai/generar-plan/${T.usuario_id}`,
      {},
      { timeout: 125000 }
    ).then(() => {
      console.log('[SUBMIT] ✅ Plan regenerado');
    }).catch(planError => {
      console.error('[SUBMIT] ⚠️ Error plan:', planError.message);
    });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message || 'SUBMIT_ERROR' });
  } finally {
    client.release();
  }
});

router.get('/alerts', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.nivel, a.estado, a.creada_en,
              u.id AS estudiante_id, u.nombre AS estudiante,
              pe.curso_id, c.nombre AS curso
         FROM alertas a
         JOIN usuarios u        ON u.id = a.usuario_id
         LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
         LEFT JOIN cursos c      ON c.id = pe.curso_id
        WHERE a.estado='pendiente'
        ORDER BY a.creada_en DESC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'ALERTS_ERROR' });
  }
});

router.get('/debug/token/:token', async (req, res) => {
  try {
    const clean = String(req.params.token || '').trim().toLowerCase();
    const { rows } = await pool.query(
      `SELECT t.token, t.usado, (t.vence_en > NOW()) AS valido,
              u.email, t.encuesta_id
         FROM tokens_encuesta t
         JOIN usuarios u ON u.id = t.usuario_id
        WHERE LOWER(t.token) = $1`,
      [clean]
    );
    if (!rows.length) return res.status(404).json({ found: false });
    res.json({ found: true, ...rows[0] });
  } catch {
    res.status(500).json({ error: 'DEBUG_TOKEN_ERROR' });
  }
});

router.get('/orientador/dashboard', async (_req, res) => {
  try {
    const estudiantes = await pool.query(`
      SELECT 
        COUNT(DISTINCT u.id)::int as total,
        COUNT(DISTINCT CASE WHEN r.puntaje < 40 THEN u.id END)::int as alto,
        COUNT(DISTINCT CASE WHEN r.puntaje >= 40 AND r.puntaje < 60 THEN u.id END)::int as medio,
        COUNT(DISTINCT CASE WHEN r.puntaje >= 60 THEN u.id END)::int as bajo
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r_role ON r_role.id = ur.rol_id AND r_role.nombre = 'estudiante'
      LEFT JOIN LATERAL (
        SELECT puntaje FROM respuestas WHERE usuario_id = u.id ORDER BY enviado_en DESC LIMIT 1
      ) r ON true
      WHERE u.activo = true
    `);
    
    res.json({
      estudiantes: estudiantes.rows[0] || { total: 0, alto: 0, medio: 0, bajo: 0 }
    });
  } catch (e) {
    console.error('[DASHBOARD_ORIENTADOR]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/alertas/dashboard', async (req, res) => {
  try {
    const { orientador_id } = req.query;
    
    let queryAlertas = `
      SELECT 
        COUNT(*)::int AS criticas,
        COUNT(CASE WHEN a.creada_en > NOW() - INTERVAL '24 hours' THEN 1 END)::int AS nuevas_hoy
      FROM alertas a
      JOIN usuarios u ON u.id = a.usuario_id
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      WHERE a.creada_en > NOW() - INTERVAL '7 days'
        AND a.nivel = 'alto'
        AND a.estado = 'pendiente'
    `;
    
    const paramsAlertas = [];
  
    if (orientador_id) {
      queryAlertas += `
        AND EXISTS (
          SELECT 1 FROM orientador_cursos oc
          WHERE oc.orientador_id = $1
            AND oc.curso_id = pe.curso_id
        )
      `;
      paramsAlertas.push(parseInt(orientador_id));
    }
    
    const alertasCriticas = await pool.query(queryAlertas, paramsAlertas);

    let queryEstudiantes = `
      SELECT 
        COUNT(DISTINCT u.id)::int as total,
        COUNT(DISTINCT CASE WHEN r.puntaje < 40 THEN u.id END)::int as alto,
        COUNT(DISTINCT CASE WHEN r.puntaje >= 40 AND r.puntaje < 60 THEN u.id END)::int as medio,
        COUNT(DISTINCT CASE WHEN r.puntaje >= 60 THEN u.id END)::int as bajo
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r_role ON r_role.id = ur.rol_id AND r_role.nombre = 'estudiante'
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN LATERAL (
        SELECT puntaje FROM respuestas WHERE usuario_id = u.id ORDER BY enviado_en DESC LIMIT 1
      ) r ON true
      WHERE u.activo = true
    `;
    
    const paramsEstudiantes = [];
  
    if (orientador_id) {
      queryEstudiantes += `
        AND EXISTS (
          SELECT 1 FROM orientador_cursos oc
          WHERE oc.orientador_id = $1
            AND oc.curso_id = pe.curso_id
        )
      `;
      paramsEstudiantes.push(parseInt(orientador_id));
    }

    const estadoEstudiantes = await pool.query(queryEstudiantes, paramsEstudiantes);

    const citasHoy = await pool.query(`
      SELECT c.id, c.hora, c.tipo, u.nombre AS estudiante_nombre, c.estado
      FROM citas c
      JOIN usuarios u ON u.id = c.estudiante_id
      WHERE c.fecha = CURRENT_DATE AND c.estado IN ('pendiente', 'confirmada')
      ORDER BY c.hora LIMIT 3
    `);

    let queryCursos = `
      SELECT 
        c.nombre AS curso,
        COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END)::int AS altas
      FROM cursos c
      LEFT JOIN perfil_estudiante pe ON pe.curso_id = c.id
      LEFT JOIN alertas a ON a.usuario_id = pe.usuario_id 
        AND a.nivel = 'alto'
        AND a.estado = 'pendiente'
        AND a.creada_en > NOW() - INTERVAL '7 days'
    `;
    
    const paramsCursos = [];
    
    if (orientador_id) {
      queryCursos += `
        WHERE EXISTS (
          SELECT 1 FROM orientador_cursos oc
          WHERE oc.orientador_id = $1
            AND oc.curso_id = c.id
        )
      `;
      paramsCursos.push(parseInt(orientador_id));
    }
    
    queryCursos += `
      GROUP BY c.id, c.nombre
      HAVING COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END) > 0
      ORDER BY COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END) DESC
      LIMIT 5
    `;

    const alertasPorCurso = await pool.query(queryCursos, paramsCursos);

    res.json({
      estadisticas: {
        criticas: alertasCriticas.rows[0].criticas,
        nuevas_hoy: alertasCriticas.rows[0].nuevas_hoy,
        total_pendientes: alertasCriticas.rows[0].criticas
      },
      citasHoy: citasHoy.rows,
      alertasPorCurso: alertasPorCurso.rows,
      estudiantes: estadoEstudiantes.rows[0] || { 
        total: 0, 
        alto: 0, 
        medio: 0, 
        bajo: 0 
      }
    });
  } catch (e) {
    console.error('[DASHBOARD_ALERTAS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/orientador/estudiantes', async (req, res) => {
  try {
    const { curso_id, nivel, buscar, orientador_id } = req.query; 
    
    let query = `
      SELECT DISTINCT 
        u.id, 
        u.nombre, 
        u.email, 
        pe.curso_id, 
        c.nombre as curso,
        r.puntaje, 
        r.enviado_en as ultima_encuesta,
        CASE 
          WHEN r.puntaje IS NULL THEN 'sin_datos'
          WHEN r.puntaje < 40 THEN 'alto'
          WHEN r.puntaje < 60 THEN 'medio'
          ELSE 'bajo'
        END as nivel,
        CASE 
          WHEN r.puntaje IS NULL THEN 4
          WHEN r.puntaje < 40 THEN 1 
          WHEN r.puntaje < 60 THEN 2 
          ELSE 3 
        END as orden_nivel
      FROM usuarios u
      JOIN user_roles urol ON urol.usuario_id = u.id
      JOIN roles rol ON rol.id = urol.rol_id
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      LEFT JOIN LATERAL (
        SELECT puntaje, enviado_en 
        FROM respuestas 
        WHERE usuario_id = u.id 
        ORDER BY enviado_en DESC 
        LIMIT 1
      ) r ON true
      WHERE u.activo = true AND rol.nombre = 'estudiante'
    `;

    const params = [];
    let paramCount = 1;

    if (orientador_id) {
      query += ` AND EXISTS (
        SELECT 1 FROM orientador_cursos oc
        WHERE oc.orientador_id = $${paramCount}
          AND oc.curso_id = pe.curso_id
      )`;
      params.push(parseInt(orientador_id));
      paramCount++;
    }

    if (curso_id) {
      query += ` AND pe.curso_id = $${paramCount}`;
      params.push(parseInt(curso_id));
      paramCount++;
    }

    if (nivel && nivel !== '') {
      if (nivel === 'sin_datos') {
        query += ` AND r.puntaje IS NULL`;
      } else if (nivel === 'alto') {
        query += ` AND r.puntaje < 40`;
      } else if (nivel === 'medio') {
        query += ` AND r.puntaje >= 40 AND r.puntaje < 60`;
      } else if (nivel === 'bajo') {
        query += ` AND r.puntaje >= 60`;
      }
    }

    if (buscar) {
      query += ` AND (LOWER(u.nombre) LIKE $${paramCount} OR LOWER(u.email) LIKE $${paramCount})`;
      params.push(`%${buscar.toLowerCase()}%`);
      paramCount++;
    }

    query += ` ORDER BY orden_nivel, u.nombre`;

    const { rows } = await pool.query(query, params);
    res.json(rows);

  } catch (e) {
    console.error('[LISTAR_ESTUDIANTES_ORIENTADOR]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/orientador/estudiantes/:id', async (req, res) => {
  try {
    const estudianteId = parseInt(req.params.id);
    
    const estudiante = await pool.query(
      `SELECT 
        u.id,
        u.nombre,
        u.email,
        u.ci,
        pe.curso_id,
        c.nombre as curso,
        DATE_PART('year', AGE(CURRENT_DATE, u.creado_en)) as antiguedad_anos
       FROM usuarios u
       LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
       LEFT JOIN cursos c ON c.id = pe.curso_id
       WHERE u.id = $1`,
      [estudianteId]
    );
    
    if (!estudiante.rowCount) {
      return res.status(404).json({ error: 'ESTUDIANTE_NO_ENCONTRADO' });
    }
    
    const historial = await pool.query(
      `SELECT 
        r.id,
        r.puntaje,
        r.nivel,
        r.enviado_en,
        e.titulo as encuesta_titulo
       FROM respuestas r
       JOIN encuestas e ON e.id = r.encuesta_id
       WHERE r.usuario_id = $1
       ORDER BY r.enviado_en DESC
       LIMIT 10`,
      [estudianteId]
    );
    
    res.json({
      estudiante: estudiante.rows[0],
      historial: historial.rows
    });
  } catch (e) {
    console.error('[DETALLE_ESTUDIANTE]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.get('/puntos/estudiante/:id', async (req, res) => {
  try {
    const usuarioId = parseInt(req.params.id);
    
    const puntos = await pool.query(
      `SELECT 
        puntos_totales,
        nivel,
        puntos_siguiente_nivel
       FROM puntos_estudiante
       WHERE usuario_id = $1`,
      [usuarioId]
    );
    
    if (!puntos.rowCount) {
      await pool.query(
        `INSERT INTO puntos_estudiante (usuario_id, puntos_totales, nivel, puntos_siguiente_nivel)
         VALUES ($1, 0, 1, 500)`,
        [usuarioId]
      );
      return res.json({
        puntos_totales: 0,
        nivel: 1,
        puntos_siguiente_nivel: 500,
        progreso: 0
      });
    }
    
    const data = puntos.rows[0];
    const puntosEnNivel = data.puntos_totales % 500;
    const progreso = Math.round((puntosEnNivel / 500) * 100);
    
    res.json({
      puntos_totales: data.puntos_totales,
      nivel: data.nivel,
      puntos_siguiente_nivel: data.puntos_siguiente_nivel,
      puntos_para_siguiente: 500 - puntosEnNivel,
      progreso
    });
  } catch (e) {
    console.error('[PUNTOS_ESTUDIANTE]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.post('/puntos/otorgar', async (req, res) => {
  try {
    const { usuario_id, puntos, concepto, descripcion } = req.body;
    
    if (!usuario_id || !puntos || !concepto) {
      return res.status(400).json({ error: 'DATOS_INCOMPLETOS' });
    }
    
    await pool.query(
      `INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion)
       VALUES ($1, $2, $3, $4)`,
      [usuario_id, puntos, concepto, descripcion || null]
    );
    
    res.json({ ok: true, message: 'Puntos otorgados exitosamente' });
  } catch (e) {
    console.error('[OTORGAR_PUNTOS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.get('/puntos/historial/:usuario_id', async (req, res) => {
  try {
    const usuarioId = parseInt(req.params.usuario_id);
    
    const { rows } = await pool.query(
      `SELECT 
        id,
        puntos,
        concepto,
        descripcion,
        creado_en
       FROM historial_puntos
       WHERE usuario_id = $1
       ORDER BY creado_en DESC
       LIMIT 50`,
      [usuarioId]
    );
    
    res.json(rows);
  } catch (e) {
    console.error('[HISTORIAL_PUNTOS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.get('/premios', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT 
        id,
        nombre,
        descripcion,
        costo_puntos,
        stock,
        icono,
        activo
       FROM premios
       WHERE activo = true
       ORDER BY costo_puntos ASC`
    );
    
    res.json(rows);
  } catch (e) {
    console.error('[LISTA_PREMIOS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.post('/premios/canjear', async (req, res) => {
  const client = await pool.connect();
  try {
    const { usuario_id, premio_id } = req.body;
    
    if (!usuario_id || !premio_id) {
      return res.status(400).json({ error: 'DATOS_INCOMPLETOS' });
    }
    
    await client.query('BEGIN');
    
    const premio = await client.query(
      `SELECT costo_puntos, stock, nombre FROM premios WHERE id = $1 AND activo = true FOR UPDATE`,
      [premio_id]
    );
    
    if (!premio.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'PREMIO_NO_ENCONTRADO' });
    }
    
    const { costo_puntos, stock, nombre } = premio.rows[0];
    
    if (stock !== null && stock <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'SIN_STOCK' });
    }
    
    const puntos = await client.query(
      `SELECT puntos_totales FROM puntos_estudiante WHERE usuario_id = $1 FOR UPDATE`,
      [usuario_id]
    );
    
    if (!puntos.rowCount || puntos.rows[0].puntos_totales < costo_puntos) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'PUNTOS_INSUFICIENTES' });
    }
    
    await client.query(
      `INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion)
       VALUES ($1, $2, $3, $4)`,
      [usuario_id, -costo_puntos, 'canje_premio', `Canjeado: ${nombre}`]
    );
    
    if (stock !== null) {
      await client.query(
        `UPDATE premios SET stock = stock - 1 WHERE id = $1`,
        [premio_id]
      );
    }
    
    const codigo = `#${Math.floor(10000 + Math.random() * 90000)}`;
    
    await client.query(
      `INSERT INTO canjes_premios (usuario_id, premio_id, puntos_gastados, codigo_retiro, estado)
       VALUES ($1, $2, $3, $4, 'pendiente')`,
      [usuario_id, premio_id, costo_puntos, codigo]
    );
    
    await client.query('COMMIT');
    
    res.json({
      ok: true,
      message: 'Canje exitoso',
      codigo_retiro: codigo,
      premio: nombre
    });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[CANJEAR_PREMIO]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  } finally {
    client.release();
  }
});

router.get('/premios/mis-canjes/:usuario_id', async (req, res) => {
  try {
    const usuarioId = parseInt(req.params.usuario_id);
    
    const { rows } = await pool.query(
      `SELECT 
        c.id,
        c.codigo_retiro,
        c.puntos_gastados,
        c.estado,
        c.canjeado_en,
        c.retirado_en,
        p.nombre as premio_nombre,
        p.descripcion as premio_descripcion,
        p.icono
       FROM canjes_premios c
       JOIN premios p ON p.id = c.premio_id
       WHERE c.usuario_id = $1
       ORDER BY c.canjeado_en DESC`,
      [usuarioId]
    );
    
    res.json(rows);
  } catch (e) {
    console.error('[MIS_CANJES]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.use('/citas', citasRouter);

router.get('/alertas/dashboard', async (_req, res) => {
  try {

    const alertasCriticas = await pool.query(`
      SELECT 
        COUNT(*)::int AS criticas,
        COUNT(CASE WHEN creada_en > NOW() - INTERVAL '24 hours' THEN 1 END)::int AS nuevas_hoy
      FROM alertas
      WHERE creada_en > NOW() - INTERVAL '7 days'
        AND nivel = 'alto'
        AND estado = 'pendiente'
    `);

    const estadoEstudiantes = await pool.query(`
      SELECT 
        COUNT(DISTINCT u.id)::int as total,
        COUNT(DISTINCT CASE WHEN r.puntaje < 40 THEN u.id END)::int as alto,
        COUNT(DISTINCT CASE WHEN r.puntaje >= 40 AND r.puntaje < 60 THEN u.id END)::int as medio,
        COUNT(DISTINCT CASE WHEN r.puntaje >= 60 THEN u.id END)::int as bajo
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r_role ON r_role.id = ur.rol_id AND r_role.nombre = 'estudiante'
      LEFT JOIN LATERAL (
        SELECT puntaje FROM respuestas WHERE usuario_id = u.id ORDER BY enviado_en DESC LIMIT 1
      ) r ON true
      WHERE u.activo = true
    `);

    const citasHoy = await pool.query(`
      SELECT c.id, c.hora, c.tipo, u.nombre AS estudiante_nombre, c.estado
      FROM citas c
      JOIN usuarios u ON u.id = c.estudiante_id
      WHERE c.fecha = CURRENT_DATE AND c.estado IN ('pendiente', 'confirmada')
      ORDER BY c.hora LIMIT 3
    `);

    const alertasPorCurso = await pool.query(`
      SELECT 
        c.nombre AS curso,
        COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END)::int AS altas
      FROM cursos c
      LEFT JOIN perfil_estudiante pe ON pe.curso_id = c.id
      LEFT JOIN alertas a ON a.usuario_id = pe.usuario_id 
        AND a.nivel = 'alto'
        AND a.estado = 'pendiente'
        AND a.creada_en > NOW() - INTERVAL '7 days'
      GROUP BY c.id, c.nombre
      HAVING COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END) > 0
      ORDER BY COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END) DESC
      LIMIT 5
    `);

    res.json({
      estadisticas: {
        criticas: alertasCriticas.rows[0].criticas,
        nuevas_hoy: alertasCriticas.rows[0].nuevas_hoy,
        total_pendientes: alertasCriticas.rows[0].criticas
      },
      citasHoy: citasHoy.rows,
      alertasPorCurso: alertasPorCurso.rows,
      estudiantes: estadoEstudiantes.rows[0] || { 
        total: 0, 
        alto: 0, 
        medio: 0, 
        bajo: 0 
      }
    });
  } catch (e) {
    console.error('[DASHBOARD_ALERTAS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/alertas', async (req, res) => {
  try {
    const { curso_id, nivel, estado, buscar, orientador_id } = req.query; 

    let query = `
      SELECT 
        a.id, a.nivel, a.estado, a.creada_en, a.atendida_en,
        u.id AS estudiante_id, u.nombre AS estudiante_nombre, u.email AS estudiante_email,
        pe.curso_id, c.nombre AS curso_nombre, r.puntaje AS ultimo_puntaje
      FROM alertas a
      JOIN usuarios u ON u.id = a.usuario_id
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      LEFT JOIN respuestas r ON r.id = a.respuesta_id
      WHERE a.creada_en > NOW() - INTERVAL '7 days'
    `;

    const params = [];
    let paramCount = 1;

    if (orientador_id) {
      query += ` AND EXISTS (
        SELECT 1 FROM orientador_cursos oc
        WHERE oc.orientador_id = $${paramCount}
          AND oc.curso_id = pe.curso_id
      )`;
      params.push(parseInt(orientador_id));
      paramCount++;
    }

    if (estado && estado !== '') {
      query += ` AND ((a.nivel = 'alto' AND a.estado = $${paramCount}) OR a.nivel IN ('medio', 'bajo'))`;
      params.push(estado);
      paramCount++;
    }

    if (curso_id) {
      query += ` AND pe.curso_id = $${paramCount}`;
      params.push(parseInt(curso_id));
      paramCount++;
    }

    if (nivel) {
      query += ` AND a.nivel = $${paramCount}`;
      params.push(nivel);
      paramCount++;
    }

    if (buscar) {
      query += ` AND (LOWER(u.nombre) LIKE $${paramCount} OR LOWER(u.email) LIKE $${paramCount})`;
      params.push(`%${buscar.toLowerCase()}%`);
      paramCount++;
    }

    query += ` ORDER BY 
      CASE WHEN a.nivel = 'alto' THEN 1 WHEN a.nivel = 'medio' THEN 2 ELSE 3 END,
      a.creada_en DESC LIMIT 50
    `;

    const { rows } = await pool.query(query, params);
    res.json({ alertas: rows, total: rows.length });

  } catch (e) {
    console.error('[LISTAR_ALERTAS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/alertas/estudiante/:id/detalle', async (req, res) => {
  try {
    const estudianteId = parseInt(req.params.id);

    const estudiante = await pool.query(`
      SELECT u.id, u.nombre, u.email, u.ci, pe.curso_id, c.nombre AS curso
      FROM usuarios u
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      WHERE u.id = $1
    `, [estudianteId]);

    if (!estudiante.rowCount) {
      return res.status(404).json({ error: 'ESTUDIANTE_NO_ENCONTRADO' });
    }

    const estadisticas = await pool.query(`
      SELECT 
        COUNT(CASE WHEN nivel = 'alto' THEN 1 END)::int AS alertas_altas,
        COUNT(CASE WHEN nivel = 'medio' THEN 1 END)::int AS alertas_medias,
        COUNT(CASE WHEN nivel = 'bajo' THEN 1 END)::int AS alertas_bajas,
        COUNT(*)::int AS total_alertas
      FROM alertas WHERE usuario_id = $1
    `, [estudianteId]);

    const alertas = await pool.query(`
      SELECT a.id, a.nivel, a.estado, a.creada_en, a.atendida_en
      FROM alertas a WHERE a.usuario_id = $1
      ORDER BY a.creada_en DESC LIMIT 20
    `, [estudianteId]);

    res.json({
      estudiante: estudiante.rows[0],
      estadisticas: estadisticas.rows[0] || { alertas_altas: 0, alertas_medias: 0, alertas_bajas: 0, total_alertas: 0 },
      alertas: alertas.rows
    });

  } catch (e) {
    console.error('[DETALLE_ESTUDIANTE_ALERTAS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.put('/alertas/:id/atender', async (req, res) => {
  try {
    const alertaId = parseInt(req.params.id);
    const { orientador_id, comentario, notas } = req.body;

    const result = await pool.query(`
      UPDATE alertas 
      SET estado = 'atendida', atendida_en = NOW(),
          orientador_asignado_id = $2, comentario = $3, notas_orientador = $4
      WHERE id = $1 RETURNING *
    `, [alertaId, orientador_id, comentario, notas]);

    if (!result.rowCount) {
      return res.status(404).json({ error: 'ALERTA_NO_ENCONTRADA' });
    }

    res.json({ ok: true, message: 'Alerta atendida exitosamente', alerta: result.rows[0] });

  } catch (e) {
    console.error('[ATENDER_ALERTA]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/direccion/dashboard', async (req, res) => {
  try {
    const totalEst = await pool.query(`
      SELECT COUNT(DISTINCT u.id)::int as total
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r ON r.id = ur.rol_id AND r.nombre = 'estudiante'
      WHERE u.activo = true
    `);

    const participacion = await pool.query(`
      SELECT 
        COUNT(DISTINCT r.usuario_id)::int as respondieron,
        (SELECT COUNT(DISTINCT u.id)::int 
         FROM usuarios u 
         JOIN user_roles ur ON ur.usuario_id = u.id
         JOIN roles rol ON rol.id = ur.rol_id AND rol.nombre = 'estudiante'
         WHERE u.activo = true) as total
      FROM respuestas r
      WHERE r.enviado_en > NOW() - INTERVAL '7 days'
    `);

    const part = participacion.rows[0];
    const porcentajeParticipacion = part.total > 0 ? Math.round((part.respondieron / part.total) * 100) : 0;

    const casosActivos = await pool.query(`
      WITH alertas_mes AS (
        SELECT DISTINCT ON (u.id)
          u.id as usuario_id,
          a.nivel
        FROM alertas a
        JOIN usuarios u ON u.id = a.usuario_id
        WHERE a.creada_en > NOW() - INTERVAL '30 days'
        ORDER BY u.id, a.creada_en DESC
      )
      SELECT 
        COUNT(CASE WHEN nivel = 'alto' THEN 1 END)::int as criticos,
        COUNT(CASE WHEN nivel = 'medio' THEN 1 END)::int as moderados
      FROM alertas_mes
    `);

    const casos = casosActivos.rows[0];
    const totalCasos = (casos.criticos || 0) + (casos.moderados || 0);

    const ahora = new Date();
    const diaSemana = ahora.getDay();
    const diasDesdeInicio = diaSemana === 0 ? 6 : diaSemana - 1;
    
    const inicioSemana = new Date(ahora);
    inicioSemana.setDate(ahora.getDate() - diasDesdeInicio);
    inicioSemana.setHours(0, 0, 0, 0);
    
    const finSemana = new Date(inicioSemana);
    finSemana.setDate(inicioSemana.getDate() + 6);
    finSemana.setHours(23, 59, 59, 999);

    const alertasSemanaActual = await pool.query(`
      SELECT COUNT(DISTINCT u.id)::int as criticas_semana
      FROM alertas a
      JOIN usuarios u ON u.id = a.usuario_id
      WHERE a.nivel = 'alto'
        AND a.creada_en >= $1::timestamp
        AND a.creada_en <= $2::timestamp
    `, [inicioSemana.toISOString(), finSemana.toISOString()]);

    const distribucion = await pool.query(`
      WITH alertas_mes AS (
        SELECT DISTINCT ON (u.id)
          u.id as usuario_id,
          a.nivel,
          a.creada_en
        FROM alertas a
        JOIN usuarios u ON u.id = a.usuario_id
        WHERE a.creada_en > NOW() - INTERVAL '30 days'
        ORDER BY u.id, a.creada_en DESC
      )
      SELECT 
        COUNT(CASE WHEN nivel = 'alto' THEN 1 END)::int as alto,
        COUNT(CASE WHEN nivel = 'medio' THEN 1 END)::int as medio,
        COUNT(CASE WHEN nivel = 'bajo' THEN 1 END)::int as bajo,
        COUNT(*)::int as total
      FROM alertas_mes
    `);

    const alertasPorSemana = await pool.query(`
      WITH semanas AS (
        SELECT generate_series(
          DATE_TRUNC('week', NOW() - INTERVAL '3 weeks'),
          DATE_TRUNC('week', NOW()),
          '1 week'::interval
        ) AS inicio_semana
      )
      SELECT 
        TO_CHAR(s.inicio_semana, 'DD/MM') as semana_label,
        COALESCE(COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END), 0)::int as total_altas,
        COALESCE(COUNT(CASE WHEN a.nivel = 'medio' THEN 1 END), 0)::int as total_medias,
        COALESCE(COUNT(CASE WHEN a.nivel = 'bajo' THEN 1 END), 0)::int as total_bajas
      FROM semanas s
      LEFT JOIN alertas a ON 
        DATE_TRUNC('week', a.creada_en) = s.inicio_semana
      GROUP BY s.inicio_semana
      ORDER BY s.inicio_semana
    `);

    const encuestasMes = await pool.query(`
      SELECT COUNT(*)::int as total_encuestas
      FROM respuestas r
      WHERE r.enviado_en > NOW() - INTERVAL '30 days'
    `);

    res.json({
      total_estudiantes: totalEst.rows[0].total,
      participacion: porcentajeParticipacion,
      casos_activos: {
        total: totalCasos,
        criticos: casos.criticos || 0,
        moderados: casos.moderados || 0
      },
      alertas_criticas_semana: alertasSemanaActual.rows[0].criticas_semana || 0,
      distribucion: distribucion.rows[0] || { 
        alto: 0, 
        medio: 0, 
        bajo: 0, 
        total: 0 
      },
      alertas_semanales: alertasPorSemana.rows,
      encuestas_mes: (encuestasMes.rows[0] && encuestasMes.rows[0].total_encuestas) || 0
    });

  } catch (e) {
    console.error('[DASHBOARD_DIRECCION]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', detalle: e.message });
  }
});

router.get('/direccion/alertas-activas', async (req, res) => {
  try {
    const { semana_offset = 0 } = req.query;
    const offset = parseInt(semana_offset);
    
    const ahora = new Date();
    const diaSemana = ahora.getDay(); 
    const diasDesdeInicio = diaSemana === 0 ? 6 : diaSemana - 1;
    
    const inicioSemana = new Date(ahora);
    inicioSemana.setDate(ahora.getDate() - diasDesdeInicio - (offset * 7));
    inicioSemana.setHours(0, 0, 0, 0);
    
    const finSemana = new Date(inicioSemana);
    finSemana.setDate(inicioSemana.getDate() + 6);
    finSemana.setHours(23, 59, 59, 999);
    
    console.log('[ALERTAS_DIRECCION] ===== DEBUG =====');
    console.log('[ALERTAS_DIRECCION] Fecha actual:', ahora.toISOString());
    console.log('[ALERTAS_DIRECCION] Día de la semana (0=dom):', diaSemana);
    console.log('[ALERTAS_DIRECCION] Días desde inicio:', diasDesdeInicio);
    console.log('[ALERTAS_DIRECCION] Offset semanas:', offset);
    console.log('[ALERTAS_DIRECCION] Inicio (lunes):', inicioSemana.toISOString());
    console.log('[ALERTAS_DIRECCION] Fin (domingo):', finSemana.toISOString());
    console.log('[ALERTAS_DIRECCION] Rango legible:', 
      inicioSemana.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }),
      '-',
      finSemana.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
    );
    console.log('[ALERTAS_DIRECCION] ==================');
    
    const { rows } = await pool.query(`
      SELECT DISTINCT ON (u.id)
        a.id, 
        a.nivel, 
        a.creada_en,
        a.estado,
        u.id as estudiante_id, 
        u.nombre as estudiante_nombre,
        c.nombre as curso,
        r.puntaje
      FROM alertas a
      JOIN usuarios u ON u.id = a.usuario_id
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      LEFT JOIN respuestas r ON r.id = a.respuesta_id
      WHERE a.creada_en >= $1::timestamp
        AND a.creada_en <= $2::timestamp
      ORDER BY u.id, a.creada_en DESC
      LIMIT 100
    `, [inicioSemana.toISOString(), finSemana.toISOString()]);
    
    console.log('[ALERTAS_DIRECCION] Alertas encontradas:', rows.length);
    
    let label = '';
    if (offset === 0) {
      label = 'Esta semana';
    } else if (offset === 1) {
      label = 'Semana pasada';
    } else {
      label = `Hace ${offset} semanas`;
    }
    
    const criticas = rows.filter(r => r.nivel === 'alto').length;
    
    res.json({
      alertas: rows,
      total: rows.length,
      criticas: criticas,
      semana: {
        offset: offset,
        inicio: inicioSemana.toISOString().split('T')[0],
        fin: finSemana.toISOString().split('T')[0],
        label: label
      }
    });
  } catch (e) {
    console.error('[ALERTAS_ACTIVAS_DIRECCION]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', alertas: [] });
  }
});

router.get('/direccion/reincidentes', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        u.id, u.nombre, u.email,
        c.nombre as curso,
        COUNT(a.id)::int as total_alertas,
        COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END)::int as alertas_altas,
        MAX(a.creada_en) as ultima_alerta
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r ON r.id = ur.rol_id AND r.nombre = 'estudiante'
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      LEFT JOIN alertas a ON a.usuario_id = u.id
      WHERE u.activo = true
      GROUP BY u.id, u.nombre, u.email, c.nombre
      HAVING COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END) >= 2
      ORDER BY COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END) DESC
      LIMIT 10
    `);
    
    res.json(rows);
  } catch (e) {
    console.error('[REINCIDENTES]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.get('/direccion/premios-canjeados', async (req, res) => {
  try {
    const { estado, fecha_desde, fecha_hasta } = req.query;
    
    let query = `
      SELECT 
        c.id,
        c.codigo_retiro,
        c.puntos_gastados,
        c.estado,
        c.canjeado_en,
        c.retirado_en,
        u.id as estudiante_id,
        u.nombre as estudiante_nombre,
        u.email as estudiante_email,
        curso.nombre as curso,
        p.nombre as premio_nombre,
        p.icono as premio_icono,
        p.costo_puntos
      FROM canjes_premios c
      JOIN usuarios u ON u.id = c.usuario_id
      JOIN premios p ON p.id = c.premio_id
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos curso ON curso.id = pe.curso_id
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 1;
    
    if (estado) {
      query += ` AND c.estado = $${paramCount}`;
      params.push(estado);
      paramCount++;
    }
    
    if (fecha_desde) {
      query += ` AND c.canjeado_en >= $${paramCount}::timestamp`;
      params.push(fecha_desde);
      paramCount++;
    }
    
    if (fecha_hasta) {
      query += ` AND c.canjeado_en <= $${paramCount}::timestamp`;
      params.push(fecha_hasta);
      paramCount++;
    }
    
    query += ` ORDER BY c.canjeado_en DESC LIMIT 100`;
    
    const { rows } = await pool.query(query, params);
    
    const stats = await pool.query(`
      SELECT 
        COUNT(*)::int as total_canjes,
        SUM(puntos_gastados)::int as puntos_totales,
        COUNT(CASE WHEN estado = 'pendiente' THEN 1 END)::int as pendientes,
        COUNT(CASE WHEN estado = 'retirado' THEN 1 END)::int as retirados
      FROM canjes_premios
    `);
    
    res.json({
      canjes: rows,
      estadisticas: stats.rows[0]
    });
    
  } catch (e) {
    console.error('[PREMIOS_CANJEADOS]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.put('/direccion/premios/:id/marcar-retirado', async (req, res) => {
  try {
    const canjeId = parseInt(req.params.id);
    
    const result = await pool.query(`
      UPDATE canjes_premios 
      SET estado = 'retirado', retirado_en = NOW()
      WHERE id = $1 
      RETURNING *
    `, [canjeId]);
    
    if (!result.rowCount) {
      return res.status(404).json({ error: 'CANJE_NO_ENCONTRADO' });
    }
    
    res.json({ ok: true, canje: result.rows[0] });
    
  } catch (e) {
    console.error('[MARCAR_RETIRADO]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.post('/reportes/generar/:id', async (req, res) => {
  try {
    const estudianteId = parseInt(req.params.id);
    console.log('[REPORTE] 🎯 Iniciando generación para estudiante:', estudianteId);

    const estudiante = await pool.query(`
      SELECT u.id, u.nombre 
      FROM usuarios u
      WHERE u.id = $1
    `, [estudianteId]);

    if (!estudiante.rowCount) {
      return res.status(404).json({ error: 'ESTUDIANTE_NO_ENCONTRADO' });
    }

    const est = estudiante.rows[0];

    const ahora = new Date();
    const primerDia = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    
    const primerLunes = new Date(primerDia);
    while (primerLunes.getDay() !== 1) {
      primerLunes.setDate(primerLunes.getDate() + 1);
    }
    primerLunes.setHours(0, 0, 0, 0);
    
    const ultimoDia = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0);
    const ultimoDomingo = new Date(ultimoDia);
    while (ultimoDomingo.getDay() !== 0) {
      ultimoDomingo.setDate(ultimoDomingo.getDate() - 1);
    }
    ultimoDomingo.setHours(23, 59, 59, 999);

    const diasEnRango = Math.ceil((ultimoDomingo - primerLunes) / (1000 * 60 * 60 * 24));
    const semanasEsperadas = Math.floor(diasEnRango / 7);

    const encuestas = await pool.query(`
      SELECT r.puntaje, r.nivel, r.enviado_en, e.titulo
      FROM respuestas r
      JOIN encuestas e ON e.id = r.encuesta_id
      WHERE r.usuario_id = $1 
        AND r.puntaje IS NOT NULL 
        AND r.puntaje >= 0
        AND r.enviado_en >= $2::timestamp
        AND r.enviado_en <= $3::timestamp
      ORDER BY r.enviado_en DESC
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const alertas = await pool.query(`
      SELECT nivel, estado, creada_en, atendida_en
      FROM alertas
      WHERE usuario_id = $1 
        AND creada_en >= $2::timestamp
        AND creada_en <= $3::timestamp
      ORDER BY creada_en DESC
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const citas = await pool.query(`
      SELECT 
        c.id, c.fecha, c.hora, c.tipo, c.estado, c.motivo,
        o.nombre as orientador_nombre
      FROM citas c
      JOIN usuarios o ON o.id = c.orientador_id
      WHERE c.estudiante_id = $1
        AND c.fecha >= $2::date
        AND c.fecha <= $3::date
        AND c.estado = 'completada'
      ORDER BY c.fecha DESC, c.hora DESC
    `, [estudianteId, primerLunes.toISOString().split('T')[0], ultimoDomingo.toISOString().split('T')[0]]);

    const planesStats = await pool.query(`
      SELECT 
        COUNT(*)::int as total_actividades,
        COUNT(*) FILTER (WHERE completada = true)::int as completadas,
        SUM(puntos) FILTER (WHERE completada = true)::int as puntos_ganados
      FROM actividades_bienestar
      WHERE usuario_id = $1 
        AND (
          (completada = true AND completada_en >= $2::timestamp AND completada_en <= $3::timestamp)
          OR
          (completada = false AND semana_inicio >= $2::date AND semana_inicio <= $3::date)
        )
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const planesDetalle = await pool.query(`
      SELECT dia, titulo, descripcion, completada_en, puntos, icono
      FROM actividades_bienestar
      WHERE usuario_id = $1 
        AND completada = true
        AND completada_en >= $2::timestamp
        AND completada_en <= $3::timestamp
      ORDER BY completada_en DESC
      LIMIT 50
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const actividadesPlan = planesStats.rows[0] || { 
      total_actividades: 0, 
      completadas: 0, 
      puntos_ganados: 0 
    };

    const promedio = encuestas.rows.length > 0 
      ? Math.round(encuestas.rows.reduce((sum, e) => sum + parseFloat(e.puntaje || 0), 0) / encuestas.rows.length)
      : 0;
    
    const tendencia = encuestas.rows.length >= 2
      ? Math.round(parseFloat(encuestas.rows[0].puntaje || 0) - parseFloat(encuestas.rows[1].puntaje || 0))
      : 0;

    const nivelActual = promedio < 40 ? 'alto' : promedio < 60 ? 'medio' : 'bajo';

    const porcentajeActividades = actividadesPlan.total_actividades > 0 
      ? Math.round((actividadesPlan.completadas / actividadesPlan.total_actividades) * 100) 
      : 0;

    const porcentajeEncuestas = semanasEsperadas > 0 
      ? Math.round((encuestas.rows.length / semanasEsperadas) * 100)
      : 0;

    const encuestasFaltantes = Math.max(0, semanasEsperadas - encuestas.rows.length);

    const metricas = {
      puntaje_promedio: promedio,
      nivel_actual: nivelActual,
      tendencia: tendencia,
      total_encuestas: encuestas.rows.length,
      encuestas_esperadas: semanasEsperadas,
      encuestas_faltantes: encuestasFaltantes,
      porcentaje_encuestas: porcentajeEncuestas,
      citas_completadas: citas.rows.length,
      alertas_alto: alertas.rows.filter(a => a.nivel === 'alto').length,
      alertas_medio: alertas.rows.filter(a => a.nivel === 'medio').length,
      alertas_bajo: alertas.rows.filter(a => a.nivel === 'bajo').length,
      alertas_pendientes: alertas.rows.filter(a => a.nivel === 'alto' && (!a.estado || a.estado === 'pendiente')).length,
      alertas_resueltas: alertas.rows.filter(a => a.nivel === 'alto' && a.estado === 'atendida').length,
      actividades_plan_total: actividadesPlan.total_actividades,
      actividades_plan_completadas: actividadesPlan.completadas,
      actividades_plan_puntos: actividadesPlan.puntos_ganados || 0,
      porcentaje_actividades: porcentajeActividades
    };

    console.log('[REPORTE] 📊 Métricas:', metricas);

    const varianteAnalisis = Math.floor(Math.random() * 4);
    
    let resumenTexto = '';
    const nombreMes = primerLunes.toLocaleDateString('es-ES', { month: 'long' });

    if (varianteAnalisis === 0) {
      if (nivelActual === 'alto') {
        resumenTexto = `El estudiante atraviesa una situación de alto riesgo (${promedio}/100). `;
        if (tendencia < -5) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos respecto a la semana anterior. `;
        } else if (tendencia > 5) {
          resumenTexto += `Mejora de +${tendencia} puntos respecto a la semana anterior, aunque se mantiene en zona crítica. `;
        }
        if (citas.rows.length === 0) {
          resumenTexto += `No ha asistido a sesiones de orientación durante ${nombreMes}, lo cual limita las oportunidades de intervención. `;
        } else {
          resumenTexto += `Ha asistido a ${citas.rows.length} sesión${citas.rows.length > 1 ? 'es' : ''} de orientación. `;
        }
        if (porcentajeActividades < 30) {
          resumenTexto += `La baja participación en actividades (${porcentajeActividades}%) sugiere dificultades para implementar estrategias de autocuidado.`;
        }
      } else if (nivelActual === 'medio') {
        resumenTexto = `Se observan indicadores moderados de riesgo (${promedio}/100). `;
        if (tendencia < -5) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos respecto a la semana anterior, lo cual requiere atención para prevenir deterioro. `;
        } else if (tendencia > 5) {
          resumenTexto += `Mejora de +${tendencia} puntos respecto a la semana anterior, lo cual es alentador. `;
        }
        if (citas.rows.length > 0) {
          resumenTexto += `Ha demostrado disposición para recibir apoyo profesional.`;
        } else {
          resumenTexto += `Sería beneficioso agendar una sesión de orientación para evaluar necesidades de apoyo.`;
        }
      } else {
        resumenTexto = `El estudiante mantiene indicadores saludables (${promedio}/100). `;
        if (tendencia > 5) {
          resumenTexto += `Continúa mejorando con +${tendencia} puntos respecto a la semana anterior. `;
        }
        if (porcentajeEncuestas === 100 && porcentajeActividades >= 70) {
          resumenTexto += `Su participación activa en el sistema refleja compromiso con su bienestar emocional.`;
        } else {
          resumenTexto += `Se recomienda mantener el seguimiento para consolidar estos resultados positivos.`;
        }
      }
    }
    
    else if (varianteAnalisis === 1) {
      if (nivelActual === 'alto') {
        resumenTexto = `Situación crítica identificada con ${promedio}/100 puntos. `;
        if (tendencia < 0) {
          resumenTexto += `Deterioro de ${Math.abs(tendencia)} puntos en la última semana. `;
        }
        if (encuestasFaltantes > 0) {
          resumenTexto += `La participación irregular en encuestas (${encuestas.rows.length}/${semanasEsperadas}) dificulta el monitoreo continuo. `;
        }
        if (actividadesPlan.total_actividades > 0 && porcentajeActividades < 40) {
          resumenTexto += `Es prioritario trabajar en la adherencia al plan de actividades para fortalecer estrategias de afrontamiento.`;
        }
      } else if (nivelActual === 'medio') {
        resumenTexto = `Nivel moderado de riesgo con ${promedio}/100 puntos promedio. `;
        if (tendencia > 0) {
          resumenTexto += `Evolución positiva de +${tendencia} puntos respecto a la semana anterior. `;
        } else if (tendencia < 0) {
          resumenTexto += `Retroceso de ${Math.abs(tendencia)} puntos en la última evaluación. `;
        }
        if (porcentajeEncuestas >= 75) {
          resumenTexto += `Su participación en encuestas (${porcentajeEncuestas}%) facilita el seguimiento adecuado. `;
        }
        if (porcentajeActividades < 50) {
          resumenTexto += `Mejorar la adherencia a actividades podría contribuir positivamente a su estado emocional.`;
        } else {
          resumenTexto += `La participación en actividades (${porcentajeActividades}%) es un factor protector importante.`;
        }
      } else {
        resumenTexto = `El estudiante presenta bienestar emocional estable (${promedio}/100). `;
        if (tendencia > 0) {
          resumenTexto += `Progreso sostenido con +${tendencia} puntos respecto a la semana anterior. `;
        }
        if (encuestas.rows.length === semanasEsperadas) {
          resumenTexto += `Su participación completa en encuestas permite un seguimiento efectivo. `;
        }
        if (citas.rows.length > 0) {
          resumenTexto += `La asistencia a orientación refuerza el enfoque preventivo del acompañamiento.`;
        }
      }
    }
    
    else if (varianteAnalisis === 2) {
      if (nivelActual === 'alto') {
        resumenTexto = `Registra ${promedio}/100 puntos en ${nombreMes}. `;
        if (tendencia < -5) {
          resumenTexto += `Deterioro significativo de ${Math.abs(tendencia)} puntos respecto a la semana anterior, indicando agravamiento de la situación. `;
        } else if (tendencia > 5) {
          resumenTexto += `Mejora de +${tendencia} puntos en la última semana, aunque permanece en alto riesgo. `;
        }
        if (citas.rows.length === 0 && metricas.alertas_alto > 0) {
          resumenTexto += `A pesar de las alertas generadas, no se ha concretado seguimiento en orientación, lo cual requiere intervención inmediata.`;
        } else {
          resumenTexto += `Requiere intensificar el acompañamiento profesional para revertir esta situación.`;
        }
      } else if (nivelActual === 'medio') {
        resumenTexto = `Promedio de ${promedio}/100 puntos en zona de precaución. `;
        if (tendencia > 5) {
          resumenTexto += `Avance positivo de +${tendencia} puntos respecto a la semana anterior, lo cual es alentador. `;
        } else if (tendencia < -5) {
          resumenTexto += `Retroceso de ${Math.abs(tendencia)} puntos en la última evaluación, sugiriendo factores estresores que requieren atención. `;
        }
        if (actividadesPlan.completadas > 0) {
          resumenTexto += `La realización de ${actividadesPlan.completadas} actividades contribuye positivamente.`;
        }
      } else {
        resumenTexto = `Mantiene equilibrio emocional con ${promedio}/100 puntos. `;
        if (tendencia > 5) {
          resumenTexto += `Mejora sostenida de +${tendencia} puntos respecto a la semana anterior, reflejando consolidación de estrategias de bienestar. `;
        }
        if (porcentajeActividades >= 70) {
          resumenTexto += `Su compromiso con actividades (${porcentajeActividades}%) fortalece factores protectores.`;
        }
      }
    }
    
    else {
      if (nivelActual === 'alto') {
        resumenTexto = `Situación de alto riesgo: ${promedio}/100 puntos, ${encuestas.rows.length}/${semanasEsperadas} encuestas, ${porcentajeActividades}% actividades`;
        if (citas.rows.length > 0) {
          resumenTexto += `, ${citas.rows.length} cita${citas.rows.length > 1 ? 's' : ''}`;
        } else {
          resumenTexto += `, sin citas`;
        }
        resumenTexto += `. `;
        if (tendencia < 0) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos en la última semana agrava el panorama. `;
        }
        resumenTexto += `Es fundamental coordinar un plan de intervención con el equipo interdisciplinario y la familia.`;
      } else if (nivelActual === 'medio') {
        resumenTexto = `Riesgo moderado con ${promedio}/100 puntos. `;
        if (tendencia > 0) {
          resumenTexto += `Evolución positiva de +${tendencia} puntos respecto a la semana anterior. `;
        } else if (tendencia < 0) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos en la última evaluación. `;
        }
        const factoresPositivos = [];
        if (porcentajeEncuestas >= 75) factoresPositivos.push('buena participación en encuestas');
        if (citas.rows.length > 0) factoresPositivos.push(`${citas.rows.length} sesión${citas.rows.length > 1 ? 'es' : ''} de orientación`);
        if (porcentajeActividades >= 50) factoresPositivos.push('adherencia aceptable a actividades');
        
        if (factoresPositivos.length > 0) {
          resumenTexto += `Factores positivos: ${factoresPositivos.join(', ')}. `;
        }
        resumenTexto += `El seguimiento cercano permitirá prevenir escalamiento del riesgo.`;
      } else {
        resumenTexto = `Bienestar emocional favorable: ${promedio}/100 puntos, ${porcentajeEncuestas}% participación en encuestas, ${porcentajeActividades}% adherencia a actividades. `;
        if (tendencia > 0) {
          resumenTexto += `Progreso continuo con +${tendencia} puntos respecto a la semana anterior. `;
        }
        if (citas.rows.length > 0) {
          resumenTexto += `La participación voluntaria en orientación demuestra proactividad en su autocuidado. `;
        }
        resumenTexto += `Continuar fortaleciendo estos hábitos saludables.`;
      }
    }

    const observaciones = [];
    
    if (nivelActual === 'alto' && citas.rows.length === 0) {
      observaciones.push({
        prioridad: 'alta',
        titulo: 'Ausencia de seguimiento profesional',
        descripcion: `No ha asistido a citas de orientación durante ${nombreMes} a pesar de presentar alto riesgo. Es urgente programar una entrevista para evaluar necesidades y coordinar plan de intervención.`
      });
    } else if (citas.rows.length > 0 && nivelActual !== 'bajo') {
      observaciones.push({
        prioridad: 'baja',
        titulo: 'Disposición para recibir apoyo',
        descripcion: `Ha asistido a ${citas.rows.length} sesión${citas.rows.length > 1 ? 'es' : ''} de orientación, lo cual facilita el acompañamiento profesional y permite trabajar estrategias de afrontamiento específicas.`
      });
    }
    
    if (actividadesPlan.total_actividades > 0) {
      if (porcentajeActividades < 30) {
        observaciones.push({
          prioridad: 'alta',
          titulo: 'Baja implementación de estrategias de autocuidado',
          descripcion: `Completó solo ${actividadesPlan.completadas} de ${actividadesPlan.total_actividades} actividades (${porcentajeActividades}%). Es necesario identificar barreras y ajustar el plan para que sea más accesible y motivador.`
        });
      } else if (porcentajeActividades >= 70) {
        observaciones.push({
          prioridad: 'baja',
          titulo: 'Compromiso con plan de bienestar',
          descripcion: `Mantiene buena adherencia con ${actividadesPlan.completadas}/${actividadesPlan.total_actividades} actividades completadas (${porcentajeActividades}%), lo cual contribuye al fortalecimiento de recursos personales.`
        });
      }
    }

    if (encuestasFaltantes >= 2) {
      observaciones.push({
        prioridad: 'media',
        titulo: 'Participación irregular en monitoreo',
        descripcion: `Faltó completar ${encuestasFaltantes} encuestas de ${semanasEsperadas} esperadas. Es importante reforzar la importancia del seguimiento continuo para detectar cambios oportunamente.`
      });
    }

    const fortalezas = [];
    if (nivelActual === 'bajo') fortalezas.push(`Bienestar emocional equilibrado durante todo el mes`);
    if (porcentajeEncuestas === 100) fortalezas.push(`Compromiso con el monitoreo: completó todas las encuestas del mes`);
    else if (porcentajeEncuestas >= 75) fortalezas.push(`Participación regular en sistema de seguimiento (${porcentajeEncuestas}%)`);
    if (porcentajeActividades >= 70) fortalezas.push(`Implementa activamente estrategias de autocuidado`);
    if (citas.rows.length >= 2) fortalezas.push(`Busca apoyo profesional de manera proactiva`);
    if (tendencia > 10) fortalezas.push(`Mejora significativa respecto a la semana anterior (+${tendencia} puntos)`);
    
    if (fortalezas.length === 0) {
      if (nivelActual === 'medio') {
        fortalezas.push('Mantiene comunicación con el sistema de bienestar estudiantil');
      } else {
        fortalezas.push('Participa en el programa de seguimiento de bienestar emocional');
      }
    }

    const recomendaciones = [];
    
    if (nivelActual === 'alto') {
      recomendaciones.push({
        accion: 'Reunión con familia para diseñar red de apoyo integral y establecer compromisos compartidos',
        plazo: 'inmediato',
        responsable: 'Orientador'
      });
      
      if (citas.rows.length === 0) {
        recomendaciones.push({
          accion: 'Agendar entrevista individual urgente para evaluación de riesgo y contención emocional',
          plazo: 'inmediato',
          responsable: 'Orientador'
        });
      }
      
      if (porcentajeActividades < 30) {
        recomendaciones.push({
          accion: 'Simplificar plan de actividades priorizando 2-3 estrategias básicas de autocuidado accesibles',
          plazo: 'semanal',
          responsable: 'Tutor'
        });
      }
      
      recomendaciones.push({
        accion: 'Evaluar necesidad de derivación a profesional de salud mental externo',
        plazo: 'semanal',
        responsable: 'Orientador'
      });
      
    } else if (nivelActual === 'medio') {
      recomendaciones.push({
        accion: 'Realizar entrevista para identificar factores estresores específicos y recursos de apoyo disponibles',
        plazo: 'semanal',
        responsable: 'Orientador'
      });
      
      if (encuestasFaltantes >= 2) {
        recomendaciones.push({
          accion: 'Enviar recordatorios personalizados y explicar importancia del seguimiento continuo',
          plazo: 'semanal',
          responsable: 'Tutor'
        });
      }
      
      if (porcentajeActividades < 50) {
        recomendaciones.push({
          accion: 'Conversar sobre dificultades para completar actividades y ajustar plan según disponibilidad real',
          plazo: 'semanal',
          responsable: 'Tutor'
        });
      }
      
      recomendaciones.push({
        accion: 'Programar conversaciones breves semanales para monitorear estado emocional de manera cercana',
        plazo: 'semanal',
        responsable: 'Tutor'
      });
      
    } else {
      recomendaciones.push({
        accion: 'Mantener seguimiento mensual preventivo para consolidar factores protectores',
        plazo: 'mensual',
        responsable: 'Tutor'
      });
      
      if (porcentajeActividades < 70) {
        recomendaciones.push({
          accion: 'Proponer nuevas actividades de desarrollo personal que sean de su interés',
          plazo: 'mensual',
          responsable: 'Tutor'
        });
      }
      
      if (citas.rows.length === 0) {
        recomendaciones.push({
          accion: 'Ofrecer sesión voluntaria de orientación para fortalecer estrategias de bienestar',
          plazo: 'mensual',
          responsable: 'Orientador'
        });
      }
    }

    const analisisIA = {
      resumen_ejecutivo: resumenTexto,
      observaciones: observaciones,
      fortalezas: fortalezas,
      recomendaciones: recomendaciones.slice(0, 5),
      actividades_completadas: planesDetalle.rows,
      citas_completadas: citas.rows
    };

    const reporteData = {
      estudiante: est,
      encuestas: encuestas.rows,
      alertas: alertas.rows,
      citas: citas.rows,
      analisis: analisisIA,
      metricas: metricas,
      generado_en: new Date(),
      rango_mes: {
        inicio: primerLunes,
        fin: ultimoDomingo,
        nombre: nombreMes
      }
    };

    global.reportesCache = global.reportesCache || {};
    global.reportesCache[estudianteId] = reporteData;

    console.log('[REPORTE] ✅ Generado - Variante', varianteAnalisis);

    res.json({ 
      ok: true, 
      message: 'Reporte generado exitosamente',
      estudiante_id: estudianteId,
      estudiante_nombre: est.nombre,
      metricas: metricas
    });

  } catch (e) {
    console.error('[GENERAR_REPORTE]', e);
    res.status(500).json({ error: 'ERROR_GENERANDO_REPORTE', details: e.message });
  }
});

router.get('/reportes/descargar/:id', async (req, res) => {
  try {
    const estudianteId = parseInt(req.params.id);
    console.log('[PDF] Descargando reporte:', estudianteId);

    const reporteData = global.reportesCache?.[estudianteId];
    if (!reporteData) {
      return res.status(404).json({ 
        error: 'REPORTE_NO_ENCONTRADO',
        message: 'Debe generar el reporte primero'
      });
    }

    const { estudiante, encuestas, analisis, metricas, rango_mes } = reporteData;

    const estCompleto = await pool.query(`
      SELECT u.email, u.ci, c.nombre as curso
      FROM usuarios u
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      WHERE u.id = $1
    `, [estudianteId]);
    
    const estData = estCompleto.rows[0] || {};

    const doc = new PDFDocument({ 
      size: 'LETTER',
      margins: { top: 50, bottom: 50, left: 50, right: 50 }
    });
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Reporte_${estudiante.nombre.replace(/\s/g, '_')}.pdf"`);
    doc.pipe(res);

    const C = {
      primary: '#1e3a8a',
      text: '#1f2937',
      gray: '#6b7280',
      lightGray: '#e5e7eb',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444'
    };

    function lineaSeparadora() {
      doc.moveTo(50, doc.y)
         .lineTo(562, doc.y)
         .strokeColor(C.lightGray)
         .lineWidth(0.5)
         .stroke();
      doc.moveDown(1);
    }
    
    doc.fontSize(9).fillColor(C.gray).font('Helvetica')
       .text('REPORTE MENSUAL DE BIENESTAR ESTUDIANTIL', { align: 'center' });
    
    const periodo = `Período: ${new Date(rango_mes.inicio).toLocaleDateString('es-BO')} - ${new Date(rango_mes.fin).toLocaleDateString('es-BO')}`;
    doc.fontSize(8).fillColor(C.gray)
       .text(periodo, { align: 'center' });
    
    doc.moveDown(1.5);

    doc.fontSize(20).font('Helvetica-Bold').fillColor(C.primary)
       .text('INFORME DE BIENESTAR', { align: 'center' });
    doc.fontSize(20).fillColor(C.primary)
       .text('ESTUDIANTIL', { align: 'center' });
    
    doc.moveDown(0.5);
    doc.fontSize(11).font('Helvetica').fillColor(C.gray)
       .text(`Reporte Mensual - ${rango_mes.nombre.charAt(0).toUpperCase() + rango_mes.nombre.slice(1)}`, { align: 'center' });
    
    doc.moveDown(2);
    lineaSeparadora();

    doc.fontSize(16).font('Helvetica-Bold').fillColor(C.text)
       .text(estudiante.nombre);
    
    doc.moveDown(0.5);
    doc.fontSize(10).font('Helvetica').fillColor(C.gray)
       .text(`Curso: ${estData.curso || 'N/A'}`);
    doc.fontSize(10).fillColor(C.gray)
       .text(`CI: ${estData.ci || 'N/A'}`);
    doc.fontSize(10).fillColor(C.gray)
       .text(`Email: ${estData.email || 'N/A'}`);
    
    doc.moveDown(1);

    const nivelTexto = metricas.nivel_actual === 'alto' ? 'ALTO RIESGO' : 
                       metricas.nivel_actual === 'medio' ? 'RIESGO MEDIO' : 'BAJO RIESGO';
    const nivelColor = metricas.nivel_actual === 'alto' ? C.danger : 
                       metricas.nivel_actual === 'medio' ? C.warning : C.success;
    
    const badgeY = doc.y;
    doc.roundedRect(50, badgeY, 130, 30, 5).fill(nivelColor);
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#ffffff')
       .text(nivelTexto, 50, badgeY + 10, { width: 130, align: 'center' });
    
    doc.y = badgeY + 40;
    doc.moveDown(1);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary)
       .text('RESUMEN');
    doc.moveDown(0.5);
    
    doc.fontSize(10).font('Helvetica').fillColor(C.text)
       .text(analisis.resumen_ejecutivo, { align: 'justify', lineGap: 2 });
    
    doc.moveDown(1.5);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary)
       .text('MÉTRICAS DEL MES');
    doc.moveDown(0.8);

    const metricsY = doc.y;
    
    doc.fontSize(9).font('Helvetica-Bold').fillColor(C.gray)
       .text('ENCUESTAS', 50, metricsY);
    doc.fontSize(18).font('Helvetica-Bold').fillColor(C.primary)
       .text(`${metricas.total_encuestas}/${metricas.encuestas_esperadas}`, 50, metricsY + 15);
    doc.fontSize(8).font('Helvetica').fillColor(C.gray)
       .text(metricas.encuestas_faltantes > 0 ? `Falto ${metricas.encuestas_faltantes}` : 'Completas', 50, metricsY + 38);

    doc.fontSize(9).font('Helvetica-Bold').fillColor(C.gray)
       .text('ACTIVIDADES', 210, metricsY);
    doc.fontSize(18).font('Helvetica-Bold').fillColor(C.primary)
       .text(`${metricas.porcentaje_actividades}%`, 210, metricsY + 15);
    doc.fontSize(8).font('Helvetica').fillColor(C.gray)
       .text(`${metricas.actividades_plan_completadas}/${metricas.actividades_plan_total} realizadas`, 210, metricsY + 38);

    doc.fontSize(9).font('Helvetica-Bold').fillColor(C.gray)
       .text('CITAS', 380, metricsY);
    const citasColor = metricas.nivel_actual === 'alto' && metricas.citas_completadas === 0 ? C.danger : C.primary;
    doc.fontSize(18).font('Helvetica-Bold').fillColor(citasColor)
       .text(`${metricas.citas_completadas}`, 380, metricsY + 15);
    doc.fontSize(8).font('Helvetica').fillColor(C.gray)
       .text('completadas', 380, metricsY + 38);

    doc.y = metricsY + 55;
    doc.moveDown(1);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary)
       .text('EVOLUCIÓN DE PUNTAJE');
    doc.moveDown(0.8);

    [...encuestas].reverse().forEach((enc) => {
      const puntajeNum = parseFloat(enc.puntaje) || 0;
      const barColor = puntajeNum < 40 ? C.danger : puntajeNum < 60 ? C.warning : C.success;
      
      const fechaEnc = new Date(enc.enviado_en);
      const fechaTexto = fechaEnc.toLocaleDateString('es-BO', { 
        day: '2-digit', 
        month: 'short' 
      });
      
      const barY = doc.y;
      
      doc.fontSize(9).font('Helvetica').fillColor(C.text)
         .text(fechaTexto, 50, barY, { width: 55, align: 'left' });
      
      doc.roundedRect(110, barY, (puntajeNum / 100) * 300, 16, 3).fill(barColor);
      
      doc.fontSize(10).font('Helvetica-Bold').fillColor(C.text)
         .text(`${puntajeNum.toFixed(0)}/100`, 420, barY, { width: 100, align: 'left' });
      
      doc.y = barY + 22;
    });
    
    doc.addPage();

    doc.fontSize(9).fillColor(C.gray).font('Helvetica')
       .text('REPORTE MENSUAL DE BIENESTAR ESTUDIANTIL', { align: 'center' });
    doc.fontSize(8).fillColor(C.gray)
       .text(periodo, { align: 'center' });
    
    doc.moveDown(2);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary)
       .text('OBSERVACIONES PRINCIPALES');
    doc.moveDown(0.8);

    analisis.observaciones.slice(0, 2).forEach((obs, idx) => {
      const prioColor = obs.prioridad === 'alta' ? C.danger : 
                       obs.prioridad === 'media' ? C.warning : C.primary;
      const prioTexto = obs.prioridad === 'alta' ? 'PRIORIDAD ALTA' :
                       obs.prioridad === 'media' ? 'PRIORIDAD MEDIA' : 'SEGUIMIENTO';
      
      doc.fontSize(8).font('Helvetica-Bold').fillColor(prioColor)
         .text(prioTexto);
      doc.moveDown(0.3);
      
      doc.fontSize(11).font('Helvetica-Bold').fillColor(C.text)
         .text(`${idx + 1}. ${obs.titulo}`);
      doc.moveDown(0.3);
      
      doc.fontSize(10).font('Helvetica').fillColor(C.gray)
         .text(obs.descripcion, { align: 'justify', lineGap: 2 });
      doc.moveDown(1);
    });

    doc.moveDown(0.5);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary)
       .text('FORTALEZAS IDENTIFICADAS');
    doc.moveDown(0.8);

    analisis.fortalezas.slice(0, 3).forEach(f => {
      doc.fillColor(C.success).circle(55, doc.y + 5, 3).fill();
      doc.fontSize(10).font('Helvetica').fillColor(C.text)
         .text(f, 70, doc.y, { width: 492 });
      doc.moveDown(0.6);
    });

    doc.moveDown(1);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary)
       .text('PLAN DE ACCIÓN Y SEGUIMIENTO');
    doc.moveDown(0.8);

    analisis.recomendaciones.slice(0, 4).forEach((rec, idx) => {
      doc.fontSize(11).font('Helvetica-Bold').fillColor(C.primary)
         .text(`${idx + 1}.`, 50, doc.y, { width: 20 });
      
      doc.fontSize(10).font('Helvetica-Bold').fillColor(C.text)
         .text(rec.accion, 70, doc.y, { width: 492 });
      doc.moveDown(0.4);
      
      const plazoColor = rec.plazo === 'inmediato' ? C.danger : 
                        rec.plazo === 'semanal' ? C.warning : C.primary;
      
      doc.fontSize(9).font('Helvetica').fillColor(C.gray)
         .text('Plazo: ', 70, doc.y, { continued: true })
         .font('Helvetica-Bold').fillColor(plazoColor)
         .text(rec.plazo.toUpperCase(), { continued: true })
         .font('Helvetica').fillColor(C.gray)
         .text('  |  Responsable: ', { continued: true })
         .font('Helvetica-Bold').fillColor(C.primary)
         .text(rec.responsable);
      
      doc.moveDown(1);
    });

    console.log('[PDF] ✅ PDF optimizado - 2 páginas');
    doc.end();

    setTimeout(() => {
      if (global.reportesCache?.[estudianteId]) {
        delete global.reportesCache[estudianteId];
      }
    }, 60000);

  } catch (e) {
    console.error('[DESCARGAR_PDF]', e);
    if (!res.headersSent) {
      res.status(500).json({ error: 'ERROR_DESCARGANDO_PDF', details: e.message });
    }
  }
});

router.get('/reportes/estudiantes-para-reportar', async (req, res) => {
  try {
    const { curso_id, limite = 100 } = req.query;
    
    console.log('[LISTAR_ESTUDIANTES_REPORTE] Obteniendo estudiantes...');
    
    let query = `
      SELECT 
        u.id,
        u.nombre,
        u.email,
        u.ci,
        pe.curso_id,
        c.nombre as curso,
        pe.tutor_nombre,
        pe.tutor_email,
        o.id as orientador_id,
        o.nombre as orientador_nombre,
        o.email as orientador_email
      FROM usuarios u
      JOIN user_roles urol ON urol.usuario_id = u.id
      JOIN roles rol ON rol.id = urol.rol_id
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      LEFT JOIN orientador_cursos oc ON oc.curso_id = pe.curso_id
      LEFT JOIN usuarios o ON o.id = oc.orientador_id
      WHERE u.activo = true AND rol.nombre = 'estudiante'
    `;
    
    const params = [];
    let paramCount = 1;
    
    if (curso_id) {
      query += ` AND pe.curso_id = $${paramCount}`;
      params.push(parseInt(curso_id));
      paramCount++;
    }
    
    query += ` ORDER BY c.nombre, u.nombre LIMIT $${paramCount}`;
    params.push(parseInt(limite));
    
    const { rows: estudiantes } = await pool.query(query, params);
    
    console.log('[LISTAR_ESTUDIANTES_REPORTE] ✅ Encontrados:', estudiantes.length, 'estudiantes');
    
    res.json({
      total: estudiantes.length,
      estudiantes: estudiantes
    });
    
  } catch (e) {
    console.error('[LISTAR_ESTUDIANTES_REPORTE]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.post('/reportes/pdf-para-n8n/:id', async (req, res) => {
  try {
    const estudianteId = parseInt(req.params.id);
    console.log('[N8N_PDF] Generando PDF para estudiante:', estudianteId);

    const estudiante = await pool.query(`
      SELECT u.id, u.nombre, u.email, u.ci,
             pe.curso_id, c.nombre as curso,
             pe.tutor_nombre, pe.tutor_email
      FROM usuarios u
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      WHERE u.id = $1
    `, [estudianteId]);
        
    if (!estudiante.rowCount) {
      return res.status(404).json({ error: 'ESTUDIANTE_NO_ENCONTRADO' });
    }

    const est = estudiante.rows[0];

    const orientador = await pool.query(`
      SELECT o.id, o.nombre, o.email
      FROM usuarios o
      JOIN orientador_cursos oc ON oc.orientador_id = o.id
      WHERE oc.curso_id = $1
      LIMIT 1
    `, [est.curso_id]);

    const orientadorData = orientador.rows[0] || {
      email: 'orientador@usfx.bo',
      nombre: 'Orientador General'
    };

    const ahora = new Date();
    const primerDia = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    
    const primerLunes = new Date(primerDia);
    while (primerLunes.getDay() !== 1) {
      primerLunes.setDate(primerLunes.getDate() + 1);
    }
    primerLunes.setHours(0, 0, 0, 0);
    
    const ultimoDia = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0);
    const ultimoDomingo = new Date(ultimoDia);
    while (ultimoDomingo.getDay() !== 0) {
      ultimoDomingo.setDate(ultimoDomingo.getDate() - 1);
    }
    ultimoDomingo.setHours(23, 59, 59, 999);

    const diasEnRango = Math.ceil((ultimoDomingo - primerLunes) / (1000 * 60 * 60 * 24));
    const semanasEsperadas = Math.floor(diasEnRango / 7);

    const encuestas = await pool.query(`
      SELECT r.puntaje, r.nivel, r.enviado_en, e.titulo
      FROM respuestas r
      JOIN encuestas e ON e.id = r.encuesta_id
      WHERE r.usuario_id = $1 
        AND r.puntaje IS NOT NULL 
        AND r.puntaje >= 0
        AND r.enviado_en >= $2::timestamp
        AND r.enviado_en <= $3::timestamp
      ORDER BY r.enviado_en DESC
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const alertas = await pool.query(`
      SELECT nivel, estado, creada_en, atendida_en
      FROM alertas
      WHERE usuario_id = $1 
        AND creada_en >= $2::timestamp
        AND creada_en <= $3::timestamp
      ORDER BY creada_en DESC
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const citas = await pool.query(`
      SELECT 
        c.id, c.fecha, c.hora, c.tipo, c.estado, c.motivo,
        o.nombre as orientador_nombre
      FROM citas c
      JOIN usuarios o ON o.id = c.orientador_id
      WHERE c.estudiante_id = $1
        AND c.fecha >= $2::date
        AND c.fecha <= $3::date
        AND c.estado = 'completada'
      ORDER BY c.fecha DESC, c.hora DESC
    `, [estudianteId, primerLunes.toISOString().split('T')[0], ultimoDomingo.toISOString().split('T')[0]]);

    const planesStats = await pool.query(`
      SELECT 
        COUNT(*)::int as total_actividades,
        COUNT(*) FILTER (WHERE completada = true)::int as completadas,
        SUM(puntos) FILTER (WHERE completada = true)::int as puntos_ganados
      FROM actividades_bienestar
      WHERE usuario_id = $1 
        AND (
          (completada = true AND completada_en >= $2::timestamp AND completada_en <= $3::timestamp)
          OR
          (completada = false AND semana_inicio >= $2::date AND semana_inicio <= $3::date)
        )
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const planesDetalle = await pool.query(`
      SELECT dia, titulo, descripcion, completada_en, puntos, icono
      FROM actividades_bienestar
      WHERE usuario_id = $1 
        AND completada = true
        AND completada_en >= $2::timestamp
        AND completada_en <= $3::timestamp
      ORDER BY completada_en DESC
      LIMIT 50
    `, [estudianteId, primerLunes.toISOString(), ultimoDomingo.toISOString()]);

    const actividadesPlan = planesStats.rows[0] || { 
      total_actividades: 0, 
      completadas: 0, 
      puntos_ganados: 0 
    };

    const promedio = encuestas.rows.length > 0 
      ? Math.round(encuestas.rows.reduce((sum, e) => sum + parseFloat(e.puntaje || 0), 0) / encuestas.rows.length)
      : 0;
    
    const tendencia = encuestas.rows.length >= 2
      ? Math.round(parseFloat(encuestas.rows[0].puntaje || 0) - parseFloat(encuestas.rows[1].puntaje || 0))
      : 0;

    const nivelActual = promedio < 40 ? 'alto' : promedio < 60 ? 'medio' : 'bajo';

    const porcentajeActividades = actividadesPlan.total_actividades > 0 
      ? Math.round((actividadesPlan.completadas / actividadesPlan.total_actividades) * 100) 
      : 0;

    const porcentajeEncuestas = semanasEsperadas > 0 
      ? Math.round((encuestas.rows.length / semanasEsperadas) * 100)
      : 0;

    const encuestasFaltantes = Math.max(0, semanasEsperadas - encuestas.rows.length);

    const metricas = {
      puntaje_promedio: promedio,
      nivel_actual: nivelActual,
      tendencia: tendencia,
      total_encuestas: encuestas.rows.length,
      encuestas_esperadas: semanasEsperadas,
      encuestas_faltantes: encuestasFaltantes,
      porcentaje_encuestas: porcentajeEncuestas,
      citas_completadas: citas.rows.length,
      alertas_alto: alertas.rows.filter(a => a.nivel === 'alto').length,
      alertas_medio: alertas.rows.filter(a => a.nivel === 'medio').length,
      alertas_bajo: alertas.rows.filter(a => a.nivel === 'bajo').length,
      alertas_pendientes: alertas.rows.filter(a => a.nivel === 'alto' && a.estado === 'pendiente').length,
      alertas_resueltas: alertas.rows.filter(a => a.nivel === 'alto' && a.estado === 'atendida').length,
      actividades_plan_total: actividadesPlan.total_actividades,
      actividades_plan_completadas: actividadesPlan.completadas,
      actividades_plan_puntos: actividadesPlan.puntos_ganados || 0,
      porcentaje_actividades: porcentajeActividades
    };

    const varianteAnalisis = Math.floor(Math.random() * 4);
    let resumenTexto = '';
    const nombreMes = primerLunes.toLocaleDateString('es-ES', { month: 'long' });

    if (varianteAnalisis === 0) {
      if (nivelActual === 'alto') {
        resumenTexto = `El estudiante atraviesa una situación de alto riesgo (${promedio}/100). `;
        if (tendencia < -5) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos respecto a la semana anterior. `;
        } else if (tendencia > 5) {
          resumenTexto += `Mejora de +${tendencia} puntos respecto a la semana anterior, aunque se mantiene en zona crítica. `;
        }
        if (citas.rows.length === 0) {
          resumenTexto += `No ha asistido a sesiones de orientación durante ${nombreMes}, lo cual limita las oportunidades de intervención. `;
        } else {
          resumenTexto += `Ha asistido a ${citas.rows.length} sesión${citas.rows.length > 1 ? 'es' : ''} de orientación. `;
        }
        if (porcentajeActividades < 30) {
          resumenTexto += `La baja participación en actividades (${porcentajeActividades}%) sugiere dificultades para implementar estrategias de autocuidado.`;
        }
      } else if (nivelActual === 'medio') {
        resumenTexto = `Se observan indicadores moderados de riesgo (${promedio}/100). `;
        if (tendencia < -5) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos respecto a la semana anterior, lo cual requiere atención para prevenir deterioro. `;
        } else if (tendencia > 5) {
          resumenTexto += `Mejora de +${tendencia} puntos respecto a la semana anterior, lo cual es alentador. `;
        }
        if (citas.rows.length > 0) {
          resumenTexto += `Ha demostrado disposición para recibir apoyo profesional.`;
        } else {
          resumenTexto += `Sería beneficioso agendar una sesión de orientación para evaluar necesidades de apoyo.`;
        }
      } else {
        resumenTexto = `El estudiante mantiene indicadores saludables (${promedio}/100). `;
        if (tendencia > 5) {
          resumenTexto += `Continúa mejorando con +${tendencia} puntos respecto a la semana anterior. `;
        }
        if (porcentajeEncuestas === 100 && porcentajeActividades >= 70) {
          resumenTexto += `Su participación activa en el sistema refleja compromiso con su bienestar emocional.`;
        } else {
          resumenTexto += `Se recomienda mantener el seguimiento para consolidar estos resultados positivos.`;
        }
      }
    }
    
    else if (varianteAnalisis === 1) {
      if (nivelActual === 'alto') {
        resumenTexto = `Situación crítica identificada con ${promedio}/100 puntos. `;
        if (tendencia < 0) {
          resumenTexto += `Deterioro de ${Math.abs(tendencia)} puntos en la última semana. `;
        }
        if (encuestasFaltantes > 0) {
          resumenTexto += `La participación irregular en encuestas (${encuestas.rows.length}/${semanasEsperadas}) dificulta el monitoreo continuo. `;
        }
        if (actividadesPlan.total_actividades > 0 && porcentajeActividades < 40) {
          resumenTexto += `Es prioritario trabajar en la adherencia al plan de actividades para fortalecer estrategias de afrontamiento.`;
        }
      } else if (nivelActual === 'medio') {
        resumenTexto = `Nivel moderado de riesgo con ${promedio}/100 puntos promedio. `;
        if (tendencia > 0) {
          resumenTexto += `Evolución positiva de +${tendencia} puntos respecto a la semana anterior. `;
        } else if (tendencia < 0) {
          resumenTexto += `Retroceso de ${Math.abs(tendencia)} puntos en la última evaluación. `;
        }
        if (porcentajeEncuestas >= 75) {
          resumenTexto += `Su participación en encuestas (${porcentajeEncuestas}%) facilita el seguimiento adecuado. `;
        }
        if (porcentajeActividades < 50) {
          resumenTexto += `Mejorar la adherencia a actividades podría contribuir positivamente a su estado emocional.`;
        } else {
          resumenTexto += `La participación en actividades (${porcentajeActividades}%) es un factor protector importante.`;
        }
      } else {
        resumenTexto = `El estudiante presenta bienestar emocional estable (${promedio}/100). `;
        if (tendencia > 0) {
          resumenTexto += `Progreso sostenido con +${tendencia} puntos respecto a la semana anterior. `;
        }
        if (encuestas.rows.length === semanasEsperadas) {
          resumenTexto += `Su participación completa en encuestas permite un seguimiento efectivo. `;
        }
        if (citas.rows.length > 0) {
          resumenTexto += `La asistencia a orientación refuerza el enfoque preventivo del acompañamiento.`;
        }
      }
    }
    
    else if (varianteAnalisis === 2) {
      if (nivelActual === 'alto') {
        resumenTexto = `Registra ${promedio}/100 puntos en ${nombreMes}. `;
        if (tendencia < -5) {
          resumenTexto += `Deterioro significativo de ${Math.abs(tendencia)} puntos respecto a la semana anterior, indicando agravamiento de la situación. `;
        } else if (tendencia > 5) {
          resumenTexto += `Mejora de +${tendencia} puntos en la última semana, aunque permanece en alto riesgo. `;
        }
        if (citas.rows.length === 0 && metricas.alertas_alto > 0) {
          resumenTexto += `A pesar de las alertas generadas, no se ha concretado seguimiento en orientación, lo cual requiere intervención inmediata.`;
        } else {
          resumenTexto += `Requiere intensificar el acompañamiento profesional para revertir esta situación.`;
        }
      } else if (nivelActual === 'medio') {
        resumenTexto = `Promedio de ${promedio}/100 puntos en zona de precaución. `;
        if (tendencia > 5) {
          resumenTexto += `Avance positivo de +${tendencia} puntos respecto a la semana anterior, lo cual es alentador. `;
        } else if (tendencia < -5) {
          resumenTexto += `Retroceso de ${Math.abs(tendencia)} puntos en la última evaluación, sugiriendo factores estresores que requieren atención. `;
        }
        if (actividadesPlan.completadas > 0) {
          resumenTexto += `La realización de ${actividadesPlan.completadas} actividades contribuye positivamente.`;
        }
      } else {
        resumenTexto = `Mantiene equilibrio emocional con ${promedio}/100 puntos. `;
        if (tendencia > 5) {
          resumenTexto += `Mejora sostenida de +${tendencia} puntos respecto a la semana anterior, reflejando consolidación de estrategias de bienestar. `;
        }
        if (porcentajeActividades >= 70) {
          resumenTexto += `Su compromiso con actividades (${porcentajeActividades}%) fortalece factores protectores.`;
        }
      }
    }
    
    else {
      if (nivelActual === 'alto') {
        resumenTexto = `Situación de alto riesgo: ${promedio}/100 puntos, ${encuestas.rows.length}/${semanasEsperadas} encuestas, ${porcentajeActividades}% actividades`;
        if (citas.rows.length > 0) {
          resumenTexto += `, ${citas.rows.length} cita${citas.rows.length > 1 ? 's' : ''}`;
        } else {
          resumenTexto += `, sin citas`;
        }
        resumenTexto += `. `;
        if (tendencia < 0) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos en la última semana agrava el panorama. `;
        }
        resumenTexto += `Es fundamental coordinar un plan de intervención con el equipo interdisciplinario y la familia.`;
      } else if (nivelActual === 'medio') {
        resumenTexto = `Riesgo moderado con ${promedio}/100 puntos. `;
        if (tendencia > 0) {
          resumenTexto += `Evolución positiva de +${tendencia} puntos respecto a la semana anterior. `;
        } else if (tendencia < 0) {
          resumenTexto += `Descenso de ${Math.abs(tendencia)} puntos en la última evaluación. `;
        }
        const factoresPositivos = [];
        if (porcentajeEncuestas >= 75) factoresPositivos.push('buena participación en encuestas');
        if (citas.rows.length > 0) factoresPositivos.push(`${citas.rows.length} sesión${citas.rows.length > 1 ? 'es' : ''} de orientación`);
        if (porcentajeActividades >= 50) factoresPositivos.push('adherencia aceptable a actividades');
        
        if (factoresPositivos.length > 0) {
          resumenTexto += `Factores positivos: ${factoresPositivos.join(', ')}. `;
        }
        resumenTexto += `El seguimiento cercano permitirá prevenir escalamiento del riesgo.`;
      } else {
        resumenTexto = `Bienestar emocional favorable: ${promedio}/100 puntos, ${porcentajeEncuestas}% participación en encuestas, ${porcentajeActividades}% adherencia a actividades. `;
        if (tendencia > 0) {
          resumenTexto += `Progreso continuo con +${tendencia} puntos respecto a la semana anterior. `;
        }
        if (citas.rows.length > 0) {
          resumenTexto += `La participación voluntaria en orientación demuestra proactividad en su autocuidado. `;
        }
        resumenTexto += `Continuar fortaleciendo estos hábitos saludables.`;
      }
    }

    const observaciones = [];
    
    if (nivelActual === 'alto' && citas.rows.length === 0) {
      observaciones.push({
        prioridad: 'alta',
        titulo: 'Ausencia de seguimiento profesional',
        descripcion: `No ha asistido a citas de orientación durante ${nombreMes} a pesar de presentar alto riesgo. Es urgente programar una entrevista para evaluar necesidades y coordinar plan de intervención.`
      });
    } else if (citas.rows.length > 0 && nivelActual !== 'bajo') {
      observaciones.push({
        prioridad: 'baja',
        titulo: 'Disposición para recibir apoyo',
        descripcion: `Ha asistido a ${citas.rows.length} sesión${citas.rows.length > 1 ? 'es' : ''} de orientación, lo cual facilita el acompañamiento profesional y permite trabajar estrategias de afrontamiento específicas.`
      });
    }
    
    if (actividadesPlan.total_actividades > 0) {
      if (porcentajeActividades < 30) {
        observaciones.push({
          prioridad: 'alta',
          titulo: 'Baja implementación de estrategias de autocuidado',
          descripcion: `Completó solo ${actividadesPlan.completadas} de ${actividadesPlan.total_actividades} actividades (${porcentajeActividades}%). Es necesario identificar barreras y ajustar el plan para que sea más accesible y motivador.`
        });
      } else if (porcentajeActividades >= 70) {
        observaciones.push({
          prioridad: 'baja',
          titulo: 'Compromiso con plan de bienestar',
          descripcion: `Mantiene buena adherencia con ${actividadesPlan.completadas}/${actividadesPlan.total_actividades} actividades completadas (${porcentajeActividades}%), lo cual contribuye al fortalecimiento de recursos personales.`
        });
      }
    }

    if (encuestasFaltantes >= 2) {
      observaciones.push({
        prioridad: 'media',
        titulo: 'Participación irregular en monitoreo',
        descripcion: `Faltó completar ${encuestasFaltantes} encuestas de ${semanasEsperadas} esperadas. Es importante reforzar la importancia del seguimiento continuo para detectar cambios oportunamente.`
      });
    }

    const fortalezas = [];
    if (nivelActual === 'bajo') fortalezas.push(`Bienestar emocional equilibrado durante todo el mes`);
    if (porcentajeEncuestas === 100) fortalezas.push(`Compromiso con el monitoreo: completó todas las encuestas del mes`);
    else if (porcentajeEncuestas >= 75) fortalezas.push(`Participación regular en sistema de seguimiento (${porcentajeEncuestas}%)`);
    if (porcentajeActividades >= 70) fortalezas.push(`Implementa activamente estrategias de autocuidado`);
    if (citas.rows.length >= 2) fortalezas.push(`Busca apoyo profesional de manera proactiva`);
    if (tendencia > 10) fortalezas.push(`Mejora significativa respecto a la semana anterior (+${tendencia} puntos)`);
    
    if (fortalezas.length === 0) {
      if (nivelActual === 'medio') {
        fortalezas.push('Mantiene comunicación con el sistema de bienestar estudiantil');
      } else {
        fortalezas.push('Participa en el programa de seguimiento de bienestar emocional');
      }
    }

    const recomendaciones = [];
    
    if (nivelActual === 'alto') {
      recomendaciones.push({
        accion: 'Reunión con familia para diseñar red de apoyo integral y establecer compromisos compartidos',
        plazo: 'inmediato',
        responsable: 'Orientador'
      });
      
      if (citas.rows.length === 0) {
        recomendaciones.push({
          accion: 'Agendar entrevista individual urgente para evaluación de riesgo y contención emocional',
          plazo: 'inmediato',
          responsable: 'Orientador'
        });
      }
      
      if (porcentajeActividades < 30) {
        recomendaciones.push({
          accion: 'Simplificar plan de actividades priorizando 2-3 estrategias básicas de autocuidado accesibles',
          plazo: 'semanal',
          responsable: 'Tutor'
        });
      }
      
      recomendaciones.push({
        accion: 'Evaluar necesidad de derivación a profesional de salud mental externo',
        plazo: 'semanal',
        responsable: 'Orientador'
      });
      
    } else if (nivelActual === 'medio') {
      recomendaciones.push({
        accion: 'Realizar entrevista para identificar factores estresores específicos y recursos de apoyo disponibles',
        plazo: 'semanal',
        responsable: 'Orientador'
      });
      
      if (encuestasFaltantes >= 2) {
        recomendaciones.push({
          accion: 'Enviar recordatorios personalizados y explicar importancia del seguimiento continuo',
          plazo: 'semanal',
          responsable: 'Tutor'
        });
      }
      
      if (porcentajeActividades < 50) {
        recomendaciones.push({
          accion: 'Conversar sobre dificultades para completar actividades y ajustar plan según disponibilidad real',
          plazo: 'semanal',
          responsable: 'Tutor'
        });
      }
      
      recomendaciones.push({
        accion: 'Programar conversaciones breves semanales para monitorear estado emocional de manera cercana',
        plazo: 'semanal',
        responsable: 'Tutor'
      });
      
    } else {
      recomendaciones.push({
        accion: 'Mantener seguimiento mensual preventivo para consolidar factores protectores',
        plazo: 'mensual',
        responsable: 'Tutor'
      });
      
      if (porcentajeActividades < 70) {
        recomendaciones.push({
          accion: 'Proponer nuevas actividades de desarrollo personal que sean de su interés',
          plazo: 'mensual',
          responsable: 'Tutor'
        });
      }
      
      if (citas.rows.length === 0) {
        recomendaciones.push({
          accion: 'Ofrecer sesión voluntaria de orientación para fortalecer estrategias de bienestar',
          plazo: 'mensual',
          responsable: 'Orientador'
        });
      }
    }

    const analisisIA = {
      resumen_ejecutivo: resumenTexto,
      observaciones: observaciones,
      fortalezas: fortalezas,
      recomendaciones: recomendaciones.slice(0, 5),
      actividades_completadas: planesDetalle.rows
    };

    const tutorData = {
      nombre: est.tutor_nombre || null,
      email: est.tutor_email || null
    };

    const doc = new PDFDocument({ 
      size: 'LETTER',
      margins: { top: 50, bottom: 50, left: 50, right: 50 }
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Reporte_${est.nombre.replace(/\s/g, '_')}.pdf"`);
    res.setHeader('X-Estudiante-Nombre', Buffer.from(est.nombre).toString('base64'));
    res.setHeader('X-Estudiante-Email', est.email);
    res.setHeader('X-Estudiante-Curso', Buffer.from(est.curso || 'N/A').toString('base64'));
    res.setHeader('X-Orientador-Email', orientadorData.email);
    res.setHeader('X-Orientador-Nombre', Buffer.from(orientadorData.nombre).toString('base64'));
    res.setHeader('X-Tutor-Email', tutorData.email || '');
    res.setHeader('X-Tutor-Nombre', Buffer.from(tutorData.nombre || 'Sin tutor').toString('base64'));
    res.setHeader('X-Nivel', nivelActual);
    res.setHeader('X-Puntaje', promedio.toString());
    res.setHeader('X-Resumen', Buffer.from(resumenTexto.substring(0, 200)).toString('base64'));

    doc.pipe(res);

    const C = {
      primary: '#1e3a8a',
      text: '#1f2937',
      gray: '#6b7280',
      lightGray: '#e5e7eb',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444'
    };

    function lineaSeparadora() {
      doc.moveTo(50, doc.y).lineTo(562, doc.y).strokeColor(C.lightGray).lineWidth(0.5).stroke();
      doc.moveDown(1);
    }

    doc.fontSize(9).fillColor(C.gray).font('Helvetica')
       .text('REPORTE MENSUAL DE BIENESTAR ESTUDIANTIL', { align: 'center' });
    
    const periodo = `Período: ${primerLunes.toLocaleDateString('es-BO')} - ${ultimoDomingo.toLocaleDateString('es-BO')}`;
    doc.fontSize(8).fillColor(C.gray).text(periodo, { align: 'center' });
    doc.moveDown(1.5);

    doc.fontSize(20).font('Helvetica-Bold').fillColor(C.primary).text('INFORME DE BIENESTAR', { align: 'center' });
    doc.fontSize(20).fillColor(C.primary).text('ESTUDIANTIL', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(11).font('Helvetica').fillColor(C.gray).text(`Reporte Mensual - ${nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1)}`, { align: 'center' });
    doc.moveDown(2);
    lineaSeparadora();

    doc.fontSize(16).font('Helvetica-Bold').fillColor(C.text).text(est.nombre);
    doc.moveDown(0.5);
    doc.fontSize(10).font('Helvetica').fillColor(C.gray).text(`Curso: ${est.curso || 'N/A'}`);
    doc.fontSize(10).fillColor(C.gray).text(`CI: ${est.ci || 'N/A'}`);
    doc.fontSize(10).fillColor(C.gray).text(`Email: ${est.email || 'N/A'}`);
    doc.moveDown(1);

    const nivelTexto = metricas.nivel_actual === 'alto' ? 'ALTO RIESGO' : 
                       metricas.nivel_actual === 'medio' ? 'RIESGO MEDIO' : 'BAJO RIESGO';
    const nivelColor = metricas.nivel_actual === 'alto' ? C.danger : 
                       metricas.nivel_actual === 'medio' ? C.warning : C.success;
    
    const badgeY = doc.y;
    doc.roundedRect(50, badgeY, 130, 30, 5).fill(nivelColor);
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#ffffff')
       .text(nivelTexto, 50, badgeY + 10, { width: 130, align: 'center' });
    
    doc.y = badgeY + 40;
    doc.moveDown(1);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary).text('RESUMEN');
    doc.moveDown(0.5);
    doc.fontSize(10).font('Helvetica').fillColor(C.text).text(analisisIA.resumen_ejecutivo, { align: 'justify', lineGap: 2 });
    doc.moveDown(1.5);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary).text('MÉTRICAS DEL MES');
    doc.moveDown(0.8);

    const metricsY = doc.y;
    
    doc.fontSize(9).font('Helvetica-Bold').fillColor(C.gray).text('ENCUESTAS', 50, metricsY);
    doc.fontSize(18).font('Helvetica-Bold').fillColor(C.primary).text(`${metricas.total_encuestas}/${metricas.encuestas_esperadas}`, 50, metricsY + 15);
    doc.fontSize(8).font('Helvetica').fillColor(C.gray).text(metricas.encuestas_faltantes > 0 ? `Faltaron ${metricas.encuestas_faltantes}` : 'Completas', 50, metricsY + 38);

    doc.fontSize(9).font('Helvetica-Bold').fillColor(C.gray).text('ACTIVIDADES', 210, metricsY);
    doc.fontSize(18).font('Helvetica-Bold').fillColor(C.primary).text(`${metricas.porcentaje_actividades}%`, 210, metricsY + 15);
    doc.fontSize(8).font('Helvetica').fillColor(C.gray).text(`${metricas.actividades_plan_completadas}/${metricas.actividades_plan_total} realizadas`, 210, metricsY + 38);

    doc.fontSize(9).font('Helvetica-Bold').fillColor(C.gray).text('CITAS', 380, metricsY);
    const citasColor = metricas.nivel_actual === 'alto' && metricas.citas_completadas === 0 ? C.danger : C.primary;
    doc.fontSize(18).font('Helvetica-Bold').fillColor(citasColor).text(`${metricas.citas_completadas}`, 380, metricsY + 15);
    doc.fontSize(8).font('Helvetica').fillColor(C.gray).text('completadas', 380, metricsY + 38);

    doc.y = metricsY + 55;
    doc.moveDown(1);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary).text('EVOLUCIÓN DE PUNTAJE');
    doc.moveDown(0.8);

    [...encuestas.rows].reverse().forEach((enc) => {
      const puntajeNum = parseFloat(enc.puntaje) || 0;
      const barColor = puntajeNum < 40 ? C.danger : puntajeNum < 60 ? C.warning : C.success;
      
      const fechaEnc = new Date(enc.enviado_en);
      const fechaTexto = fechaEnc.toLocaleDateString('es-BO', { 
        day: '2-digit', 
        month: 'short' 
      });
      
      const barY = doc.y;
      
      doc.fontSize(9).font('Helvetica').fillColor(C.text).text(fechaTexto, 50, barY, { width: 55, align: 'left' });
      doc.roundedRect(110, barY, (puntajeNum / 100) * 300, 16, 3).fill(barColor);
      doc.fontSize(10).font('Helvetica-Bold').fillColor(C.text).text(`${puntajeNum.toFixed(0)}/100`, 420, barY, { width: 100, align: 'left' });
      
      doc.y = barY + 22;
    });

    doc.addPage();
    doc.fontSize(9).fillColor(C.gray).font('Helvetica').text('REPORTE MENSUAL DE BIENESTAR ESTUDIANTIL', { align: 'center' });
    doc.fontSize(8).fillColor(C.gray).text(periodo, { align: 'center' });
    doc.moveDown(2);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary).text('OBSERVACIONES PRINCIPALES');
    doc.moveDown(0.8);

    analisisIA.observaciones.slice(0, 2).forEach((obs, idx) => {
      const prioColor = obs.prioridad === 'alta' ? C.danger : obs.prioridad === 'media' ? C.warning : C.primary;
      const prioTexto = obs.prioridad === 'alta' ? 'PRIORIDAD ALTA' : obs.prioridad === 'media' ? 'PRIORIDAD MEDIA' : 'SEGUIMIENTO';
      doc.fontSize(8).font('Helvetica-Bold').fillColor(prioColor).text(prioTexto);
      doc.moveDown(0.3);
      doc.fontSize(11).font('Helvetica-Bold').fillColor(C.text).text(`${idx + 1}. ${obs.titulo}`);
      doc.moveDown(0.3);
      doc.fontSize(10).font('Helvetica').fillColor(C.gray).text(obs.descripcion, { align: 'justify', lineGap: 2 });
      doc.moveDown(1);
    });

    doc.moveDown(0.5);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary).text('FORTALEZAS IDENTIFICADAS');
    doc.moveDown(0.8);
    analisisIA.fortalezas.slice(0, 3).forEach(f => {
      doc.fillColor(C.success).circle(55, doc.y + 5, 3).fill();
      doc.fontSize(10).font('Helvetica').fillColor(C.text).text(f, 70, doc.y, { width: 492 });
      doc.moveDown(0.6);
    });

    doc.moveDown(1);
    lineaSeparadora();

    doc.fontSize(13).font('Helvetica-Bold').fillColor(C.primary).text('PLAN DE ACCIÓN Y SEGUIMIENTO');
    doc.moveDown(0.8);

    analisisIA.recomendaciones.slice(0, 4).forEach((rec, idx) => {
      doc.fontSize(11).font('Helvetica-Bold').fillColor(C.primary).text(`${idx + 1}.`, 50, doc.y, { width: 20 });
      doc.fontSize(10).font('Helvetica-Bold').fillColor(C.text).text(rec.accion, 70, doc.y, { width: 492 });
      doc.moveDown(0.4);
      const plazoColor = rec.plazo === 'inmediato' ? C.danger : rec.plazo === 'semanal' ? C.warning : C.primary;
      doc.fontSize(9).font('Helvetica').fillColor(C.gray).text('Plazo: ', 70, doc.y, { continued: true })
         .font('Helvetica-Bold').fillColor(plazoColor).text(rec.plazo.toUpperCase(), { continued: true })
         .font('Helvetica').fillColor(C.gray).text('  |  Responsable: ', { continued: true })
         .font('Helvetica-Bold').fillColor(C.primary).text(rec.responsable);
      doc.moveDown(1);
    });

    console.log('[N8N_PDF] ✅ PDF generado para', est.nombre);
    doc.end();

  } catch (e) {
    console.error('[N8N_PDF]', e);
    if (!res.headersSent) {
      res.status(500).json({ error: 'ERROR_GENERANDO_PDF', details: e.message });
    }
  }
});

router.get('/citas/:id/google-calendar-url', async (req, res) => {
  try {
    const citaId = parseInt(req.params.id);
    const tipo = req.query.tipo || 'estudiante';
    
    const { rows } = await pool.query(`
      SELECT 
        c.fecha, c.hora, c.tipo, c.motivo,
        e.nombre as estudiante_nombre, e.email as estudiante_email,
        o.nombre as orientador_nombre, o.email as orientador_email
      FROM citas c
      JOIN usuarios e ON e.id = c.estudiante_id
      JOIN usuarios o ON o.id = c.orientador_id
      WHERE c.id = $1
    `, [citaId]);
    
    if (!rows.length) {
      return res.status(404).json({ error: 'CITA_NO_ENCONTRADA' });
    }
    
    const cita = rows[0];
    
    const [year, month, day] = cita.fecha.split('T')[0].split('-').map(Number);
    const [hora, minuto] = cita.hora.split(':').map(Number);

    const inicio = new Date(year, month - 1, day, hora, minuto, 0);
    const fin = new Date(year, month - 1, day, hora + 1, minuto, 0); 
    
    const formatoGoogleLocal = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      const h = String(date.getHours()).padStart(2, '0');
      const min = String(date.getMinutes()).padStart(2, '0');
      const s = String(date.getSeconds()).padStart(2, '0');
      return `${y}${m}${d}T${h}${min}${s}`; 
    };
    
    const titulo = tipo === 'orientador' 
      ? `Cita con ${cita.estudiante_nombre}`
      : `Cita con ${cita.orientador_nombre}`;
    
    const descripcion = `
Cita de orientación ${cita.tipo}
${cita.motivo ? `Motivo: ${cita.motivo}` : ''}

Estudiante: ${cita.estudiante_nombre}
Email estudiante: ${cita.estudiante_email}

Orientador: ${cita.orientador_nombre}
Email orientador: ${cita.orientador_email}
    `.trim();
    
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: titulo,
      dates: `${formatoGoogleLocal(inicio)}/${formatoGoogleLocal(fin)}`,
      details: descripcion,
      location: cita.tipo === 'presencial' ? 'Oficina de Orientación' : 'Virtual',
      trp: 'false'
    });
    
    const googleCalendarUrl = `https://calendar.google.com/calendar/render?${params.toString()}`;
    
    res.json({ url: googleCalendarUrl });
    
  } catch (e) {
    console.error('[GOOGLE_CALENDAR_URL]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

module.exports = router;
