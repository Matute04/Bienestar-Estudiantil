-- =====================================================================
-- SISTEMA DE BIENESTAR ESTUDIANTIL
-- =====================================================================

-- =====================================================================
-- 1. ROLES BÁSICOS
-- =====================================================================

INSERT INTO roles (nombre) VALUES
  ('estudiante'), 
  ('orientador'), 
  ('direccion'), 
  ('admin')
ON CONFLICT (nombre) DO NOTHING;

-- =====================================================================
-- 2. CURSOS
-- =====================================================================

INSERT INTO cursos (nombre) VALUES
  ('1° A'), ('1° B'),
  ('2° A'), ('2° B'),
  ('3° A'), ('3° B'),
  ('4° A'), ('4° B'),
  ('5° A'), ('5° B'),
  ('6° A'), ('6° B')
ON CONFLICT (nombre) DO NOTHING;

-- =====================================================================
-- 3. USUARIOS - 6 ESTUDIANTES, 3 ORIENTADORES, 2 DIRECCIÓN
-- =====================================================================

INSERT INTO usuarios (nombre, email, ci, activo) VALUES
  -- 6 Estudiantes
  ('Matías Gutierrez', 'gutierrezequiel78@gmail.com', '10976345', true),
  ('Ana Torres López', 'ana.torres@estudiantes.edu', '11234567', true),
  ('Carlos Mendoza Ríos', 'carlos.mendoza@estudiantes.edu', '10987654', true),
  ('María Fernández Silva', 'maria.fernandez@estudiantes.edu', '11445566', true),
  ('Luis Alberto Rojas', 'luis.rojas@estudiantes.edu', '10223344', true),
  ('Sofía Vargas Castro', 'sofia.vargas@estudiantes.edu', '11556677', true),
  
  -- 3 Orientadores
  ('Dr. Roberto Sánchez', 'roberto.sanchez@orientadores.edu', '8765432', true),
  ('Lic. Carla Mendoza', 'carla.mendoza@orientadores.edu', '8876543', true),
  ('Psic. Daniel Quiroga', 'daniel.quiroga@orientadores.edu', '8987654', true),
  
  -- 2 Dirección
  ('Lic. Patricia Guzmán', 'direccion.academica@colegio.edu', '7654321', true),
  ('Mgr. Jorge Villarroel', 'direccion.bienestar@colegio.edu', '7765432', true)
ON CONFLICT (email) DO UPDATE 
SET nombre = EXCLUDED.nombre, ci = EXCLUDED.ci;

-- =====================================================================
-- 4. CREDENCIALES (password: 123456 para todos)
-- =====================================================================

INSERT INTO credenciales_locales (usuario_id, email, password_hash)
SELECT u.id, u.email, crypt('123456', gen_salt('bf', 12))
FROM usuarios u
WHERE u.email IN (
  'gutierrezequiel78@gmail.com',
  'ana.torres@estudiantes.edu',
  'carlos.mendoza@estudiantes.edu',
  'maria.fernandez@estudiantes.edu',
  'luis.rojas@estudiantes.edu',
  'sofia.vargas@estudiantes.edu',
  'roberto.sanchez@orientadores.edu',
  'carla.mendoza@orientadores.edu',
  'daniel.quiroga@orientadores.edu',
  'direccion.academica@colegio.edu',
  'direccion.bienestar@colegio.edu'
)
ON CONFLICT (usuario_id) DO UPDATE
SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash;

-- =====================================================================
-- 5. ASIGNACIÓN DE ROLES
-- =====================================================================

DO $$
DECLARE 
  r_est INT; 
  r_ori INT; 
  r_dir INT;
BEGIN
  SELECT id INTO r_est FROM roles WHERE nombre='estudiante';
  SELECT id INTO r_ori FROM roles WHERE nombre='orientador';
  SELECT id INTO r_dir FROM roles WHERE nombre='direccion';

  -- Estudiantes
  INSERT INTO user_roles (usuario_id, rol_id)
  SELECT id, r_est FROM usuarios
  WHERE email IN (
    'gutierrezequiel78@gmail.com',
    'ana.torres@estudiantes.edu',
    'carlos.mendoza@estudiantes.edu',
    'maria.fernandez@estudiantes.edu',
    'luis.rojas@estudiantes.edu',
    'sofia.vargas@estudiantes.edu'
  )
  ON CONFLICT DO NOTHING;

  -- Orientadores
  INSERT INTO user_roles (usuario_id, rol_id)
  SELECT id, r_ori FROM usuarios 
  WHERE email IN (
    'roberto.sanchez@orientadores.edu',
    'carla.mendoza@orientadores.edu',
    'daniel.quiroga@orientadores.edu'
  )
  ON CONFLICT DO NOTHING;

  -- Dirección
  INSERT INTO user_roles (usuario_id, rol_id)
  SELECT id, r_dir FROM usuarios 
  WHERE email IN (
    'direccion.academica@colegio.edu',
    'direccion.bienestar@colegio.edu'
  )
  ON CONFLICT DO NOTHING;
END $$;

-- =====================================================================
-- 6. PERFILES DE ESTUDIANTES (con datos de tutores)
-- =====================================================================

-- Matías - 3° A
INSERT INTO perfil_estudiante (usuario_id, curso_id, fecha_ingreso, tutor_nombre, tutor_email)
SELECT u.id, c.id, CURRENT_DATE - INTERVAL '2 years', 'Ezequiel Coronado', 'ezequielcoronado48@gmail.com'
FROM usuarios u
CROSS JOIN cursos c
WHERE u.email = 'gutierrezequiel78@gmail.com' AND c.nombre='3° A'
ON CONFLICT (usuario_id) DO UPDATE 
SET curso_id = EXCLUDED.curso_id, 
    tutor_nombre = EXCLUDED.tutor_nombre, 
    tutor_email = EXCLUDED.tutor_email;

