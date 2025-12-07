-- =====================================================================
-- SISTEMA DE BIENESTAR ESTUDIANTIL - ESTRUCTURA DE BASE DE DATOS
-- =====================================================================
-- Versión: 2.0
-- Descripción: Schema completo del sistema de bienestar estudiantil
-- =====================================================================

-- =====================================================================
-- 1. EXTENSIONES
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =====================================================================
-- 2. TIPOS ENUM
-- =====================================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_pregunta') THEN
    CREATE TYPE tipo_pregunta AS ENUM ('escala','opcion','texto');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'nivel_riesgo') THEN
    CREATE TYPE nivel_riesgo AS ENUM ('bajo','medio','alto');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_alerta') THEN
    CREATE TYPE estado_alerta AS ENUM ('pendiente','atendida','cerrada');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_cita') THEN
    CREATE TYPE tipo_cita AS ENUM ('presencial','virtual');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_cita') THEN
    CREATE TYPE estado_cita AS ENUM ('pendiente','confirmada','cancelada','completada');
  END IF;
END $$;

-- =====================================================================
-- 3. TABLAS BASE - IDENTIDAD Y ROLES
-- =====================================================================

CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  nombre TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  email CITEXT UNIQUE NOT NULL,
  activo BOOLEAN DEFAULT TRUE,
  ci TEXT,
  creado_en TIMESTAMP DEFAULT now(),
  actualizado_en TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_roles (
  usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
  rol_id INT REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, rol_id)
);

-- =====================================================================
-- 4. CURSOS Y PERFILES
-- =====================================================================

