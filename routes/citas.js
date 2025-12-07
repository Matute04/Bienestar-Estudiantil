const express = require('express');
const pool = require('../db/pool');

const router = express.Router();

router.get('/orientadores-disponibles', async (req, res) => {
  try {
    const query = `
      SELECT DISTINCT
        u.id,
        u.nombre,
        u.email,
        COALESCE(
          (SELECT jsonb_agg(jsonb_build_object(
            'dia_semana', d.dia_semana,
            'hora_inicio', d.hora_inicio::text,
            'hora_fin', d.hora_fin::text
          ))
          FROM disponibilidad_orientador d
          WHERE d.orientador_id = u.id AND d.activo = true
          GROUP BY d.orientador_id),
          '[]'::jsonb
        ) AS disponibilidad
      FROM usuarios u
      JOIN user_roles ur ON ur.usuario_id = u.id
      JOIN roles r ON r.id = ur.rol_id
      JOIN perfil_orientador po ON po.usuario_id = u.id
      WHERE r.nombre = 'orientador' 
        AND u.activo = true
      ORDER BY u.nombre
    `;
    
    const { rows } = await pool.query(query);
    
    const orientadores = rows.map(o => ({
      ...o,
      disponible: Array.isArray(o.disponibilidad) && o.disponibilidad.length > 0
    }));
    
    res.json(orientadores);
  } catch (e) {
    console.error('[ORIENTADORES_DISPONIBLES]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.get('/horarios-disponibles/:orientadorId', async (req, res) => {
  const { orientadorId } = req.params;
  const { fecha } = req.query;
  
  try {
    if (!fecha) {
      return res.status(400).json({ error: 'FECHA_REQUERIDA' });
    }
    
    const [year, month, day] = fecha.split('-').map(Number);
    const fechaObj = new Date(year, month - 1, day);
    const diaSemana = fechaObj.getDay();
    
    console.log(`[HORARIOS] Fecha: ${fecha}, Día semana: ${diaSemana}`);
    
    const dispQuery = `
      SELECT hora_inicio, hora_fin
      FROM disponibilidad_orientador
      WHERE orientador_id = $1 
        AND dia_semana = $2 
        AND activo = true
      ORDER BY hora_inicio
    `;
    
    const { rows: disponibilidad } = await pool.query(dispQuery, [orientadorId, diaSemana]);
    
    if (disponibilidad.length === 0) {
      return res.json({ horarios: [] });
    }
    
    const citasQuery = `
      SELECT hora
      FROM citas
      WHERE orientador_id = $1 
        AND fecha = $2::date
        AND estado IN ('pendiente', 'confirmada')
    `;
    
    const { rows: citasAgendadas } = await pool.query(citasQuery, [orientadorId, fecha]);
    const horasOcupadas = new Set(citasAgendadas.map(c => c.hora));
    
    const horarios = [];
    
    for (const bloque of disponibilidad) {
      const [inicioH, inicioM] = bloque.hora_inicio.split(':').map(Number);
      const [finH, finM] = bloque.hora_fin.split(':').map(Number);
      
      let hora = inicioH;
      const finHora = finH;
      
      while (hora < finHora) {
        const horaStr = `${String(hora).padStart(2, '0')}:00:00`;
        const horaDisplay = `${String(hora).padStart(2, '0')}:00`;
        
        if (!horasOcupadas.has(horaStr)) {
          horarios.push({
            hora: horaDisplay,
            disponible: true
          });
        }
        
        hora++;
      }
    }
    
    res.json({ horarios });
  } catch (e) {
    console.error('[HORARIOS_DISPONIBLES]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.post('/agendar', async (req, res) => {
  const { estudiante_id, orientador_id, fecha, hora, tipo, motivo } = req.body;
  
  if (!estudiante_id || !orientador_id || !fecha || !hora || !tipo) {
    return res.status(400).json({ error: 'DATOS_INCOMPLETOS' });
  }
  
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    console.log(`[AGENDAR] Fecha recibida: ${fecha}, Hora: ${hora}`);
    
    const estQuery = await client.query(
      'SELECT id, nombre, email FROM usuarios WHERE id = $1 AND activo = true',
      [estudiante_id]
    );
    
    if (estQuery.rowCount === 0) {
      throw new Error('ESTUDIANTE_NO_ENCONTRADO');
    }
    
    const estudiante = estQuery.rows[0];
    
    const oriQuery = await client.query(
      'SELECT id, nombre, email FROM usuarios WHERE id = $1 AND activo = true',
      [orientador_id]
    );
    
    if (oriQuery.rowCount === 0) {
      throw new Error('ORIENTADOR_NO_ENCONTRADO');
    }
    
    const orientador = oriQuery.rows[0];
    
    const disponible = await client.query(
      'SELECT verificar_disponibilidad_cita($1, $2::date, $3::time) AS disponible',
      [orientador_id, fecha, hora]
    );
    
    if (!disponible.rows[0].disponible) {
      throw new Error('HORARIO_NO_DISPONIBLE');
    }
    
    const insertQuery = `
      INSERT INTO citas (
        estudiante_id, orientador_id, fecha, hora, tipo, motivo, estado
      ) VALUES ($1, $2, $3::date, $4::time, $5, $6, 'pendiente')
      RETURNING id, token_confirmacion, fecha, hora
    `;
    
    const { rows } = await client.query(insertQuery, [
      estudiante_id, orientador_id, fecha, hora, tipo, motivo || ''
    ]);
    
    const cita = rows[0];
    console.log(`[AGENDAR] Cita guardada con fecha: ${cita.fecha}, Estado: pendiente`);
    
    await client.query('COMMIT');
    
    res.status(201).json({
      ok: true,
      cita: {
        id: cita.id,
        token: cita.token_confirmacion,
        orientador: orientador.nombre,
        fecha: cita.fecha,
        hora: cita.hora,
        tipo
      }
    });
    
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[AGENDAR_CITA]', e);
    
    if (e.message === 'HORARIO_NO_DISPONIBLE') {
      return res.status(409).json({ error: 'HORARIO_NO_DISPONIBLE', message: 'Este horario ya no está disponible' });
    }
    
    res.status(400).json({ error: e.message || 'ERROR_AL_AGENDAR' });
  } finally {
    client.release();
  }
});

router.get('/estudiante/:estudianteId', async (req, res) => {
  const { estudianteId } = req.params;
  
  try {
    const query = `
      SELECT 
        c.id,
        c.fecha::text as fecha,
        c.hora::text as hora,
        c.tipo,
        c.motivo,
        c.estado,
        c.creada_en,
        o.nombre AS orientador_nombre,
        o.email AS orientador_email
      FROM citas c
      JOIN usuarios o ON o.id = c.orientador_id
      WHERE c.estudiante_id = $1
      ORDER BY c.fecha DESC, c.hora DESC
    `;
    
    const { rows } = await pool.query(query, [estudianteId]);
    res.json(rows);
    
  } catch (e) {
    console.error('[CITAS_ESTUDIANTE]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.get('/orientador/:orientadorId', async (req, res) => {
  const { orientadorId } = req.params;
  
  try {
    const query = `
      SELECT 
        c.id,
        c.fecha::text as fecha,
        c.hora::text as hora,
        c.tipo,
        c.motivo,
        c.estado,
        c.creada_en,
        e.id AS estudiante_id,          
        e.nombre AS estudiante_nombre,
        e.email AS estudiante_email
      FROM citas c
      JOIN usuarios e ON e.id = c.estudiante_id
      WHERE c.orientador_id = $1
      ORDER BY c.fecha ASC, c.hora ASC
    `;
    
    const { rows } = await pool.query(query, [orientadorId]);
    res.json(rows);
    
  } catch (e) {
    console.error('[CITAS_ORIENTADOR]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.put('/:citaId/confirmar', async (req, res) => {
  const { citaId } = req.params;
  const { orientador_id } = req.body;
  
  try {
    const verificar = await pool.query(
      'SELECT id, estado FROM citas WHERE id = $1 AND orientador_id = $2',
      [citaId, orientador_id]
    );
    
    if (verificar.rowCount === 0) {
      return res.status(404).json({ error: 'CITA_NO_ENCONTRADA' });
    }
    
    if (verificar.rows[0].estado === 'cancelada') {
      return res.status(400).json({ error: 'CITA_CANCELADA' });
    }
    
    if (verificar.rows[0].estado === 'confirmada') {
      return res.status(400).json({ error: 'CITA_YA_CONFIRMADA' });
    }
    
    await pool.query(
      `UPDATE citas 
       SET estado = 'confirmada', 
           confirmada_en = NOW()
       WHERE id = $1`,
      [citaId]
    );
    
    res.json({ ok: true, message: 'Cita confirmada exitosamente' });
    
  } catch (e) {
    console.error('[CONFIRMAR_CITA]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.put('/:citaId/cancelar', async (req, res) => {
  const { citaId } = req.params;
  const { usuario_id, motivo_cancelacion } = req.body;
  
  try {
    const verificar = await pool.query(
      'SELECT id, estado, estudiante_id, orientador_id FROM citas WHERE id = $1 AND (estudiante_id = $2 OR orientador_id = $2)',
      [citaId, usuario_id]
    );
    
    if (verificar.rowCount === 0) {
      return res.status(404).json({ error: 'CITA_NO_ENCONTRADA' });
    }
    
    if (verificar.rows[0].estado === 'cancelada') {
      return res.status(400).json({ error: 'CITA_YA_CANCELADA' });
    }
    
    await pool.query(
      `UPDATE citas 
       SET estado = 'cancelada', 
           motivo_cancelacion = $1,
           cancelada_en = NOW()
       WHERE id = $2`,
      [motivo_cancelacion || 'Sin motivo especificado', citaId]
    );
    
    console.log(`[CANCELAR_CITA] Cita ${citaId} cancelada. Horario liberado.`);
    res.json({ ok: true, message: 'Cita cancelada exitosamente' });
    
  } catch (e) {
    console.error('[CANCELAR_CITA]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.put('/:citaId/completar', async (req, res) => {
  const { citaId } = req.params;
  const { orientador_id, estudiante_id, notas, otorgar_puntos } = req.body;
  
  console.log('[COMPLETAR_CITA] Inicio:', { citaId, orientador_id, estudiante_id, otorgar_puntos });
  
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const verificar = await client.query(
      'SELECT id, estado FROM citas WHERE id = $1 AND orientador_id = $2',
      [citaId, orientador_id]
    );
    
    if (verificar.rowCount === 0) {
      await client.query('ROLLBACK');
      console.log('[COMPLETAR_CITA] Cita no encontrada');
      return res.status(404).json({ error: 'CITA_NO_ENCONTRADA' });
    }
    
    if (verificar.rows[0].estado === 'completada') {
      await client.query('ROLLBACK');
      console.log('[COMPLETAR_CITA] Cita ya completada');
      return res.status(400).json({ error: 'CITA_YA_COMPLETADA' });
    }
    
    await client.query(
      `UPDATE citas 
       SET estado = 'completada',
           notas_orientador = $1,
           completada_en = NOW()
       WHERE id = $2`,
      [notas || null, citaId]
    );
    
    console.log('[COMPLETAR_CITA] Cita actualizada');
    
    if (otorgar_puntos && estudiante_id) {
      console.log('[COMPLETAR_CITA] Otorgando 20 puntos a estudiante:', estudiante_id);
      
      await client.query(
        `INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion)
         VALUES ($1, 20, 'asistencia_cita', 'Asistió a cita con orientador')`,
        [estudiante_id]
      );
      
      console.log('[COMPLETAR_CITA] Puntos otorgados exitosamente');
    }
    
    await client.query('COMMIT');
    
    res.json({ 
      ok: true, 
      message: 'Cita completada exitosamente',
      puntos_otorgados: otorgar_puntos ? 20 : 0
    });
    
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[COMPLETAR_CITA] Error:', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  } finally {
    client.release();
  }
});

router.get('/token/:token', async (req, res) => {
  const { token } = req.params;
  
  try {
    const query = `
      SELECT 
        c.id,
        c.fecha::text as fecha,
        c.hora::text as hora,
        c.tipo,
        c.motivo,
        c.estado,
        o.nombre AS orientador_nombre,
        o.email AS orientador_email,
        e.nombre AS estudiante_nombre,
        e.email AS estudiante_email
      FROM citas c
      JOIN usuarios o ON o.id = c.orientador_id
      JOIN usuarios e ON e.id = c.estudiante_id
      WHERE c.token_confirmacion = $1
    `;
    
    const { rows } = await pool.query(query, [token]);
    
    if (rows.length === 0) {
      return res.status(404).json({ error: 'CITA_NO_ENCONTRADA' });
    }
    
    res.json(rows[0]);
    
  } catch (e) {
    console.error('[OBTENER_CITA_TOKEN]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

router.get('/recordatorios_pendientes', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        c.id,
        c.fecha,
        c.hora,
        c.tipo,
        c.motivo,
        c.estado,
        c.estudiante_id,
        e.nombre AS estudiante_nombre,
        e.email AS estudiante_email,
        c.orientador_id,
        o.nombre AS orientador_nombre,
        o.email AS orientador_email,
        (c.fecha::timestamp + c.hora::time) AS cita_timestamp,
        ROUND(EXTRACT(EPOCH FROM ((c.fecha::timestamp + c.hora::time) - NOW())) / 3600) + 4 AS horas_restantes
      FROM citas c
      JOIN usuarios e ON e.id = c.estudiante_id
      JOIN usuarios o ON o.id = c.orientador_id
      WHERE c.estado IN ('pendiente', 'confirmada')
        AND (c.fecha::timestamp + c.hora::time) > NOW()
        AND (c.fecha::timestamp + c.hora::time) <= NOW() + INTERVAL '72 hours'
      ORDER BY c.fecha, c.hora
    `);
    const citas = rows.map(row => ({
      ...row,
      horas_restantes: Number(row.horas_restantes) 
    }));

    res.json({
      count: citas.length,
      citas
    });

  } catch (e) {
    console.error('[RECORDATORIOS_PENDIENTES]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

module.exports = router;