-- Ana - 2° B
INSERT INTO perfil_estudiante (usuario_id, curso_id, fecha_ingreso, tutor_nombre, tutor_email)
SELECT u.id, c.id, CURRENT_DATE - INTERVAL '1 year', 'Carmen López', 'carmen.lopez@gmail.com'
FROM usuarios u
CROSS JOIN cursos c
WHERE u.email = 'ana.torres@estudiantes.edu' AND c.nombre='2° B'
ON CONFLICT (usuario_id) DO UPDATE 
SET curso_id = EXCLUDED.curso_id, 
    tutor_nombre = EXCLUDED.tutor_nombre, 
    tutor_email = EXCLUDED.tutor_email;

-- Carlos - 4° A
INSERT INTO perfil_estudiante (usuario_id, curso_id, fecha_ingreso, tutor_nombre, tutor_email)
SELECT u.id, c.id, CURRENT_DATE - INTERVAL '3 years', 'Jorge Mendoza', 'jorge.mendoza@hotmail.com'
FROM usuarios u
CROSS JOIN cursos c
WHERE u.email = 'carlos.mendoza@estudiantes.edu' AND c.nombre='4° A'
ON CONFLICT (usuario_id) DO UPDATE 
SET curso_id = EXCLUDED.curso_id, 
    tutor_nombre = EXCLUDED.tutor_nombre, 
    tutor_email = EXCLUDED.tutor_email;

-- María - 2° A
INSERT INTO perfil_estudiante (usuario_id, curso_id, fecha_ingreso, tutor_nombre, tutor_email)
SELECT u.id, c.id, CURRENT_DATE - INTERVAL '1 year', 'Patricia Silva', 'patricia.silva@yahoo.com'
FROM usuarios u
CROSS JOIN cursos c
WHERE u.email = 'maria.fernandez@estudiantes.edu' AND c.nombre='2° A'
ON CONFLICT (usuario_id) DO UPDATE 
SET curso_id = EXCLUDED.curso_id, 
    tutor_nombre = EXCLUDED.tutor_nombre, 
    tutor_email = EXCLUDED.tutor_email;

-- Luis - 5° B
INSERT INTO perfil_estudiante (usuario_id, curso_id, fecha_ingreso, tutor_nombre, tutor_email)
SELECT u.id, c.id, CURRENT_DATE - INTERVAL '4 years', 'Alberto Rojas', 'alberto.rojas@outlook.com'
FROM usuarios u
CROSS JOIN cursos c
WHERE u.email = 'luis.rojas@estudiantes.edu' AND c.nombre='5° B'
ON CONFLICT (usuario_id) DO UPDATE 
SET curso_id = EXCLUDED.curso_id, 
    tutor_nombre = EXCLUDED.tutor_nombre, 
    tutor_email = EXCLUDED.tutor_email;

-- Sofía - 3° B
INSERT INTO perfil_estudiante (usuario_id, curso_id, fecha_ingreso, tutor_nombre, tutor_email)
SELECT u.id, c.id, CURRENT_DATE - INTERVAL '2 years', 'Marta Castro', 'marta.castro@gmail.com'
FROM usuarios u
CROSS JOIN cursos c
WHERE u.email = 'sofia.vargas@estudiantes.edu' AND c.nombre='3° B'
ON CONFLICT (usuario_id) DO UPDATE 
SET curso_id = EXCLUDED.curso_id, 
    tutor_nombre = EXCLUDED.tutor_nombre, 
    tutor_email = EXCLUDED.tutor_email;

-- =====================================================================
-- 7. PERFILES DE ORIENTADORES Y DIRECCIÓN
-- =====================================================================

INSERT INTO perfil_orientador (usuario_id)
SELECT u.id FROM usuarios u 
WHERE u.email IN (
  'roberto.sanchez@orientadores.edu',
  'carla.mendoza@orientadores.edu',
  'daniel.quiroga@orientadores.edu'
)
ON CONFLICT (usuario_id) DO NOTHING;

INSERT INTO perfil_direccion (usuario_id)
SELECT u.id FROM usuarios u 
WHERE u.email IN (
  'direccion.academica@colegio.edu',
  'direccion.bienestar@colegio.edu'
)
ON CONFLICT (usuario_id) DO NOTHING;

-- =====================================================================
-- 8. ASIGNACIÓN DE CURSOS A ORIENTADORES
-- =====================================================================

DO $$
DECLARE
  roberto_id INT;
  carla_id INT;
  daniel_id INT;
BEGIN
  SELECT id INTO roberto_id FROM usuarios WHERE email='roberto.sanchez@orientadores.edu';
  SELECT id INTO carla_id FROM usuarios WHERE email='carla.mendoza@orientadores.edu';
  SELECT id INTO daniel_id FROM usuarios WHERE email='daniel.quiroga@orientadores.edu';
  
  -- Dr. Roberto Sánchez: 1° A, 2° A, 3° A, 4° A
  INSERT INTO orientador_cursos (orientador_id, curso_id)
  SELECT roberto_id, c.id FROM cursos c 
  WHERE c.nombre IN ('1° A', '2° A', '3° A', '4° A')
  ON CONFLICT DO NOTHING;
  
  -- Lic. Carla Mendoza: 1° B, 2° B, 3° B
  INSERT INTO orientador_cursos (orientador_id, curso_id)
  SELECT carla_id, c.id FROM cursos c 
  WHERE c.nombre IN ('1° B', '2° B', '3° B')
  ON CONFLICT DO NOTHING;
  
  -- Psic. Daniel Quiroga: 4° B, 5° A, 5° B, 6° A, 6° B
  INSERT INTO orientador_cursos (orientador_id, curso_id)
  SELECT daniel_id, c.id FROM cursos c 
  WHERE c.nombre IN ('4° B', '5° A', '5° B', '6° A', '6° B')
  ON CONFLICT DO NOTHING;
END $$;

-- =====================================================================
-- 9. PERIODO ACADÉMICO
-- =====================================================================

INSERT INTO periodos (nombre, fecha_inicio, fecha_fin)
VALUES 
  ('2025 - Trimestre 3', '2025-09-01', '2025-11-30'),
  ('2025 - Trimestre 4', '2025-12-01', CURRENT_DATE + INTERVAL '90 days')
