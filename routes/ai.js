const express = require('express');
const axios = require('axios');
const pool = require('../db/pool');
const router = express.Router();

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';

router.post('/generar-plan/:usuario_id', async (req, res) => {
  try {
    const usuarioId = parseInt(req.params.usuario_id);
    
    console.log('[OLLAMA] Iniciando generación de plan PERSONALIZADO para usuario:', usuarioId);
    
    const estudiante = await pool.query(`
      SELECT 
        u.id, u.nombre, u.email,
        pe.curso_id, c.nombre as curso
      FROM usuarios u
      LEFT JOIN perfil_estudiante pe ON pe.usuario_id = u.id
      LEFT JOIN cursos c ON c.id = pe.curso_id
      WHERE u.id = $1
    `, [usuarioId]);
    
    if (!estudiante.rowCount) {
      return res.status(404).json({ error: 'ESTUDIANTE_NO_ENCONTRADO' });
    }
    
    const est = estudiante.rows[0];
    
    const ultimaEncuesta = await pool.query(`
      SELECT r.puntaje, r.nivel, r.enviado_en,
             e.titulo as encuesta_titulo
      FROM respuestas r
      JOIN encuestas e ON e.id = r.encuesta_id
      WHERE r.usuario_id = $1
      ORDER BY r.enviado_en DESC
      LIMIT 1
    `, [usuarioId]);
    
    const alertas = await pool.query(`
      SELECT nivel, estado, creada_en
      FROM alertas
      WHERE usuario_id = $1
      ORDER BY creada_en DESC
      LIMIT 5
    `, [usuarioId]);
    
    const respuestasDetalle = await pool.query(`
      SELECT p.texto as pregunta, rd.valor, rd.puntos, p.max_puntos
      FROM respuestas_detalle rd
      JOIN preguntas p ON p.id = rd.pregunta_id
      JOIN respuestas r ON r.id = rd.respuesta_id
      WHERE r.usuario_id = $1
      ORDER BY r.enviado_en DESC, rd.id
      LIMIT 10
    `, [usuarioId]);
    
    let nivelRiesgo = 'bajo';
    let puntaje = 100;
    
    if (ultimaEncuesta.rowCount > 0) {
      const enc = ultimaEncuesta.rows[0];
      nivelRiesgo = enc.nivel;
      puntaje = enc.puntaje;
    }
    
    let contexto = `Eres un orientador escolar experto en bienestar estudiantil con 15 años de experiencia.

TU MISIÓN: Crear un plan de bienestar ÚNICO y PERSONALIZADO para ${est.nombre}.

═══════════════════════════════════════════════════════════════════
DATOS REALES DE ${est.nombre.toUpperCase()}
═══════════════════════════════════════════════════════════════════

PERFIL BÁSICO:
- Nombre: ${est.nombre}
- Curso: ${est.curso || 'No especificado'}
- Puntaje actual: ${puntaje}/100
- Nivel de riesgo: ${nivelRiesgo.toUpperCase()}
`;

    if (ultimaEncuesta.rowCount > 0) {
      const enc = ultimaEncuesta.rows[0];
      contexto += `
ÚLTIMA ENCUESTA:
- Puntaje: ${enc.puntaje}/100 (${enc.nivel.toUpperCase()})
- Fecha: ${new Date(enc.enviado_en).toLocaleDateString('es-ES')}
`;
    }
    
    if (alertas.rowCount > 0) {
      contexto += `\nALERTAS RECIENTES (últimas 5):\n`;
      const alertasAlto = alertas.rows.filter(a => a.nivel === 'alto').length;
      const alertasMedio = alertas.rows.filter(a => a.nivel === 'medio').length;
      const alertasBajo = alertas.rows.filter(a => a.nivel === 'bajo').length;
      
      contexto += `- ALTO: ${alertasAlto} | MEDIO: ${alertasMedio} | BAJO: ${alertasBajo}\n`;
      alertas.rows.slice(0, 3).forEach((a, i) => {
        contexto += `  ${i + 1}. ${a.nivel.toUpperCase()} - ${a.estado} (${new Date(a.creada_en).toLocaleDateString('es-ES')})\n`;
      });
    }
    
    if (respuestasDetalle.rowCount > 0) {
      contexto += `\nRESPUESTAS ESPECÍFICAS DE LA ENCUESTA:\n`;
      const preguntasBajas = [];
      respuestasDetalle.rows.forEach((r, i) => {
        const porcentaje = Math.round((r.puntos / r.max_puntos) * 100);
        contexto += `${i + 1}. "${r.pregunta}"\n   → Respuesta: "${r.valor}" (${porcentaje}% bienestar)\n`;
        if (porcentaje < 50) {
          preguntasBajas.push(r.pregunta);
        }
      });
      
      if (preguntasBajas.length > 0) {
        contexto += `\n⚠️ ÁREAS DE MAYOR NECESIDAD (< 50%):\n`;
        preguntasBajas.forEach(p => contexto += `   - ${p}\n`);
      }
    }
    
    contexto += `

═══════════════════════════════════════════════════════════════════
FUNDAMENTO CIENTÍFICO (USA CREATIVAMENTE, NO COPIES LITERAL)
═══════════════════════════════════════════════════════════════════

📚 Spark (John Ratey):
- Ejercicio suave (50-65% FC): ↓ cortisol 23%, activa BDNF
- Ejercicio moderado (60-75% FC): ↑ BDNF 3x, mejora memoria 20%
- HIIT (70-90% FC): maximiza neurogénesis, optimiza función ejecutiva
- 10-15 min caminata: efecto inmediato en ánimo

📚 Willpower Instinct (McGonigal):
- Respiración coherencia cardíaca: ↑ variabilidad FC 24%
- Pausas cada 90 min: restauran fuerza de voluntad
- Conexión social: ↓ cortisol 23%, activa oxitocina
- Escribir 8 min sobre emociones: ↓ estrés 28% en 4 días
- Meditación 15 min: ↑ materia gris cortex prefrontal 8%

📚 Blood Sugar Solution (Hyman):
- Desayuno proteico (25-30g): estabiliza glucosa 4-6h
- Comida balanceada cada 3-4h: previene crashes
- Omega-3: ↓ inflamación cerebral 32%
- Hidratación 2L: ↑ función cognitiva 14%
- Dieta antiinflamatoria: ↓ inflamación 40%

═══════════════════════════════════════════════════════════════════
PASO 1: ANALIZA EL PERFIL DE ${est.nombre.toUpperCase()}
═══════════════════════════════════════════════════════════════════

Antes de generar actividades, PREGÚNTATE:

1. ¿Qué áreas específicas necesita trabajar según sus respuestas?
   - ¿Emocionales? ¿Físicas? ¿Sociales? ¿Académicas?

2. ¿Qué tipo de intervención es apropiada?
   - ${nivelRiesgo === 'alto' ? 'INTERVENCIÓN: Actividades SIMPLES de calma y regulación' :
      nivelRiesgo === 'medio' ? 'PREVENCIÓN: Balance entre activación y recuperación' :
      'OPTIMIZACIÓN: Desafíos progresivos y nuevas habilidades'}

3. ¿Qué capacidad tiene actualmente?
   - Duración: ${nivelRiesgo === 'alto' ? '5-15 min' : nivelRiesgo === 'medio' ? '15-45 min' : '30-120 min'}
   - Complejidad: ${nivelRiesgo === 'alto' ? 'MUY BAJA (supervivencia)' : nivelRiesgo === 'medio' ? 'MODERADA (crecimiento)' : 'ALTA (excelencia)'}

4. ¿Hay patrones en sus alertas o respuestas que indiquen problemas específicos?
   ${alertas.rowCount > 3 ? '→ SÍ, tiene historial de alertas' : '→ Pocas alertas, buen pronóstico'}

═══════════════════════════════════════════════════════════════════
PASO 2: GENERA 7 ACTIVIDADES ÚNICAS Y PERSONALIZADAS
═══════════════════════════════════════════════════════════════════

CATEGORÍAS DISPONIBLES (COMBÍNALAS CREATIVAMENTE):

🧘 REGULACIÓN EMOCIONAL (prioridad ${nivelRiesgo}):
${nivelRiesgo === 'alto' ? `
   - Respiración 4-4-4: inhala 4seg, sostén 4seg, exhala 4seg
   - Box breathing: 4-4-4-4 (inhala-sostén-exhala-pausa)
   - Escritura emocional: 8 min sobre sentimientos del día
   - Música relajante: escuchar 10 min conscientemente
   - Técnica de grounding: 5-4-3-2-1 (sentidos)
` : nivelRiesgo === 'medio' ? `
   - Mindfulness 15-20 min: meditación guiada
   - Body scan: recorrido corporal 15 min
   - Journaling estructurado: gratitud + logros + planes
   - Visualización guiada: escena de calma 10 min
   - Práctica de compasión: hacia uno mismo y otros
` : `
   - Meditación avanzada 30+ min: silencio profundo
   - Práctica de ecuanimidad: aceptación radical
   - Retiro personal: 2h desconexión total
   - Práctica de propósito: reflexión sobre valores
   - Visualización de metas: futuro deseado detallado
`}

🏃 ACTIVIDAD FÍSICA (intensidad ${nivelRiesgo}):
${nivelRiesgo === 'alto' ? `
   - Caminata suave 10-15 min: sin esfuerzo, aire libre
   - Estiramiento suave 8 min: yoga restaurativo
   - Respiración + movimiento: tai chi básico 10 min
   - Baile libre 5 min: música favorita, sin presión
` : nivelRiesgo === 'medio' ? `
   - Cardio moderado 30 min: trotar, nadar (60-75% FC)
   - Yoga flow 20-30 min: vinyasa dinámico
   - Entrenamiento funcional 25 min: peso corporal
   - Deportes recreativos 30-45 min: fútbol, vóley
   - Ciclismo 30-40 min: ritmo moderado
` : `
   - HIIT 40 min: intervalos 30seg/30seg
   - Entrenamiento de fuerza 60 min: pesas progresivas
   - Carrera larga 60-90 min: resistencia aeróbica
   - CrossFit/circuitos 45 min: alta intensidad variada
   - Escalada/deportes desafiantes 60+ min
`}

👥 CONEXIÓN SOCIAL:
   - Conversación profunda 20 min: amigo/familiar de confianza
   - Actividad compartida: cocinar, caminar, jugar con alguien
   - Llamada videollamada: conectar con ser querido lejos
   - Ayudar a alguien: acto de servicio pequeño
   - Actividad grupal: club, equipo, grupo de interés

🍎 NUTRICIÓN:
   - Desayuno balanceado: huevos + aguacate + fruta
   - Comida antiinflamatoria: salmón + vegetales + quinoa
   - Preparar snack saludable: frutos secos + yogurt griego
   - Hidratación consciente: 2L agua + infusiones
${nivelRiesgo === 'bajo' ? '   - Ayuno intermitente: ventana 14-16h sin comida' : ''}

😴 SUEÑO:
   - Rutina pre-sueño: apagar pantallas 60 min antes
   - Horario consistente: misma hora dormir/despertar
   - Ambiente óptimo: oscuro, fresco (18-20°C), silencio
   - Técnicas de relajación nocturna: lectura, respiración

📅 ORGANIZACIÓN:
   - Planificación semanal: review + preview 20 min
   - Priorización diaria: 3 tareas más importantes
   - Decluttering: ordenar espacio físico/digital 15 min
   - Planes si-entonces: anticipar obstáculos

🎨 CREATIVIDAD:
   - Dibujo/pintura libre: 20 min sin juicio
   - Escritura creativa: poesía, cuento, letra de canción
   - Aprender habilidad nueva: instrumento, cocina, manualidad
   - Proyecto personal: construir/crear algo con las manos

🌳 NATURALEZA:
   - Caminata consciente en parque: observar detalles
   - Jardinería: plantar, cuidar plantas 20 min
   - Ejercicio al aire libre: yoga, estiramientos en naturaleza
   - Contemplación: amanecer, atardecer, cielo nocturno

REGLAS DE PERSONALIZACIÓN CRÍTICAS:

1. VARÍA: NO repitas el mismo tipo más de 2 veces
2. ADAPTA: Usa las respuestas específicas del estudiante
3. PROGRESIÓN: Lunes más suave, viernes más desafiante
4. BALANCE: Alterna entre categorías (emocional→física→social→etc)
5. REALISMO: Actividades alcanzables para un adolescente de 15-17 años

DURACIÓN Y PUNTOS:
- ALTO: 5-15 min = 1 pt | No exceder 15 min
- MEDIO: 15-30 min = 2 pts | 30-45 min = 2 pts
- BAJO: 30-60 min = 2 pts | 60-120 min = 2 pts

PROPORCIÓN POR NIVEL:
- ALTO: Mínimo 5 de regulación emocional + máximo 1 física MUY suave
- MEDIO: 3 emocional/recuperación + 2 física moderada + 2 social/organización
- BAJO: 2-3 física intensa + 2 nuevas habilidades + 2-3 variadas

═══════════════════════════════════════════════════════════════════
FORMATO DE RESPUESTA (JSON PURO, SIN \`\`\`json)
═══════════════════════════════════════════════════════════════════

{
  "actividades": [
    {
      "dia": "Lunes",
      "titulo": "Título motivador (máx 40 chars)",
      "descripcion": "Beneficio con TE (máx 100 chars)",
      "duracion_minutos": 10,
      "puntos": 1,
      "icono": "🧘"
    },
    ... (6 actividades más para Martes-Domingo)
  ]
}

ICONOS: 🧘🌬️☮️😴🌙🛏️📝✍️📔⚽🏃🚴🤸👥💬🤝🙏✨💚📅📋🗓️🎨🎭🎵🌳🌿🌻🍎🥗💊

CRÍTICO - USA "TE" SIEMPRE:
✅ "Te reducirá cortisol 23%"
❌ "Me ayudará a reducir cortisol"

CRÍTICO - PERSONALIZA SEGÚN DATOS:
- Si tiene puntaje bajo en pregunta sobre sueño → Incluir rutina nocturna
- Si tiene muchas alertas ALTO → Priorizar calma y regulación
- Si respuestas muestran aislamiento → Incluir conexión social
- Si puntaje bajo en ejercicio → Incluir actividad física apropiada

IMPORTANTE:
- Responde SOLO JSON (sin markdown, sin explicaciones)
- NO copies actividades genéricas
- ANALIZA los datos reales de ${est.nombre}
- CREA actividades ÚNICAS para su situación
- Mantén fundamento científico pero sé CREATIVO

GENERA AHORA el plan personalizado para ${est.nombre} (Nivel: ${nivelRiesgo.toUpperCase()}):
`;

    console.log('[OLLAMA] Enviando prompt PERSONALIZADO a Ollama...');
    console.log('[OLLAMA] Nivel de riesgo:', nivelRiesgo.toUpperCase());
    console.log('[OLLAMA] Puntaje:', puntaje);
    
    const ollamaResponse = await axios.post(`${OLLAMA_URL}/api/generate`, {
      model: 'llama3.2',
      prompt: contexto,
      stream: false,
      options: {
        temperature: 0.8,  
        top_p: 0.95,       
        num_predict: 2500
      }
    }, {
      timeout: 120000
    });
    
    let respuestaTexto = ollamaResponse.data.response;
    console.log('[OLLAMA] Respuesta recibida');
    
    respuestaTexto = respuestaTexto
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .replace(/^[^{]*/, '')
      .replace(/[^}]*$/, '')
      .trim();
    
    let plan;
    try {
      plan = JSON.parse(respuestaTexto);
      console.log('[OLLAMA] ✅ JSON parseado exitosamente');
    } catch (parseError) {
      console.error('[OLLAMA] ⚠️ Error parseando JSON, usando plan fallback PERSONALIZADO');
      
      if (nivelRiesgo === 'alto') {
        const fallbacksAlto = [
          {
            actividades: [
              { dia: 'Lunes', titulo: 'Respiración de calma 4-4-4', descripcion: 'Te equilibrará sistema nervioso reduciendo ansiedad inmediata', duracion_minutos: 5, puntos: 1, icono: '🧘' },
              { dia: 'Martes', titulo: 'Escribe sobre hoy', descripcion: 'Te ayudará a procesar emociones difíciles de forma segura', duracion_minutos: 8, puntos: 1, icono: '📝' },
              { dia: 'Miércoles', titulo: 'Camina en silencio', descripcion: 'Te activará endorfinas naturales sin sobrecargar tu energía', duracion_minutos: 12, puntos: 1, icono: '🌳' },
              { dia: 'Jueves', titulo: 'Música que te calma', descripcion: 'Te reducirá cortisol activando sistema de recompensa cerebral', duracion_minutos: 10, puntos: 1, icono: '🎵' },
              { dia: 'Viernes', titulo: 'Habla con alguien cercano', descripcion: 'Te liberará oxitocina disminuyendo sensación de soledad', duracion_minutos: 15, puntos: 2, icono: '👥' },
              { dia: 'Sábado', titulo: 'Rutina de sueño tranquila', descripcion: 'Te restaurará energía vital para afrontar nueva semana', duracion_minutos: 15, puntos: 2, icono: '😴' },
              { dia: 'Domingo', titulo: 'Técnica de grounding 5-4-3-2-1', descripcion: 'Te anclará al presente cuando sientas abrumamiento', duracion_minutos: 8, puntos: 1, icono: '🌬️' }
            ]
          },
          {
            actividades: [
              { dia: 'Lunes', titulo: 'Box breathing tranquilo', descripcion: 'Te estabilizará frecuencia cardíaca activando calma profunda', duracion_minutos: 6, puntos: 1, icono: '🧘' },
              { dia: 'Martes', titulo: 'Dibuja lo que sientes', descripcion: 'Te permitirá expresar emociones sin necesidad de palabras', duracion_minutos: 10, puntos: 1, icono: '🎨' },
              { dia: 'Miércoles', titulo: 'Estiramiento muy suave', descripcion: 'Te liberará tensión muscular acumulada por estrés', duracion_minutos: 8, puntos: 1, icono: '🤸' },
              { dia: 'Jueves', titulo: 'Desayuno nutritivo completo', descripcion: 'Te estabilizará glucosa mejorando tu ánimo y energía', duracion_minutos: 15, puntos: 2, icono: '🍎' },
              { dia: 'Viernes', titulo: 'Lee algo que te guste', descripcion: 'Te distraerá de pensamientos difíciles de forma sana', duracion_minutos: 15, puntos: 2, icono: '📔' },
              { dia: 'Sábado', titulo: 'Conexión con naturaleza', descripcion: 'Te reducirá cortisol 16% con solo estar en verde', duracion_minutos: 12, puntos: 1, icono: '🌿' },
              { dia: 'Domingo', titulo: 'Practica gratitud simple', descripcion: 'Te reorientará hacia lo positivo mejorando perspectiva', duracion_minutos: 5, puntos: 1, icono: '🙏' }
            ]
          }
        ];
        plan = fallbacksAlto[Math.floor(Math.random() * fallbacksAlto.length)];
        
      } else if (nivelRiesgo === 'medio') {
        const fallbacksMedio = [
          {
            actividades: [
              { dia: 'Lunes', titulo: 'Trote ligero 30 minutos', descripcion: 'Te aumentará BDNF mejorando memoria y concentración', duracion_minutos: 30, puntos: 2, icono: '🏃' },
              { dia: 'Martes', titulo: 'Meditación mindfulness guiada', descripcion: 'Te fortalecerá cortex prefrontal aumentando autocontrol', duracion_minutos: 18, puntos: 2, icono: '🧘' },
              { dia: 'Miércoles', titulo: 'Prepara comida antiinflamatoria', descripcion: 'Te nutrirá con omega-3 y vegetales reduciendo inflamación', duracion_minutos: 35, puntos: 2, icono: '🥗' },
              { dia: 'Jueves', titulo: 'Yoga flow dinámico', descripcion: 'Te combinará fuerza y flexibilidad mejorando bienestar', duracion_minutos: 25, puntos: 2, icono: '🤸' },
              { dia: 'Viernes', titulo: 'Actividad social divertida', descripcion: 'Te conectará con otros activando circuitos de recompensa', duracion_minutos: 45, puntos: 2, icono: '⚽' },
              { dia: 'Sábado', titulo: 'Planifica tu semana ideal', descripcion: 'Te dará claridad y dirección reduciendo estrés anticipatorio', duracion_minutos: 20, puntos: 2, icono: '📅' },
              { dia: 'Domingo', titulo: 'Rutina de sueño óptima', descripcion: 'Te restaurará completamente con 7-9 horas de calidad', duracion_minutos: 30, puntos: 2, icono: '🌙' }
            ]
          },
          {
            actividades: [
              { dia: 'Lunes', titulo: 'Natación moderada', descripcion: 'Te brindará ejercicio completo sin impacto en articulaciones', duracion_minutos: 30, puntos: 2, icono: '🏃' },
              { dia: 'Martes', titulo: 'Journaling estructurado', descripcion: 'Te ayudará a identificar patrones y tomar decisiones', duracion_minutos: 20, puntos: 2, icono: '📝' },
              { dia: 'Miércoles', titulo: 'Ciclismo por la ciudad', descripcion: 'Te liberará endorfinas explorando nuevas rutas', duracion_minutos: 40, puntos: 2, icono: '🚴' },
              { dia: 'Jueves', titulo: 'Aprende receta nueva saludable', descripcion: 'Te expandirá habilidades culinarias nutritivas', duracion_minutos: 30, puntos: 2, icono: '🍎' },
              { dia: 'Viernes', titulo: 'Conversa profundamente', descripcion: 'Te fortalecerá vínculos importantes liberando oxitocina', duracion_minutos: 30, puntos: 2, icono: '💬' },
              { dia: 'Sábado', titulo: 'Caminata larga en naturaleza', descripcion: 'Te reducirá rumia mental con entorno natural', duracion_minutos: 45, puntos: 2, icono: '🌳' },
              { dia: 'Domingo', titulo: 'Visualización de objetivos', descripcion: 'Te aumentará motivación viendo tu futuro deseado', duracion_minutos: 15, puntos: 2, icono: '✨' }
            ]
          }
        ];
        plan = fallbacksMedio[Math.floor(Math.random() * fallbacksMedio.length)];
        
      } else {
        const fallbacksBajo = [
          {
            actividades: [
              { dia: 'Lunes', titulo: 'HIIT intenso 45 minutos', descripcion: 'Te maximizará neurogénesis y función ejecutiva cerebral', duracion_minutos: 45, puntos: 2, icono: '🏃' },
              { dia: 'Martes', titulo: 'Meditación silenciosa profunda', descripcion: 'Te fortalecerá red neuronal de objetivos largo plazo', duracion_minutos: 35, puntos: 2, icono: '🧘' },
              { dia: 'Miércoles', titulo: 'Aprende instrumento musical', descripcion: 'Te desarrollará nuevas áreas cerebrales con neuroplasticidad', duracion_minutos: 60, puntos: 2, icono: '🎵' },
              { dia: 'Jueves', titulo: 'Entrenamiento de fuerza completo', descripcion: 'Te construirá músculo y resiliencia física-mental', duracion_minutos: 60, puntos: 2, icono: '🤸' },
              { dia: 'Viernes', titulo: 'Proyecto de impacto social', descripcion: 'Te conectará con propósito activando recompensa profunda', duracion_minutos: 90, puntos: 2, icono: '✨' },
              { dia: 'Sábado', titulo: 'Aventura al aire libre', descripcion: 'Te desafiará físicamente en entorno natural energizante', duracion_minutos: 120, puntos: 2, icono: '🌻' },
              { dia: 'Domingo', titulo: 'Reflexión y planeación profunda', descripcion: 'Te alineará con valores aumentando probabilidad de éxito', duracion_minutos: 40, puntos: 2, icono: '📔' }
            ]
          },
          {
            actividades: [
              { dia: 'Lunes', titulo: 'Carrera larga resistencia', descripcion: 'Te desarrollará capacidad aeróbica y mental endurance', duracion_minutos: 70, puntos: 2, icono: '🏃' },
              { dia: 'Martes', titulo: 'Estudio de nuevo idioma', descripcion: 'Te expandirá conexiones neuronales con desafío cognitivo', duracion_minutos: 60, puntos: 2, icono: '🎨' },
              { dia: 'Miércoles', titulo: 'CrossFit o circuito funcional', descripcion: 'Te retará con ejercicios variados de alta intensidad', duracion_minutos: 50, puntos: 2, icono: '🤸' },
              { dia: 'Jueves', titulo: 'Ayuno intermitente estratégico', descripcion: 'Te mejorará sensibilidad insulina optimizando metabolismo', duracion_minutos: 60, puntos: 2, icono: '🍎' },
              { dia: 'Viernes', titulo: 'Lidera actividad grupal', descripcion: 'Te desarrollará habilidades sociales y liderazgo', duracion_minutos: 60, puntos: 2, icono: '👥' },
              { dia: 'Sábado', titulo: 'Escalada o deporte extremo', descripcion: 'Te empujará fuera zona confort construyendo resiliencia', duracion_minutos: 90, puntos: 2, icono: '🌳' },
              { dia: 'Domingo', titulo: 'Práctica de flow creativo', descripcion: 'Te sumergirá en estado óptimo perdiendo noción del tiempo', duracion_minutos: 120, puntos: 2, icono: '🎭' }
            ]
          }
        ];
        plan = fallbacksBajo[Math.floor(Math.random() * fallbacksBajo.length)];
      }
    }
    
    if (!plan.actividades || !Array.isArray(plan.actividades)) {
      throw new Error('Estructura de plan inválida');
    }
    
    const diasSemana = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const diasExistentes = new Set(plan.actividades.map(a => a.dia));
    
    diasSemana.forEach(dia => {
      if (!diasExistentes.has(dia)) {
        plan.actividades.push({
          dia: dia,
          titulo: 'Momento de autocuidado',
          descripcion: 'Te ayudará a cuidar de ti mismo con actividad libre',
          duracion_minutos: 10,
          puntos: 1,
          icono: '✨'
        });
      }
    });
    
    plan.actividades.sort((a, b) => {
      return diasSemana.indexOf(a.dia) - diasSemana.indexOf(b.dia);
    });
    
    const lunes = new Date();
    lunes.setDate(lunes.getDate() - lunes.getDay() + 1);
    lunes.setHours(0, 0, 0, 0);
    
    await pool.query(
      `DELETE FROM actividades_bienestar 
       WHERE usuario_id = $1 AND semana_inicio = $2`,
      [usuarioId, lunes]
    );
    
    for (const act of plan.actividades) {
      await pool.query(`
        INSERT INTO actividades_bienestar 
        (usuario_id, semana_inicio, dia, titulo, descripcion, duracion_minutos, puntos, icono)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        usuarioId,
        lunes,
        act.dia,
        (act.titulo || 'Actividad de bienestar').substring(0, 100),
        (act.descripcion || 'Te ayudará a mejorar tu bienestar').substring(0, 255),
        Math.min(Math.max(act.duracion_minutos || 10, 5), 120),
        Math.min(Math.max(act.puntos || 1, 1), 2),
        act.icono || '✨'
      ]);
    }
    
    console.log('[OLLAMA] ✅ Plan PERSONALIZADO generado para:', est.nombre, '| Nivel:', nivelRiesgo.toUpperCase(), '| Puntaje:', puntaje);
    
    res.json({ 
      ok: true, 
      message: `Plan personalizado generado (Nivel: ${nivelRiesgo})`,
      actividades: plan.actividades,
      nivel_riesgo: nivelRiesgo,
      puntaje: puntaje
    });
    
  } catch (e) {
    console.error('[GENERAR_PLAN_IA] ❌ Error:', e.message);
    
    if (e.code === 'ECONNREFUSED') {
      return res.status(503).json({ 
        error: 'OLLAMA_NO_DISPONIBLE',
        message: 'Ollama no está disponible'
      });
    }
    
    res.status(500).json({ 
      error: 'ERROR_SERVIDOR', 
      details: e.message
    });
  }
});

router.get('/plan-bienestar/:usuario_id', async (req, res) => {
  try {
    const usuarioId = parseInt(req.params.usuario_id);
    
    const lunes = new Date();
    lunes.setDate(lunes.getDate() - lunes.getDay() + 1);
    lunes.setHours(0, 0, 0, 0);
    
    const planExistente = await pool.query(`
      SELECT * FROM actividades_bienestar
      WHERE usuario_id = $1 AND semana_inicio = $2
      ORDER BY 
        CASE dia
          WHEN 'Lunes' THEN 1
          WHEN 'Martes' THEN 2
          WHEN 'Miércoles' THEN 3
          WHEN 'Jueves' THEN 4
          WHEN 'Viernes' THEN 5
          WHEN 'Sábado' THEN 6
          WHEN 'Domingo' THEN 7
        END
    `, [usuarioId, lunes]);
    
    if (planExistente.rowCount > 0) {
      const ultimaEncuesta = await pool.query(`
        SELECT r.nivel, r.puntaje 
        FROM respuestas r
        WHERE r.usuario_id = $1
        ORDER BY r.enviado_en DESC
        LIMIT 1
      `, [usuarioId]);
      
      return res.json({ 
        actividades: planExistente.rows,
        nivel_riesgo: ultimaEncuesta.rowCount > 0 ? ultimaEncuesta.rows[0].nivel : null,
        puntaje: ultimaEncuesta.rowCount > 0 ? ultimaEncuesta.rows[0].puntaje : null,
        fecha_generacion: planExistente.rows[0]?.creado_en || null
      });
    }
    
    console.log('[AUTO_PLAN] No hay plan, generando PERSONALIZADO para usuario:', usuarioId);
    
    try {
      await axios.post(
        `http://localhost:${process.env.PORT || 3000}/api/ai/generar-plan/${usuarioId}`,
        {},
        { timeout: 125000 }
      );
      
      const planNuevo = await pool.query(`
        SELECT * FROM actividades_bienestar
        WHERE usuario_id = $1 AND semana_inicio = $2
        ORDER BY 
          CASE dia
            WHEN 'Lunes' THEN 1
            WHEN 'Martes' THEN 2
            WHEN 'Miércoles' THEN 3
            WHEN 'Jueves' THEN 4
            WHEN 'Viernes' THEN 5
            WHEN 'Sábado' THEN 6
            WHEN 'Domingo' THEN 7
          END
      `, [usuarioId, lunes]);
      
      const ultimaEncuesta = await pool.query(`
        SELECT r.nivel, r.puntaje 
        FROM respuestas r
        WHERE r.usuario_id = $1
        ORDER BY r.enviado_en DESC
        LIMIT 1
      `, [usuarioId]);
      
      return res.json({ 
        actividades: planNuevo.rows,
        nivel_riesgo: ultimaEncuesta.rowCount > 0 ? ultimaEncuesta.rows[0].nivel : null,
        puntaje: ultimaEncuesta.rowCount > 0 ? ultimaEncuesta.rows[0].puntaje : null,
        fecha_generacion: planNuevo.rows[0]?.creado_en || null
      });
      
    } catch (genError) {
      console.error('[AUTO_PLAN] Error generando:', genError.message);
      const { rows } = await pool.query('SELECT * FROM obtener_plan_semanal($1)', [usuarioId]);
      return res.json({ actividades: rows, plan_default: true });
    }
    
  } catch (e) {
    console.error('[PLAN_BIENESTAR]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.put('/actividades/:id/completar', async (req, res) => {
  try {
    const actividadId = parseInt(req.params.id);
    const { usuario_id } = req.body;
    
    const actividad = await pool.query(
      `UPDATE actividades_bienestar 
       SET completada = true, completada_en = NOW()
       WHERE id = $1 AND completada = false
       RETURNING puntos, titulo`,
      [actividadId]
    );
    
    if (!actividad.rowCount) {
      return res.status(404).json({ error: 'ACTIVIDAD_NO_ENCONTRADA_O_YA_COMPLETADA' });
    }
    
    const { puntos, titulo } = actividad.rows[0];
    
    await pool.query(
      `INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion)
       VALUES ($1, $2, 'actividad_bienestar', $3)`,
      [usuario_id, puntos, `Completaste: ${titulo}`]
    );
    
    const todasCompletadas = await pool.query(
      `SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE completada = true) as completadas
       FROM actividades_bienestar
       WHERE usuario_id = $1 AND semana_inicio = (
         SELECT DISTINCT semana_inicio FROM actividades_bienestar 
         WHERE id = $2
       )`,
      [usuario_id, actividadId]
    );
    
    const { total, completadas } = todasCompletadas.rows[0];
    const totalNum = parseInt(total);
    const completadasNum = parseInt(completadas);
    
    if (totalNum === completadasNum && totalNum === 7) {
      const sumaIndividual = await pool.query(
        `SELECT SUM(puntos) as suma FROM actividades_bienestar
         WHERE usuario_id = $1 AND semana_inicio = (
           SELECT DISTINCT semana_inicio FROM actividades_bienestar 
           WHERE id = $2
         )`,
        [usuario_id, actividadId]
      );
      
      const sumaPuntos = parseInt(sumaIndividual.rows[0].suma || 10);
      const bonusPuntos = sumaPuntos >= 12 ? 30 : 25;
      
      await pool.query(
        `INSERT INTO historial_puntos (usuario_id, puntos, concepto, descripcion)
         VALUES ($1, $2, 'semana_completa', $3)`,
        [usuario_id, bonusPuntos, `¡Semana completa! 7/7 actividades + ${bonusPuntos} pts BONUS`]
      );
      
      res.json({ 
        ok: true, 
        message: `¡Felicitaciones! Completaste todas las actividades (7/7)`,
        puntos_ganados: puntos,
        bonus_semana_completa: bonusPuntos,
        puntos_totales: puntos + bonusPuntos
      });
    } else {
      res.json({ 
        ok: true, 
        message: 'Actividad completada',
        puntos_ganados: puntos 
      });
    }
    
  } catch (e) {
    console.error('[COMPLETAR_ACTIVIDAD]', e);
    res.status(500).json({ error: 'ERROR_SERVIDOR' });
  }
});

router.post('/regenerar-plan/:usuario_id', async (req, res) => {
  try {
    const usuarioId = parseInt(req.params.usuario_id);
    
    console.log('[REGENERAR_PLAN] Regenerando PERSONALIZADO para usuario:', usuarioId);
    
    const lunes = new Date();
    lunes.setDate(lunes.getDate() - lunes.getDay() + 1);
    lunes.setHours(0, 0, 0, 0);
    
    await pool.query(
      `DELETE FROM actividades_bienestar 
       WHERE usuario_id = $1 AND semana_inicio = $2`,
      [usuarioId, lunes]
    );
    
    const response = await axios.post(
      `http://localhost:${process.env.PORT || 3000}/api/ai/generar-plan/${usuarioId}`,
      {},
      { timeout: 125000 }
    );
    
    console.log('[REGENERAR_PLAN] ✅ Regenerado exitosamente');
    
    res.json({ 
      ok: true, 
      message: 'Plan regenerado exitosamente',
      ...response.data
    });
    
  } catch (e) {
    console.error('[REGENERAR_PLAN] ❌ Error:', e.message);
    res.status(500).json({ error: 'ERROR_SERVIDOR', details: e.message });
  }
});

module.exports = router;