CREATE TABLE IF NOT EXISTS cursos (
  id SERIAL PRIMARY KEY,
  nombre TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS perfil_estudiante (
  usuario_id INT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  curso_id INT REFERENCES cursos(id) ON DELETE RESTRICT,
  fecha_ingreso DATE DEFAULT CURRENT_DATE,
  tutor_nombre TEXT,
  tutor_email CITEXT
);

CREATE TABLE IF NOT EXISTS perfil_orientador (
  usuario_id INT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS perfil_direccion (
  usuario_id INT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS asignaciones_orientador (
  id SERIAL PRIMARY KEY,
  estudiante_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  orientador_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  es_principal BOOLEAN NOT NULL DEFAULT TRUE,
  vigente_desde DATE NOT NULL DEFAULT CURRENT_DATE,
  vigente_hasta DATE,
  UNIQUE (estudiante_id, orientador_id, vigente_desde)
);

CREATE TABLE IF NOT EXISTS orientador_cursos (
  orientador_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  curso_id INT NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
  asignado_en TIMESTAMP DEFAULT now(),
  PRIMARY KEY (orientador_id, curso_id)
);

-- =====================================================================
-- 5. SISTEMA DE ENCUESTAS
-- =====================================================================

CREATE TABLE IF NOT EXISTS periodos (
  id SERIAL PRIMARY KEY,
  nombre TEXT UNIQUE NOT NULL,
  fecha_inicio DATE,
  fecha_fin DATE
);

CREATE TABLE IF NOT EXISTS encuestas (
  id SERIAL PRIMARY KEY,
  titulo TEXT NOT NULL,
  periodo_id INT REFERENCES periodos(id) ON DELETE SET NULL,
  activa BOOLEAN DEFAULT TRUE,
  creada_en TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS preguntas (
  id SERIAL PRIMARY KEY,
  texto TEXT NOT NULL,
  tipo tipo_pregunta DEFAULT 'escala',
  max_puntos NUMERIC(5,2) DEFAULT 5.0,
  activo BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS encuesta_preguntas (
  id SERIAL PRIMARY KEY,
  encuesta_id INT REFERENCES encuestas(id) ON DELETE CASCADE,
  pregunta_id INT REFERENCES preguntas(id) ON DELETE RESTRICT,
  peso NUMERIC(5,2) DEFAULT 1.0,
  UNIQUE (encuesta_id, pregunta_id)
);

CREATE TABLE IF NOT EXISTS reglas_clasificacion (
  id SERIAL PRIMARY KEY,
  encuesta_id INT REFERENCES encuestas(id) ON DELETE CASCADE,
  version INT DEFAULT 1,
  reglas_json JSONB NOT NULL,
  vigente_desde DATE DEFAULT CURRENT_DATE,
  vigente_hasta DATE
);

CREATE TABLE IF NOT EXISTS tokens_encuesta (
  id SERIAL PRIMARY KEY,
  usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
  encuesta_id INT REFERENCES encuestas(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  vence_en TIMESTAMP NOT NULL,
  usado BOOLEAN DEFAULT FALSE,
  creado_en TIMESTAMP DEFAULT now(),
  UNIQUE (usuario_id, encuesta_id)
);

-- =====================================================================
-- 6. RESPUESTAS Y ALERTAS
-- =====================================================================

CREATE TABLE IF NOT EXISTS respuestas (
  id SERIAL PRIMARY KEY,
  usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
  encuesta_id INT REFERENCES encuestas(id) ON DELETE CASCADE,
  enviado_en TIMESTAMP DEFAULT now(),
  puntaje NUMERIC(6,2),
  nivel nivel_riesgo,
  UNIQUE (usuario_id, encuesta_id)
);

CREATE TABLE IF NOT EXISTS respuestas_detalle (
  id SERIAL PRIMARY KEY,
  respuesta_id INT REFERENCES respuestas(id) ON DELETE CASCADE,
  pregunta_id INT REFERENCES preguntas(id) ON DELETE RESTRICT,
  valor TEXT NOT NULL,
  puntos NUMERIC(5,2) CHECK (puntos >= 0)
);

CREATE TABLE IF NOT EXISTS alertas (
  id SERIAL PRIMARY KEY,
  respuesta_id INT REFERENCES respuestas(id) ON DELETE SET NULL,
  usuario_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
  orientador_asignado_id INT REFERENCES usuarios(id),
  nivel nivel_riesgo NOT NULL,
  estado estado_alerta DEFAULT 'pendiente',
  comentario TEXT,
  creada_en TIMESTAMP DEFAULT now(),
  atendida_en TIMESTAMP,
  asignada_en TIMESTAMP,
  prioridad INT DEFAULT 1 CHECK (prioridad BETWEEN 1 AND 3),
  requiere_atencion_inmediata BOOLEAN DEFAULT FALSE,
  notas_orientador TEXT
);

CREATE TABLE IF NOT EXISTS seguimiento_alertas (
  id SERIAL PRIMARY KEY,
  alerta_id INT REFERENCES alertas(id) ON DELETE CASCADE,
  orientador_id INT REFERENCES usuarios(id),
  accion TEXT,
  nota TEXT,
  fecha TIMESTAMP DEFAULT now()
);

-- =====================================================================
-- 7. SISTEMA DE PUNTOS Y PREMIOS
-- =====================================================================

CREATE TABLE IF NOT EXISTS puntos_estudiante (
  id SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  puntos_totales INT DEFAULT 0,
  nivel INT DEFAULT 1,
  puntos_siguiente_nivel INT DEFAULT 500,
  creado_en TIMESTAMP DEFAULT now(),
  actualizado_en TIMESTAMP DEFAULT now(),
  UNIQUE (usuario_id)
);

CREATE TABLE IF NOT EXISTS historial_puntos (
  id SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  puntos INT NOT NULL,
  concepto VARCHAR(100) NOT NULL,
  descripcion TEXT,
  creado_en TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS premios (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  descripcion TEXT,
  costo_puntos INT NOT NULL,
  stock INT DEFAULT NULL,
  icono VARCHAR(50),
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS canjes_premios (
  id SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  premio_id INT NOT NULL REFERENCES premios(id) ON DELETE RESTRICT,
  puntos_gastados INT NOT NULL,
  codigo_retiro VARCHAR(20) UNIQUE,
  estado VARCHAR(50) DEFAULT 'pendiente',
  canjeado_en TIMESTAMP DEFAULT now(),
  retirado_en TIMESTAMP
);

-- =====================================================================
-- 8. PLANES DE BIENESTAR PERSONALIZADOS
-- =====================================================================

CREATE TABLE IF NOT EXISTS actividades_bienestar (
  id SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  semana_inicio DATE DEFAULT CURRENT_DATE,
  dia VARCHAR(20) NOT NULL,
  titulo VARCHAR(100) NOT NULL,
  descripcion TEXT,
  duracion_minutos INT DEFAULT 5,
  puntos INT DEFAULT 10,
  completada BOOLEAN DEFAULT false,
  completada_en TIMESTAMP,
  icono VARCHAR(10) DEFAULT '✨',
  creado_en TIMESTAMP DEFAULT now()
);

-- =====================================================================
-- 9. SISTEMA DE CITAS
-- =====================================================================

CREATE TABLE IF NOT EXISTS disponibilidad_orientador (
  id SERIAL PRIMARY KEY,
  orientador_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  dia_semana INT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  activo BOOLEAN DEFAULT TRUE,
  creado_en TIMESTAMP DEFAULT now(),
  UNIQUE (orientador_id, dia_semana, hora_inicio)
);

CREATE TABLE IF NOT EXISTS citas (
  id SERIAL PRIMARY KEY,
  estudiante_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  orientador_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  fecha DATE NOT NULL,
  hora TIME NOT NULL,
  tipo tipo_cita NOT NULL DEFAULT 'presencial',
  motivo TEXT,
  estado estado_cita DEFAULT 'pendiente',
  link_virtual TEXT,
  token_confirmacion TEXT UNIQUE,
  notas TEXT,
  notas_orientador TEXT,
  creada_en TIMESTAMP DEFAULT now(),
  actualizada_en TIMESTAMP DEFAULT now(),
  cancelada_en TIMESTAMP,
  motivo_cancelacion TEXT,
  completada_en TIMESTAMP,
  confirmada_en TIMESTAMP,
  recordatorio_enviado BOOLEAN DEFAULT false
);

CREATE TABLE IF NOT EXISTS recordatorios_cita (
  id SERIAL PRIMARY KEY,
  cita_id INT NOT NULL REFERENCES citas(id) ON DELETE CASCADE,
  enviado_en TIMESTAMP DEFAULT now(),
  tipo VARCHAR(50) NOT NULL,
  destinatario TEXT NOT NULL
);

-- =====================================================================
-- 10. AUTENTICACIÓN
-- =====================================================================

CREATE TABLE IF NOT EXISTS credenciales_locales (
  usuario_id INT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  email CITEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  reset_token TEXT,
  reset_expira TIMESTAMP,
  creado_en TIMESTAMP DEFAULT now()
);

-- =====================================================================
-- 11. ÍNDICES
-- =====================================================================

-- Índices de encuestas
CREATE INDEX IF NOT EXISTS idx_enctp_encuesta ON encuesta_preguntas (encuesta_id);
CREATE INDEX IF NOT EXISTS idx_token_lookup ON tokens_encuesta (token);

-- Índices de orientador_cursos
CREATE INDEX IF NOT EXISTS idx_orientador_cursos_orientador ON orientador_cursos(orientador_id);
CREATE INDEX IF NOT EXISTS idx_orientador_cursos_curso ON orientador_cursos(curso_id);

-- Índices de respuestas
CREATE INDEX IF NOT EXISTS idx_respuestas_usuario ON respuestas (usuario_id);
CREATE INDEX IF NOT EXISTS idx_respuestas_encuesta ON respuestas (encuesta_id);
CREATE INDEX IF NOT EXISTS idx_resdet_respuesta ON respuestas_detalle (respuesta_id);

-- Índices de alertas
CREATE INDEX IF NOT EXISTS idx_alertas_estado ON alertas (estado);
CREATE INDEX IF NOT EXISTS idx_alertas_usuario ON alertas (usuario_id);
CREATE INDEX IF NOT EXISTS idx_alertas_prioridad ON alertas(prioridad, estado);
CREATE INDEX IF NOT EXISTS idx_alertas_orientador ON alertas(orientador_asignado_id);
CREATE INDEX IF NOT EXISTS idx_alertas_fecha ON alertas(creada_en DESC);
CREATE INDEX IF NOT EXISTS idx_segalerta_alerta ON seguimiento_alertas (alerta_id);

-- Índices de puntos
CREATE INDEX IF NOT EXISTS idx_puntos_usuario ON puntos_estudiante(usuario_id);
CREATE INDEX IF NOT EXISTS idx_historial_usuario ON historial_puntos(usuario_id);
CREATE INDEX IF NOT EXISTS idx_historial_fecha ON historial_puntos(creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_canjes_usuario ON canjes_premios(usuario_id);
CREATE INDEX IF NOT EXISTS idx_canjes_codigo ON canjes_premios(codigo_retiro);

-- Índices de actividades
CREATE INDEX IF NOT EXISTS idx_actividades_usuario ON actividades_bienestar(usuario_id);
CREATE INDEX IF NOT EXISTS idx_actividades_semana ON actividades_bienestar(semana_inicio);
CREATE INDEX IF NOT EXISTS idx_actividades_completada ON actividades_bienestar(completada);

-- Índices de citas
CREATE INDEX IF NOT EXISTS idx_disp_orientador ON disponibilidad_orientador (orientador_id);
CREATE INDEX IF NOT EXISTS idx_citas_estudiante ON citas (estudiante_id);
CREATE INDEX IF NOT EXISTS idx_citas_orientador ON citas (orientador_id);
CREATE INDEX IF NOT EXISTS idx_citas_fecha ON citas (fecha);
CREATE INDEX IF NOT EXISTS idx_citas_estado ON citas (estado);
CREATE INDEX IF NOT EXISTS idx_citas_token ON citas (token_confirmacion);
CREATE INDEX IF NOT EXISTS idx_citas_recordatorio ON citas(fecha, hora, recordatorio_enviado, estado);
CREATE INDEX IF NOT EXISTS idx_record_cita ON recordatorios_cita (cita_id);

-- Índice parcial para evitar duplicados en citas activas
DROP INDEX IF EXISTS citas_orientador_fecha_hora_activas;
CREATE UNIQUE INDEX IF NOT EXISTS citas_orientador_fecha_hora_activas 
ON citas (orientador_id, fecha, hora) 
WHERE estado IN ('pendiente', 'confirmada');

-- Índice de autenticación
CREATE INDEX IF NOT EXISTS idx_cred_email ON credenciales_locales (email);

-- =====================================================================
-- 12. VISTAS
-- =====================================================================

CREATE OR REPLACE VIEW v_resumen_curso AS
SELECT
  c.nombre AS curso,
  e.id AS encuesta_id,
  e.titulo AS encuesta,
  p.nombre AS periodo,
  COUNT(r.id) AS total_respuestas,
  COALESCE(AVG(r.puntaje),0)::numeric(10,2) AS puntaje_promedio,
  SUM(CASE WHEN r.nivel='alto' THEN 1 ELSE 0 END) AS casos_altos
FROM cursos c
JOIN perfil_estudiante pe ON pe.curso_id = c.id
JOIN usuarios u ON u.id = pe.usuario_id
LEFT JOIN respuestas r ON r.usuario_id = u.id
LEFT JOIN encuestas e ON e.id = r.encuesta_id
LEFT JOIN periodos p ON p.id = e.periodo_id
GROUP BY c.nombre, e.id, e.titulo, p.nombre
ORDER BY c.nombre, e.titulo;

CREATE OR REPLACE VIEW v_dashboard_alertas AS
SELECT 
  COUNT(CASE WHEN a.estado = 'pendiente' AND a.nivel = 'alto' THEN 1 END) AS criticas_pendientes,
  COUNT(CASE WHEN a.estado = 'pendiente' AND a.nivel = 'medio' THEN 1 END) AS medias_pendientes,
  COUNT(CASE WHEN a.estado = 'pendiente' AND a.nivel = 'bajo' THEN 1 END) AS bajas_pendientes,
  COUNT(CASE WHEN a.estado = 'atendida' THEN 1 END) AS atendidas_total,
  COUNT(CASE WHEN a.creada_en > NOW() - INTERVAL '7 days' THEN 1 END) AS nuevas_semana,
  COUNT(CASE WHEN a.creada_en > NOW() - INTERVAL '24 hours' THEN 1 END) AS nuevas_hoy
FROM alertas a;

CREATE OR REPLACE VIEW v_alertas_detalladas AS
SELECT 
  a.id AS alerta_id,
  a.nivel,
  a.estado,
  a.creada_en,
  a.atendida_en,
  a.comentario,
  a.prioridad,
  a.requiere_atencion_inmediata,
  e.id AS estudiante_id,
  e.nombre AS estudiante_nombre,
  e.email AS estudiante_email,
  e.ci AS estudiante_ci,
  pe.curso_id,
  c.nombre AS curso_nombre,
  o.id AS orientador_id,
  o.nombre AS orientador_nombre,
  r.puntaje AS ultimo_puntaje,
  r.enviado_en AS fecha_encuesta,
  (SELECT COUNT(*) FROM alertas WHERE usuario_id = e.id) AS total_alertas_estudiante,
  (SELECT COUNT(*) FROM alertas WHERE usuario_id = e.id AND nivel = 'alto') AS alertas_altas_previas
FROM alertas a
JOIN usuarios e ON e.id = a.usuario_id
LEFT JOIN perfil_estudiante pe ON pe.usuario_id = e.id
LEFT JOIN cursos c ON c.id = pe.curso_id
LEFT JOIN usuarios o ON o.id = a.orientador_asignado_id
LEFT JOIN respuestas r ON r.id = a.respuesta_id
ORDER BY 
  CASE WHEN a.nivel = 'alto' THEN 1 WHEN a.nivel = 'medio' THEN 2 ELSE 3 END,
  a.creada_en DESC;

CREATE OR REPLACE VIEW v_citas_completas AS
SELECT
  c.id,
  c.fecha,
  c.hora,
  c.tipo,
  c.estado,
  c.motivo,
  c.link_virtual,
  c.token_confirmacion,
  c.creada_en,
  est.id AS estudiante_id,
  est.nombre AS estudiante_nombre,
  est.email AS estudiante_email,
  ori.id AS orientador_id,
  ori.nombre AS orientador_nombre,
  ori.email AS orientador_email,
  po.usuario_id AS orientador_perfil_id,
  pe.curso_id,
  cur.nombre AS curso_nombre
FROM citas c
JOIN usuarios est ON est.id = c.estudiante_id
JOIN usuarios ori ON ori.id = c.orientador_id
LEFT JOIN perfil_orientador po ON po.usuario_id = ori.id
LEFT JOIN perfil_estudiante pe ON pe.usuario_id = est.id
LEFT JOIN cursos cur ON cur.id = pe.curso_id
ORDER BY c.fecha DESC, c.hora DESC;

-- =====================================================================
-- 13. FUNCIONES Y TRIGGERS
-- =====================================================================

-- Función: Sincronizar email de credenciales
CREATE OR REPLACE FUNCTION fn_sync_cred_email()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE credenciales_locales
  SET email = NEW.email
  WHERE usuario_id = NEW.id;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_cred_email ON usuarios;
CREATE TRIGGER trg_sync_cred_email
AFTER UPDATE OF email ON usuarios
FOR EACH ROW EXECUTE FUNCTION fn_sync_cred_email();

-- Función: Actualizar puntos de estudiante
CREATE OR REPLACE FUNCTION fn_actualizar_puntos_estudiante()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE puntos_estudiante
  SET 
    puntos_totales = puntos_totales + NEW.puntos,
    nivel = FLOOR((puntos_totales + NEW.puntos) / 500) + 1,
    puntos_siguiente_nivel = ((FLOOR((puntos_totales + NEW.puntos) / 500) + 1) * 500),
    actualizado_en = now()
  WHERE usuario_id = NEW.usuario_id;
  
  IF NOT FOUND THEN
    INSERT INTO puntos_estudiante (usuario_id, puntos_totales, nivel, puntos_siguiente_nivel)
    VALUES (NEW.usuario_id, NEW.puntos, 1, 500);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_actualizar_puntos ON historial_puntos;
CREATE TRIGGER trg_actualizar_puntos
AFTER INSERT ON historial_puntos
FOR EACH ROW EXECUTE FUNCTION fn_actualizar_puntos_estudiante();

-- Función: Obtener o crear plan semanal
CREATE OR REPLACE FUNCTION obtener_plan_semanal(p_usuario_id INT)
RETURNS TABLE (
  id INT,
  dia VARCHAR(20),
  titulo VARCHAR(100),
  descripcion TEXT,
  duracion_minutos INT,
  puntos INT,
  completada BOOLEAN,
  completada_en TIMESTAMP,
  icono VARCHAR(10)
) AS $$
DECLARE
  v_lunes DATE;
  v_tiene_plan BOOLEAN;
BEGIN
  v_lunes := DATE_TRUNC('week', CURRENT_DATE);
  
  SELECT EXISTS(
    SELECT 1 FROM actividades_bienestar 
    WHERE usuario_id = p_usuario_id 
    AND semana_inicio = v_lunes
  ) INTO v_tiene_plan;
  
  IF NOT v_tiene_plan THEN
    INSERT INTO actividades_bienestar (usuario_id, semana_inicio, dia, titulo, descripcion, duracion_minutos, puntos, icono)
    VALUES
      (p_usuario_id, v_lunes, 'Lunes', 'Ejercicio de respiración', '5 minutos de respiración profunda al despertar', 5, 10, '🧘'),
      (p_usuario_id, v_lunes, 'Martes', 'Evita pantallas antes de dormir', 'No usar celular 30 minutos antes de acostarte', 30, 15, '📵'),
      (p_usuario_id, v_lunes, 'Miércoles', 'Escribe en tu diario personal', 'Reflexiona sobre tu día y tus emociones', 10, 10, '📝'),
      (p_usuario_id, v_lunes, 'Jueves', 'Actividad física recreativa', '30 minutos de deporte o ejercicio que disfrutes', 30, 20, '⚽'),
      (p_usuario_id, v_lunes, 'Viernes', 'Momento de gratitud', 'Escribe 3 cosas por las que estás agradecido', 5, 10, '🙏'),
      (p_usuario_id, v_lunes, 'Sábado', 'Tiempo con amigos/familia', 'Dedica tiempo de calidad a tus seres queridos', 60, 15, '👥'),
      (p_usuario_id, v_lunes, 'Domingo', 'Planifica tu semana', 'Organiza tus tareas y objetivos para la próxima semana', 15, 10, '📅');
  END IF;
  
  RETURN QUERY
  SELECT 
    a.id,
    a.dia,
    a.titulo,
    a.descripcion,
    a.duracion_minutos,
    a.puntos,
    a.completada,
    a.completada_en,
    a.icono
  FROM actividades_bienestar a
  WHERE a.usuario_id = p_usuario_id
  AND a.semana_inicio = v_lunes
  ORDER BY 
    CASE a.dia
      WHEN 'Lunes' THEN 1
      WHEN 'Martes' THEN 2
      WHEN 'Miércoles' THEN 3
      WHEN 'Jueves' THEN 4
      WHEN 'Viernes' THEN 5
      WHEN 'Sábado' THEN 6
      WHEN 'Domingo' THEN 7
    END;
END;
$$ LANGUAGE plpgsql;

-- Función: Generar token de confirmación
CREATE OR REPLACE FUNCTION generar_token_confirmacion()
RETURNS TEXT AS $$
BEGIN
  RETURN encode(gen_random_bytes(20), 'hex');
END;
$$ LANGUAGE plpgsql;

-- Función: Trigger para generar token de cita
CREATE OR REPLACE FUNCTION fn_generar_token_cita()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.token_confirmacion IS NULL THEN
    NEW.token_confirmacion := generar_token_confirmacion();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_generar_token_cita ON citas;
CREATE TRIGGER trg_generar_token_cita
BEFORE INSERT ON citas
FOR EACH ROW EXECUTE FUNCTION fn_generar_token_cita();

-- Función: Actualizar fecha de modificación de cita
CREATE OR REPLACE FUNCTION fn_actualizar_fecha_cita()
RETURNS TRIGGER AS $$
BEGIN
  NEW.actualizada_en := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_actualizar_fecha_cita ON citas;
CREATE TRIGGER trg_actualizar_fecha_cita
BEFORE UPDATE ON citas
FOR EACH ROW EXECUTE FUNCTION fn_actualizar_fecha_cita();

-- Función: Verificar disponibilidad de cita
CREATE OR REPLACE FUNCTION verificar_disponibilidad_cita(
  p_orientador_id INT,
  p_fecha DATE,
  p_hora TIME
) RETURNS BOOLEAN AS $$
DECLARE
  v_dia_semana INT;
  v_disponible BOOLEAN;
BEGIN
  v_dia_semana := EXTRACT(DOW FROM p_fecha);
  
  SELECT EXISTS(
    SELECT 1 
    FROM disponibilidad_orientador 
    WHERE orientador_id = p_orientador_id 
      AND dia_semana = v_dia_semana
      AND hora_inicio <= p_hora 
      AND hora_fin > p_hora
      AND activo = true
  ) INTO v_disponible;
  
  IF NOT v_disponible THEN
    RETURN false;
  END IF;
  
  SELECT NOT EXISTS(
    SELECT 1 
    FROM citas 
    WHERE orientador_id = p_orientador_id 
      AND fecha = p_fecha 
      AND hora = p_hora
      AND estado IN ('pendiente', 'confirmada')
  ) INTO v_disponible;
  
  RETURN v_disponible;
END;
$$ LANGUAGE plpgsql;

-- Función: Asignar orientador a alerta
CREATE OR REPLACE FUNCTION asignar_orientador_alerta(
  p_alerta_id INT,
  p_orientador_id INT
) RETURNS BOOLEAN AS $$
BEGIN
  UPDATE alertas 
  SET orientador_asignado_id = p_orientador_id,
      asignada_en = NOW()
  WHERE id = p_alerta_id 
    AND estado = 'pendiente';
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql;

-- Función: Atender alerta
CREATE OR REPLACE FUNCTION atender_alerta(
  p_alerta_id INT,
  p_orientador_id INT,
  p_comentario TEXT DEFAULT NULL,
  p_notas TEXT DEFAULT NULL
) RETURNS BOOLEAN AS $$
BEGIN
  UPDATE alertas 
  SET estado = 'atendida',
      atendida_en = NOW(),
      orientador_asignado_id = COALESCE(orientador_asignado_id, p_orientador_id),
      comentario = COALESCE(p_comentario, comentario),
      notas_orientador = p_notas
  WHERE id = p_alerta_id;
  
  IF FOUND THEN
    INSERT INTO seguimiento_alertas (alerta_id, orientador_id, accion, nota)
    VALUES (p_alerta_id, p_orientador_id, 'atendida', p_notas);
  END IF;
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql;

-- Función: Obtener estadísticas de estudiante
CREATE OR REPLACE FUNCTION obtener_estadisticas_estudiante(p_estudiante_id INT)
RETURNS TABLE (
  total_alertas INT,
  alertas_altas INT,
  alertas_medias INT,
  alertas_bajas INT,
  promedio_puntaje NUMERIC,
  tendencia TEXT,
  ultima_alerta DATE,
  dias_sin_alertas INT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COUNT(a.id)::INT AS total_alertas,
    COUNT(CASE WHEN a.nivel = 'alto' THEN 1 END)::INT AS alertas_altas,
    COUNT(CASE WHEN a.nivel = 'medio' THEN 1 END)::INT AS alertas_medias,
    COUNT(CASE WHEN a.nivel = 'bajo' THEN 1 END)::INT AS alertas_bajas,
    AVG(r.puntaje) AS promedio_puntaje,
    CASE 
      WHEN AVG(r.puntaje) > 70 THEN 'mejorando'
      WHEN AVG(r.puntaje) < 40 THEN 'empeorando'
      ELSE 'estable'
    END AS tendencia,
    MAX(a.creada_en)::DATE AS ultima_alerta,
    COALESCE(EXTRACT(DAY FROM NOW() - MAX(a.creada_en))::INT, 0) AS dias_sin_alertas
  FROM usuarios u
  LEFT JOIN alertas a ON a.usuario_id = u.id
  LEFT JOIN respuestas r ON r.usuario_id = u.id
  WHERE u.id = p_estudiante_id
  GROUP BY u.id;
END;
$$ LANGUAGE plpgsql;

-- Función: Auto-asignar alertas críticas
CREATE OR REPLACE FUNCTION fn_auto_asignar_alerta_critica()
RETURNS TRIGGER AS $$
DECLARE
  v_orientador_id INT;
BEGIN
  IF NEW.nivel = 'alto' AND NEW.orientador_asignado_id IS NULL THEN
    SELECT u.id INTO v_orientador_id
    FROM usuarios u
    JOIN user_roles ur ON ur.usuario_id = u.id
    JOIN roles r ON r.id = ur.rol_id AND r.nombre = 'orientador'
    LEFT JOIN alertas a ON a.orientador_asignado_id = u.id AND a.estado = 'pendiente'
    WHERE u.activo = TRUE
    GROUP BY u.id
    ORDER BY COUNT(a.id) ASC
    LIMIT 1;
    
    IF v_orientador_id IS NOT NULL THEN
      NEW.orientador_asignado_id = v_orientador_id;
      NEW.asignada_en = NOW();
      NEW.requiere_atencion_inmediata = TRUE;
      NEW.prioridad = 1;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_asignar_alerta ON alertas;
CREATE TRIGGER trg_auto_asignar_alerta
BEFORE INSERT ON alertas
FOR EACH ROW EXECUTE FUNCTION fn_auto_asignar_alerta_critica();