ON CONFLICT (nombre) DO NOTHING;

-- =====================================================================
-- 10. ENCUESTA BÁSICA (4 preguntas)
-- =====================================================================

INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta semanal de bienestar emocional', p.id, true
FROM periodos p
WHERE p.nombre='2025 - Trimestre 4'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta semanal de bienestar emocional'
  );

DO $$
DECLARE 
  enc_id INT; 
  q1 INT; q2 INT; q3 INT; q4 INT;
BEGIN
  SELECT id INTO enc_id 
  FROM encuestas 
  WHERE titulo='Encuesta semanal de bienestar emocional' 
  LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo)
    VALUES ('¿Cómo te sentiste esta semana?', 'escala', 5, true)
    ON CONFLICT DO NOTHING RETURNING id INTO q1;
    IF q1 IS NULL THEN 
      SELECT id INTO q1 FROM preguntas 
      WHERE texto='¿Cómo te sentiste esta semana?' LIMIT 1; 
    END IF;

    INSERT INTO preguntas (texto, tipo, max_puntos, activo)
    VALUES ('¿Cómo estuvo tu nivel de energía?', 'escala', 5, true)
    ON CONFLICT DO NOTHING RETURNING id INTO q2;
    IF q2 IS NULL THEN 
      SELECT id INTO q2 FROM preguntas 
      WHERE texto='¿Cómo estuvo tu nivel de energía?' LIMIT 1; 
    END IF;

    INSERT INTO preguntas (texto, tipo, max_puntos, activo)
    VALUES ('¿Cómo estuvo tu nivel de estrés?', 'escala', 5, true)
    ON CONFLICT DO NOTHING RETURNING id INTO q3;
    IF q3 IS NULL THEN 
      SELECT id INTO q3 FROM preguntas 
      WHERE texto='¿Cómo estuvo tu nivel de estrés?' LIMIT 1; 
    END IF;

    INSERT INTO preguntas (texto, tipo, max_puntos, activo)
    VALUES ('¿Cómo te sentiste con tus relaciones/amigos?', 'escala', 5, true)
    ON CONFLICT DO NOTHING RETURNING id INTO q4;
    IF q4 IS NULL THEN 
      SELECT id INTO q4 FROM preguntas 
      WHERE texto='¿Cómo te sentiste con tus relaciones/amigos?' LIMIT 1; 
    END IF;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1)
    ON CONFLICT (encuesta_id, pregunta_id) DO NOTHING;

    IF NOT EXISTS (SELECT 1 FROM reglas_clasificacion WHERE encuesta_id=enc_id) THEN
      INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
      VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb);
    END IF;
  END IF;
END $$;

-- =====================================================================
-- 11. ENCUESTAS SEMANALES DE OCTUBRE (6 encuestas de 10-12 preguntas)
-- =====================================================================

-- Encuesta 1ra semana de octubre
INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta 1ra semana de octubre', p.id, false
FROM periodos p
WHERE p.nombre='2025 - Trimestre 3'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta 1ra semana de octubre'
  );

DO $$
DECLARE 
  enc_id INT;
  q1 INT; q2 INT; q3 INT; q4 INT; q5 INT; q6 INT; q7 INT; q8 INT; q9 INT; q10 INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas WHERE titulo='Encuesta 1ra semana de octubre' LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo te sentiste emocionalmente esta semana?', 'escala', 5, true) RETURNING id INTO q1;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo estuvo tu nivel de energía?', 'escala', 5, true) RETURNING id INTO q2;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu nivel de estrés?', 'escala', 5, true) RETURNING id INTO q3;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fueron tus relaciones con compañeros?', 'escala', 5, true) RETURNING id INTO q4;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu calidad de sueño?', 'escala', 5, true) RETURNING id INTO q5;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo estuvo tu capacidad de concentración?', 'escala', 5, true) RETURNING id INTO q6;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue la carga de tareas esta semana?', 'escala', 5, true) RETURNING id INTO q7;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste seguro en el colegio?', 'escala', 5, true) RETURNING id INTO q8;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Presenciaste o experimentaste bullying esta semana?', 'escala', 5, true) RETURNING id INTO q9;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Sientes que puedes pedir apoyo a orientadores o profesores?', 'escala', 5, true) RETURNING id INTO q10;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1), (enc_id, q5, 1),
      (enc_id, q6, 1), (enc_id, q7, 1), (enc_id, q8, 1), (enc_id, q9, 1), (enc_id, q10, 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
    VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Encuesta 2da semana de octubre
INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta 2da semana de octubre', p.id, false
FROM periodos p
WHERE p.nombre='2025 - Trimestre 3'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta 2da semana de octubre'
  );

DO $$
DECLARE 
  enc_id INT;
  q1 INT; q2 INT; q3 INT; q4 INT; q5 INT; q6 INT; q7 INT; q8 INT; q9 INT; q10 INT; q11 INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas WHERE titulo='Encuesta 2da semana de octubre' LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo te sentiste esta semana?', 'escala', 5, true) RETURNING id INTO q1;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo estuvo tu motivación para estudiar?', 'escala', 5, true) RETURNING id INTO q2;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Qué tan estresado te sentiste?', 'escala', 5, true) RETURNING id INTO q3;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu descanso y sueño?', 'escala', 5, true) RETURNING id INTO q4;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste abrumado por la cantidad de trabajo?', 'escala', 5, true) RETURNING id INTO q5;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tus emociones o problemas personales afectaron tu desempeño?', 'escala', 5, true) RETURNING id INTO q6;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fueron tus interacciones con amigos?', 'escala', 5, true) RETURNING id INTO q7;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Pudiste mantener tu atención en clases?', 'escala', 5, true) RETURNING id INTO q8;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste apoyado por tus profesores?', 'escala', 5, true) RETURNING id INTO q9;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Experimentaste situaciones de acoso o bullying?', 'escala', 5, true) RETURNING id INTO q10;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sientes seguro emocionalmente en el colegio?', 'escala', 5, true) RETURNING id INTO q11;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1), (enc_id, q5, 1),
      (enc_id, q6, 1), (enc_id, q7, 1), (enc_id, q8, 1), (enc_id, q9, 1), (enc_id, q10, 1),
      (enc_id, q11, 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
    VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Encuesta 3ra semana de octubre
INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta 3ra semana de octubre', p.id, false
FROM periodos p
WHERE p.nombre='2025 - Trimestre 3'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta 3ra semana de octubre'
  );

DO $$
DECLARE 
  enc_id INT;
  q1 INT; q2 INT; q3 INT; q4 INT; q5 INT; q6 INT; q7 INT; q8 INT; q9 INT; q10 INT; q11 INT; q12 INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas WHERE titulo='Encuesta 3ra semana de octubre' LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo te sentiste emocionalmente?', 'escala', 5, true) RETURNING id INTO q1;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo estuvo tu nivel de energía diaria?', 'escala', 5, true) RETURNING id INTO q2;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cuánto estrés sentiste esta semana?', 'escala', 5, true) RETURNING id INTO q3;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo estuvo tu calidad de sueño y descanso?', 'escala', 5, true) RETURNING id INTO q4;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Qué tan motivado te sentiste para aprender?', 'escala', 5, true) RETURNING id INTO q5;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿La carga de trabajo fue manejable?', 'escala', 5, true) RETURNING id INTO q6;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu concentración en clase?', 'escala', 5, true) RETURNING id INTO q7;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo te sentiste con tus compañeros de clase?', 'escala', 5, true) RETURNING id INTO q8;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste seguro física y emocionalmente?', 'escala', 5, true) RETURNING id INTO q9;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Hubo situaciones de bullying o acoso?', 'escala', 5, true) RETURNING id INTO q10;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Problemas personales afectaron tu rendimiento?', 'escala', 5, true) RETURNING id INTO q11;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Confías en pedir apoyo si lo necesitas?', 'escala', 5, true) RETURNING id INTO q12;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1), (enc_id, q5, 1),
      (enc_id, q6, 1), (enc_id, q7, 1), (enc_id, q8, 1), (enc_id, q9, 1), (enc_id, q10, 1),
      (enc_id, q11, 1), (enc_id, q12, 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
    VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Encuesta 4ta semana de octubre
INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta 4ta semana de octubre', p.id, false
FROM periodos p
WHERE p.nombre='2025 - Trimestre 3'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta 4ta semana de octubre'
  );

DO $$
DECLARE 
  enc_id INT;
  q1 INT; q2 INT; q3 INT; q4 INT; q5 INT; q6 INT; q7 INT; q8 INT; q9 INT; q10 INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas WHERE titulo='Encuesta 4ta semana de octubre' LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo te sentiste esta semana?', 'escala', 5, true) RETURNING id INTO q1;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu nivel de estrés?', 'escala', 5, true) RETURNING id INTO q2;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Pudiste dormir bien y descansar?', 'escala', 5, true) RETURNING id INTO q3;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tu energía fue suficiente para tus actividades?', 'escala', 5, true) RETURNING id INTO q4;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Qué tan concentrado estuviste en clase?', 'escala', 5, true) RETURNING id INTO q5;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿La cantidad de tareas fue manejable?', 'escala', 5, true) RETURNING id INTO q6;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu motivación esta semana?', 'escala', 5, true) RETURNING id INTO q7;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te llevaste bien con tus amigos?', 'escala', 5, true) RETURNING id INTO q8;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Viste o experimentaste acoso?', 'escala', 5, true) RETURNING id INTO q9;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sientes cómodo pidiendo ayuda?', 'escala', 5, true) RETURNING id INTO q10;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1), (enc_id, q5, 1),
      (enc_id, q6, 1), (enc_id, q7, 1), (enc_id, q8, 1), (enc_id, q9, 1), (enc_id, q10, 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
    VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Encuesta 1ra semana de noviembre
INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta 1ra semana de noviembre', p.id, false
FROM periodos p
WHERE p.nombre='2025 - Trimestre 3'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta 1ra semana de noviembre'
  );

DO $$
DECLARE 
  enc_id INT;
  q1 INT; q2 INT; q3 INT; q4 INT; q5 INT; q6 INT; q7 INT; q8 INT; q9 INT; q10 INT; q11 INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas WHERE titulo='Encuesta 1ra semana de noviembre' LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo estuvo tu estado emocional?', 'escala', 5, true) RETURNING id INTO q1;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tu nivel de energía fue adecuado?', 'escala', 5, true) RETURNING id INTO q2;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Qué tanto estrés experimentaste?', 'escala', 5, true) RETURNING id INTO q3;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Dormiste bien esta semana?', 'escala', 5, true) RETURNING id INTO q4;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste motivado para estudiar?', 'escala', 5, true) RETURNING id INTO q5;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿La carga académica fue razonable?', 'escala', 5, true) RETURNING id INTO q6;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Lograste concentrarte adecuadamente?', 'escala', 5, true) RETURNING id INTO q7;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tus relaciones sociales estuvieron bien?', 'escala', 5, true) RETURNING id INTO q8;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste seguro en tu entorno?', 'escala', 5, true) RETURNING id INTO q9;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Notaste situaciones de bullying?', 'escala', 5, true) RETURNING id INTO q10;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Sabes a quién acudir si necesitas apoyo?', 'escala', 5, true) RETURNING id INTO q11;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1), (enc_id, q5, 1),
      (enc_id, q6, 1), (enc_id, q7, 1), (enc_id, q8, 1), (enc_id, q9, 1), (enc_id, q10, 1),
      (enc_id, q11, 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
    VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Encuesta 2da semana de noviembre
INSERT INTO encuestas (titulo, periodo_id, activa)
SELECT 'Encuesta 2da semana de noviembre', p.id, false
FROM periodos p
WHERE p.nombre='2025 - Trimestre 3'
  AND NOT EXISTS (
    SELECT 1 FROM encuestas e 
    WHERE e.titulo='Encuesta 2da semana de noviembre'
  );

DO $$
DECLARE 
  enc_id INT;
  q1 INT; q2 INT; q3 INT; q4 INT; q5 INT; q6 INT; q7 INT; q8 INT; q9 INT; q10 INT; q11 INT; q12 INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas WHERE titulo='Encuesta 2da semana de noviembre' LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo te sentiste emocionalmente esta semana?', 'escala', 5, true) RETURNING id INTO q1;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tu energía estuvo en buen nivel?', 'escala', 5, true) RETURNING id INTO q2;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cuánto estrés sentiste?', 'escala', 5, true) RETURNING id INTO q3;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Cómo fue tu calidad de sueño?', 'escala', 5, true) RETURNING id INTO q4;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Estuviste motivado con tus estudios?', 'escala', 5, true) RETURNING id INTO q5;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste abrumado por las tareas?', 'escala', 5, true) RETURNING id INTO q6;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Pudiste concentrarte bien en clase?', 'escala', 5, true) RETURNING id INTO q7;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tus amistades te apoyaron?', 'escala', 5, true) RETURNING id INTO q8;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Te sentiste seguro emocionalmente?', 'escala', 5, true) RETURNING id INTO q9;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Presenciaste acoso o bullying?', 'escala', 5, true) RETURNING id INTO q10;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Tus emociones afectaron tu desempeño académico?', 'escala', 5, true) RETURNING id INTO q11;
    INSERT INTO preguntas (texto, tipo, max_puntos, activo) VALUES 
      ('¿Confías en el apoyo de orientadores?', 'escala', 5, true) RETURNING id INTO q12;

    INSERT INTO encuesta_preguntas (encuesta_id, pregunta_id, peso) VALUES
      (enc_id, q1, 1), (enc_id, q2, 1), (enc_id, q3, 1), (enc_id, q4, 1), (enc_id, q5, 1),
      (enc_id, q6, 1), (enc_id, q7, 1), (enc_id, q8, 1), (enc_id, q9, 1), (enc_id, q10, 1),
      (enc_id, q11, 1), (enc_id, q12, 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO reglas_clasificacion (encuesta_id, version, reglas_json)
    VALUES (enc_id, 1, '{"bajo":">=70","medio":"40-69.99","alto":"<40"}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- =====================================================================
-- 12. RESPUESTAS A ENCUESTAS (historial completo - todos responden todas)
-- =====================================================================

DO $$
DECLARE
  enc_1oct INT; enc_2oct INT; enc_3oct INT; enc_4oct INT;
  enc_1nov INT; enc_2nov INT; enc_actual INT;
  matias_id INT; ana_id INT; carlos_id INT; maria_id INT; luis_id INT; sofia_id INT;
BEGIN
  -- IDs de encuestas
  SELECT id INTO enc_1oct FROM encuestas WHERE titulo='Encuesta 1ra semana de octubre' LIMIT 1;
  SELECT id INTO enc_2oct FROM encuestas WHERE titulo='Encuesta 2da semana de octubre' LIMIT 1;
  SELECT id INTO enc_3oct FROM encuestas WHERE titulo='Encuesta 3ra semana de octubre' LIMIT 1;
  SELECT id INTO enc_4oct FROM encuestas WHERE titulo='Encuesta 4ta semana de octubre' LIMIT 1;
  SELECT id INTO enc_1nov FROM encuestas WHERE titulo='Encuesta 1ra semana de noviembre' LIMIT 1;
  SELECT id INTO enc_2nov FROM encuestas WHERE titulo='Encuesta 2da semana de noviembre' LIMIT 1;
  SELECT id INTO enc_actual FROM encuestas WHERE titulo='Encuesta semanal de bienestar emocional' LIMIT 1;
  
  -- IDs de estudiantes
  SELECT id INTO matias_id FROM usuarios WHERE email='gutierrezequiel78@gmail.com';
  SELECT id INTO ana_id FROM usuarios WHERE email='ana.torres@estudiantes.edu';
  SELECT id INTO carlos_id FROM usuarios WHERE email='carlos.mendoza@estudiantes.edu';
  SELECT id INTO maria_id FROM usuarios WHERE email='maria.fernandez@estudiantes.edu';
  SELECT id INTO luis_id FROM usuarios WHERE email='luis.rojas@estudiantes.edu';
  SELECT id INTO sofia_id FROM usuarios WHERE email='sofia.vargas@estudiantes.edu';
  
  -- ================================================================
  -- ENCUESTA 1RA SEMANA DE OCTUBRE (1-6 oct 2025)
  -- ================================================================
  IF enc_1oct IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_1oct, 68, 'medio', '2025-10-03 19:00:00'),
      (ana_id, enc_1oct, 82, 'bajo', '2025-10-02 18:30:00'),
      (carlos_id, enc_1oct, 52, 'medio', '2025-10-04 20:15:00'),
      (maria_id, enc_1oct, 58, 'medio', '2025-10-03 17:45:00'),
      (luis_id, enc_1oct, 88, 'bajo', '2025-10-02 16:30:00'),
      (sofia_id, enc_1oct, 55, 'medio', '2025-10-05 21:00:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
  
  -- ================================================================
  -- ENCUESTA 2DA SEMANA DE OCTUBRE (7-13 oct 2025)
  -- ================================================================
  IF enc_2oct IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_2oct, 62, 'medio', '2025-10-10 18:30:00'),
      (ana_id, enc_2oct, 78, 'bajo', '2025-10-09 19:00:00'),
      (carlos_id, enc_2oct, 48, 'medio', '2025-10-11 21:00:00'),
      (maria_id, enc_2oct, 60, 'medio', '2025-10-10 17:30:00'),
      (luis_id, enc_2oct, 85, 'bajo', '2025-10-08 17:00:00'),
      (sofia_id, enc_2oct, 45, 'medio', '2025-10-12 22:00:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
  
  -- ================================================================
  -- ENCUESTA 3RA SEMANA DE OCTUBRE (14-20 oct 2025)
  -- ================================================================
  IF enc_3oct IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_3oct, 58, 'medio', '2025-10-17 19:15:00'),
      (ana_id, enc_3oct, 85, 'bajo', '2025-10-16 18:00:00'),
      (carlos_id, enc_3oct, 43, 'medio', '2025-10-18 20:30:00'),
      (maria_id, enc_3oct, 63, 'medio', '2025-10-17 18:45:00'),
      (luis_id, enc_3oct, 90, 'bajo', '2025-10-15 17:15:00'),
      (sofia_id, enc_3oct, 37, 'alto', '2025-10-19 23:00:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
  
  -- ================================================================
  -- ENCUESTA 4TA SEMANA DE OCTUBRE (21-27 oct 2025)
  -- ================================================================
  IF enc_4oct IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_4oct, 54, 'medio', '2025-10-24 20:00:00'),
      (ana_id, enc_4oct, 80, 'bajo', '2025-10-23 19:30:00'),
      (carlos_id, enc_4oct, 38, 'alto', '2025-10-25 21:45:00'),
      (maria_id, enc_4oct, 61, 'medio', '2025-10-24 18:00:00'),
      (luis_id, enc_4oct, 87, 'bajo', '2025-10-22 16:45:00'),
      (sofia_id, enc_4oct, 32, 'alto', '2025-10-26 23:30:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
  
  -- ================================================================
  -- ENCUESTA 1RA SEMANA DE NOVIEMBRE (1-7 nov 2025)
  -- ================================================================
  IF enc_1nov IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_1nov, 51, 'medio', '2025-11-04 19:00:00'),
      (ana_id, enc_1nov, 77, 'bajo', '2025-11-03 18:15:00'),
      (carlos_id, enc_1nov, 34, 'alto', '2025-11-05 22:00:00'),
      (maria_id, enc_1nov, 64, 'medio', '2025-11-04 17:45:00'),
      (luis_id, enc_1nov, 84, 'bajo', '2025-11-02 17:30:00'),
      (sofia_id, enc_1nov, 26, 'alto', '2025-11-06 23:15:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
  
  -- ================================================================
  -- ENCUESTA 2DA SEMANA DE NOVIEMBRE (8-14 nov 2025)
  -- ================================================================
  IF enc_2nov IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_2nov, 48, 'medio', '2025-11-11 20:00:00'),
      (ana_id, enc_2nov, 81, 'bajo', '2025-11-10 19:00:00'),
      (carlos_id, enc_2nov, 31, 'alto', '2025-11-12 22:30:00'),
      (maria_id, enc_2nov, 66, 'medio', '2025-11-11 18:30:00'),
      (luis_id, enc_2nov, 86, 'bajo', '2025-11-09 17:00:00'),
      (sofia_id, enc_2nov, 24, 'alto', '2025-11-13 23:45:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
  
  -- ================================================================
  -- ENCUESTA ACTUAL (23-29 nov 2025) - SEMANA ACTIVA
  -- ================================================================
  IF enc_actual IS NOT NULL THEN
    INSERT INTO respuestas (usuario_id, encuesta_id, puntaje, nivel, enviado_en) VALUES
      (matias_id, enc_actual, 55, 'medio', '2025-11-24 18:30:00'),
      (ana_id, enc_actual, 80, 'bajo', '2025-11-25 19:00:00'),
      (carlos_id, enc_actual, 35, 'alto', '2025-11-26 20:15:00'),
      (maria_id, enc_actual, 62, 'medio', '2025-11-23 17:45:00'),
      (luis_id, enc_actual, 75, 'bajo', '2025-11-22 16:30:00'),
      (sofia_id, enc_actual, 28, 'alto', '2025-11-26 21:00:00')
    ON CONFLICT (usuario_id, encuesta_id) DO NOTHING;
  END IF;
END $$;

-- =====================================================================
-- 13. ALERTAS (generadas automáticamente desde TODAS las respuestas)
-- =====================================================================

-- Crear alertas para TODAS las respuestas históricas
-- Una alerta por cada respuesta, respetando su nivel y fecha
INSERT INTO alertas (respuesta_id, usuario_id, nivel, estado, creada_en)
SELECT 
  r.id,
  r.usuario_id,
  r.nivel,
  CASE 
    -- Solo las alertas de nivel ALTO tienen estado 'pendiente'
    WHEN r.nivel = 'alto' THEN 'pendiente'::estado_alerta
    -- Las de nivel medio y bajo son solo informativas (estado NULL)
    ELSE NULL
  END,
  r.enviado_en  -- ✅ Usar la fecha real de cuando respondió la encuesta
FROM respuestas r
WHERE NOT EXISTS (
  SELECT 1 FROM alertas a 
  WHERE a.respuesta_id = r.id
)
ORDER BY r.enviado_en;

-- Asignar orientadores a las alertas ALTAS pendientes
DO $$
DECLARE
  alerta_record RECORD;
  orientador_id_asignado INT;
BEGIN
  -- Para cada alerta alta pendiente sin orientador asignado
  FOR alerta_record IN 
    SELECT a.id, a.usuario_id, pe.curso_id
    FROM alertas a
    JOIN usuarios u ON u.id = a.usuario_id
    LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
    WHERE a.nivel = 'alto' 
      AND a.estado = 'pendiente'
      AND a.orientador_asignado_id IS NULL
  LOOP
    -- Buscar el orientador asignado al curso del estudiante
    SELECT oc.orientador_id INTO orientador_id_asignado
    FROM orientador_cursos oc
    WHERE oc.curso_id = alerta_record.curso_id
    LIMIT 1;
    
    -- Si se encontró orientador, asignar la alerta
    IF orientador_id_asignado IS NOT NULL THEN
      UPDATE alertas 
      SET orientador_asignado_id = orientador_id_asignado,
          asignada_en = creada_en + INTERVAL '1 hour',
          prioridad = 1,
          requiere_atencion_inmediata = true
      WHERE id = alerta_record.id;
    END IF;
  END LOOP;
END $$;

-- Marcar algunas alertas como atendidas (para realismo)
DO $$
DECLARE
  carla_id INT;
BEGIN
  SELECT id INTO carla_id FROM usuarios WHERE email='carla.mendoza@orientadores.edu';
  
  -- Marcar la alerta más antigua de Sofía como atendida
  UPDATE alertas a
  SET estado = 'atendida',
      atendida_en = creada_en + INTERVAL '8 hours',
      comentario = 'Estudiante muestra signos de estrés académico. Se programó sesión de apoyo.',
      notas_orientador = 'Primera sesión realizada. Estudiante receptiva. Se acordó plan de seguimiento semanal.'
  WHERE a.id = (
    SELECT a2.id 
    FROM alertas a2
    JOIN usuarios u ON u.id = a2.usuario_id
    WHERE u.email = 'sofia.vargas@estudiantes.edu'
      AND a2.nivel = 'alto'
      AND a2.estado = 'pendiente'
    ORDER BY a2.creada_en ASC
    LIMIT 1
  );
END $$;

-- =====================================================================
-- 14. PREMIOS
-- =====================================================================

INSERT INTO premios (nombre, descripcion, costo_puntos, stock, icono, activo) VALUES
  ('Libro', 'Libro a elección del catálogo', 100, 20, '📚', true),
  ('Mochila', 'Mochila escolar de marca', 200, 15, '🎒', true),
  ('Diploma', 'Diploma de reconocimiento', 300, NULL, '🏅', true),
  ('Auriculares', 'Auriculares inalámbricos', 500, 10, '🎧', true),
  ('Set útiles', 'Set completo de útiles escolares', 80, 8, '✏️', true),
  ('Cine 2x1', 'Entrada doble para cine', 150, 20, '🎬', true),
  ('USB 32GB', 'Memoria USB de 32GB', 120, 15, '💾', true),
  ('Taller arte', 'Inscripción a taller de arte', 250, 12, '🎨', true),
  ('Entrada museo', 'Entrada al museo de ciencias', 90, 25, '🏛️', true),
  ('Sudadera colegio', 'Sudadera con logo del colegio', 180, 10, '👕', true)
ON CONFLICT DO NOTHING;

-- =====================================================================
-- 15. INICIALIZAR PUNTOS PARA ESTUDIANTES
-- =====================================================================

INSERT INTO puntos_estudiante (usuario_id, puntos_totales, nivel, puntos_siguiente_nivel)
SELECT u.id, 0, 1, 500
FROM usuarios u
JOIN user_roles ur ON ur.usuario_id = u.id
JOIN roles r ON r.id = ur.rol_id
WHERE r.nombre = 'estudiante'
ON CONFLICT (usuario_id) DO NOTHING;

-- =====================================================================
-- 16. HISTORIAL DE PUNTOS (actividades completadas)
-- =====================================================================

DO $$
DECLARE
  matias_id INT; ana_id INT; carlos_id INT; maria_id INT; luis_id INT; sofia_id INT;
BEGIN
  SELECT id INTO matias_id FROM usuarios WHERE email='gutierrezequiel78@gmail.com';
  SELECT id INTO ana_id FROM usuarios WHERE email='ana.torres@estudiantes.edu';
  SELECT id INTO carlos_id FROM usuarios WHERE email='carlos.mendoza@estudiantes.edu';
  SELECT id INTO maria_id FROM usuarios WHERE email='maria.fernandez@estudiantes.edu';
  SELECT id INTO luis_id FROM usuarios WHERE email='luis.rojas@estudiantes.edu';
  SELECT id INTO sofia_id FROM usuarios WHERE email='sofia.vargas@estudiantes.edu';
  
  -- Matías: Semana completa anterior (95 pts)
  INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion, creado_en) VALUES
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Respiración consciente', NOW() - INTERVAL '7 days'),
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Caminata al aire libre', NOW() - INTERVAL '6 days'),
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Journaling emocional', NOW() - INTERVAL '5 days'),
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Ejercicio moderado', NOW() - INTERVAL '4 days'),
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Tiempo con amigos', NOW() - INTERVAL '3 days'),
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Planifica tu semana', NOW() - INTERVAL '2 days'),
    (matias_id, 10, 'actividad_bienestar', 'Completaste: Rutina de sueño', NOW() - INTERVAL '1 day'),
    (matias_id, 25, 'semana_completa', '¡Semana completa! 7/7 actividades + 25 pts BONUS', NOW() - INTERVAL '1 day');
  
  -- Ana: 4 actividades esta semana (40 pts)
  INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion, creado_en) VALUES
    (ana_id, 10, 'actividad_bienestar', 'Completaste: Yoga matutino', NOW() - INTERVAL '6 days'),
    (ana_id, 10, 'actividad_bienestar', 'Completaste: Desayuno nutritivo', NOW() - INTERVAL '4 days'),
    (ana_id, 10, 'actividad_bienestar', 'Completaste: Meditación guiada', NOW() - INTERVAL '2 days'),
    (ana_id, 10, 'actividad_bienestar', 'Completaste: Lectura recreativa', NOW() - INTERVAL '1 day');
  
  -- Carlos: 2 actividades (20 pts) - bajo por estrés alto
  INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion, creado_en) VALUES
    (carlos_id, 10, 'actividad_bienestar', 'Completaste: Respiración de calma', NOW() - INTERVAL '3 days'),
    (carlos_id, 10, 'actividad_bienestar', 'Completaste: Escribe sobre hoy', NOW() - INTERVAL '1 day');
  
  -- María: 5 actividades (50 pts)
  INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion, creado_en) VALUES
    (maria_id, 10, 'actividad_bienestar', 'Completaste: Trote ligero', NOW() - INTERVAL '6 days'),
    (maria_id, 10, 'actividad_bienestar', 'Completaste: Música relajante', NOW() - INTERVAL '5 days'),
    (maria_id, 10, 'actividad_bienestar', 'Completaste: Hidratación consciente', NOW() - INTERVAL '3 days'),
    (maria_id, 10, 'actividad_bienestar', 'Completaste: Conexión social', NOW() - INTERVAL '2 days'),
    (maria_id, 10, 'actividad_bienestar', 'Completaste: Organiza tu espacio', NOW() - INTERVAL '1 day');
  
  -- Luis: 2 semanas completas + canje premio (570 pts - 150 = 420 pts finales)
  INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion, creado_en) VALUES
    -- Semana 1
    (luis_id, 10, 'actividad_bienestar', 'Completaste: HIIT intenso', NOW() - INTERVAL '14 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Meditación profunda', NOW() - INTERVAL '13 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Proyecto creativo', NOW() - INTERVAL '12 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Entrenamiento fuerza', NOW() - INTERVAL '11 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Actividad social', NOW() - INTERVAL '10 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Aventura outdoor', NOW() - INTERVAL '9 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Reflexión semanal', NOW() - INTERVAL '8 days'),
    (luis_id, 25, 'semana_completa', '¡Semana completa! 7/7 actividades + 25 pts BONUS', NOW() - INTERVAL '8 days'),
    -- Semana 2
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Cardio moderado', NOW() - INTERVAL '7 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Yoga flow', NOW() - INTERVAL '6 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Nutrición consciente', NOW() - INTERVAL '5 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Ciclismo', NOW() - INTERVAL '4 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Conversación profunda', NOW() - INTERVAL '3 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Naturaleza', NOW() - INTERVAL '2 days'),
    (luis_id, 10, 'actividad_bienestar', 'Completaste: Planificación', NOW() - INTERVAL '1 day'),
    (luis_id, 25, 'semana_completa', '¡Semana completa! 7/7 actividades + 25 pts BONUS', NOW() - INTERVAL '1 day'),
    -- Canje
    (luis_id, -150, 'canje_premio', 'Canjeaste: Cine 2x1', NOW() - INTERVAL '12 hours');
  
  -- Sofía: 3 actividades (30 pts) - nivel alto
  INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion, creado_en) VALUES
    (sofia_id, 10, 'actividad_bienestar', 'Completaste: Respiración 4-4-4', NOW() - INTERVAL '2 days'),
    (sofia_id, 10, 'actividad_bienestar', 'Completaste: Caminata tranquila', NOW() - INTERVAL '1 day'),
    (sofia_id, 10, 'actividad_bienestar', 'Completaste: Música calmante', NOW() - INTERVAL '6 hours');
END $$;

-- =====================================================================
-- 17. CANJES DE PREMIOS
-- =====================================================================

DO $$
DECLARE
  luis_id INT;
  premio_id INT;
BEGIN
  SELECT id INTO luis_id FROM usuarios WHERE email='luis.rojas@estudiantes.edu';
  SELECT id INTO premio_id FROM premios WHERE nombre='Cine 2x1';
  
  IF luis_id IS NOT NULL AND premio_id IS NOT NULL THEN
    INSERT INTO canjes_premios (usuario_id, premio_id, puntos_gastados, codigo_retiro, estado, canjeado_en)
    VALUES (
      luis_id, 
      premio_id, 
      150, 
      'CNJ-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8)), 
      'pendiente', 
      NOW() - INTERVAL '12 hours'
    )
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- =====================================================================
-- 18. DISPONIBILIDAD DE ORIENTADORES
-- =====================================================================

DO $$
DECLARE 
  orientador RECORD;
  dia INT;
BEGIN
  FOR orientador IN 
    SELECT u.id 
    FROM usuarios u
    JOIN user_roles ur ON ur.usuario_id = u.id
    JOIN roles r ON r.id = ur.rol_id
    WHERE r.nombre = 'orientador'
  LOOP
    -- Lunes a Viernes: 8:00-12:00 y 14:00-17:00
    FOR dia IN 1..5 LOOP
      INSERT INTO disponibilidad_orientador (orientador_id, dia_semana, hora_inicio, hora_fin, activo)
      VALUES (orientador.id, dia, '08:00', '12:00', true)
      ON CONFLICT (orientador_id, dia_semana, hora_inicio) DO NOTHING;
      
      INSERT INTO disponibilidad_orientador (orientador_id, dia_semana, hora_inicio, hora_fin, activo)
      VALUES (orientador.id, dia, '14:00', '17:00', true)
      ON CONFLICT (orientador_id, dia_semana, hora_inicio) DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

-- =====================================================================
-- 19. PLANES DE BIENESTAR (generados por AI - se crean al acceder)
-- =====================================================================

DO $$
DECLARE
  estudiante RECORD;
BEGIN
  FOR estudiante IN 
    SELECT u.id 
    FROM usuarios u
    JOIN user_roles ur ON ur.usuario_id = u.id
    JOIN roles r ON r.id = ur.rol_id
    WHERE r.nombre = 'estudiante'
  LOOP
    PERFORM obtener_plan_semanal(estudiante.id);
  END LOOP;
END $$;

-- =====================================================================
-- 20. TOKENS DE ENCUESTA (válidos 72h)
-- =====================================================================

DO $$
DECLARE enc_id INT;
BEGIN
  SELECT id INTO enc_id FROM encuestas 
  WHERE titulo='Encuesta semanal de bienestar emocional' 
  LIMIT 1;
  
  IF enc_id IS NOT NULL THEN
    INSERT INTO tokens_encuesta (usuario_id, encuesta_id, token, vence_en, usado)
    SELECT 
      u.id, 
      enc_id, 
      encode(gen_random_bytes(20),'hex'), 
      NOW() + INTERVAL '72 hour', 
      false
    FROM usuarios u
    JOIN user_roles ur ON ur.usuario_id = u.id
    JOIN roles r ON r.id = ur.rol_id
    WHERE r.nombre = 'estudiante'
    ON CONFLICT (usuario_id, encuesta_id)
    DO UPDATE SET 
      token = EXCLUDED.token, 
      vence_en = EXCLUDED.vence_en, 
      usado = false, 
      creado_en = NOW();
  END IF;
END $$;