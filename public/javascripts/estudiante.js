(function () {
  const u = window.__USER__ || {};
  const saludo = document.getElementById('saludo-header');
  if (u?.nombre) {
    const nombreCorto = u.nombre.split(' ')[0];
    saludo.firstChild.nodeValue = `¡Hola, ${nombreCorto}! 👋`;
    document.getElementById('nombre-perfil').textContent = nombreCorto;
    document.getElementById('nombre-perfil-modal').textContent = u.nombre;
    
    const inicial = nombreCorto.charAt(0).toUpperCase();
    document.getElementById('avatar-perfil').textContent = inicial;
    document.getElementById('avatar-perfil-modal').textContent = inicial;
  }

  const ahora = new Date();
  const opciones = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  document.getElementById('fecha-header').textContent = ahora.toLocaleDateString('es-ES', opciones);

  const btns = document.querySelectorAll('.nav-btn');
  const sections = {
    inicio: document.getElementById('sec-inicio'),
    encuesta: document.getElementById('sec-encuesta'),
    bienestar: document.getElementById('sec-bienestar'),
    citas: document.getElementById('sec-citas'),
    puntos: document.getElementById('sec-puntos')
  };

  window.setActive = function(section) {
    btns.forEach(b => {
      const active = b.dataset.section === section;
      b.classList.toggle('bg-white', active);
      b.classList.toggle('text-side', active);
      b.classList.toggle('font-semibold', active);
      b.classList.toggle('shadow-sm', active);
      b.classList.toggle('text-white', !active);
      b.classList.toggle('hover:bg-white/10', !active);
    });

    Object.keys(sections).forEach(key => {
      sections[key].classList.toggle('hidden', key !== section);
    });
    
    if (section === 'inicio') cargarDashboardInicio();
    if (section === 'bienestar') cargarPlanBienestar();
    if (section === 'citas') cargarCitas();
    if (section === 'puntos') cargarDatosPuntos();
  };

  setActive('inicio');
  btns.forEach(b => b.addEventListener('click', () => setActive(b.dataset.section)));

  document.getElementById('logout').addEventListener('click', () => {
    try { localStorage.removeItem('user'); } catch {}
    location.replace('/login.html');
  });

  window.toggleNotificaciones = function() {
    const modal = document.getElementById('modal-notificaciones');
    const modalPerfil = document.getElementById('modal-perfil');
    const badge = document.getElementById('notif-badge');
    
    modalPerfil.classList.add('hidden');
    
    if (modal.classList.contains('hidden')) {
      cargarNotificaciones();
      modal.classList.remove('hidden');
      // Ocultar badge al abrir notificaciones
      badge.classList.add('hidden');
    } else {
      modal.classList.add('hidden');
    }
  };

  window.togglePerfil = function() {
    const modal = document.getElementById('modal-perfil');
    const modalNotif = document.getElementById('modal-notificaciones');
    
    modalNotif.classList.add('hidden');
    
    if (modal.classList.contains('hidden')) {
      cargarPerfilModal();
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  };

  document.addEventListener('click', (e) => {
    const modalNotif = document.getElementById('modal-notificaciones');
    const modalPerfil = document.getElementById('modal-perfil');
    
    if (!e.target.closest('#modal-notificaciones') && !e.target.closest('button[onclick*="toggleNotificaciones"]')) {
      modalNotif.classList.add('hidden');
    }
    
    if (!e.target.closest('#modal-perfil') && !e.target.closest('button[onclick*="togglePerfil"]')) {
      modalPerfil.classList.add('hidden');
    }
  });

  async function cargarNotificaciones() {
    const lista = document.getElementById('lista-notificaciones');
    lista.innerHTML = '<p class="text-center text-muted py-4">Cargando...</p>';
    
    try {
      const resCitas = await fetch(`/api/citas/estudiante/${u.id}`);
      const citas = await resCitas.json();
      
      const resPlan = await fetch(`/api/ai/plan-bienestar/${u.id}`);
      const plan = await resPlan.json();
      
      const notificaciones = [];
      
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      
      const citasProximas = citas
        .filter(c => c.estado === 'confirmada' || c.estado === 'pendiente')
        .map(c => {
          const fechaStr = c.fecha.split('T')[0];
          const [year, month, day] = fechaStr.split('-').map(Number);
          return {
            ...c,
            fechaObj: new Date(year, month - 1, day)
          };
        })
        .filter(c => {
          const unaSemanaAdelante = new Date(hoy);
          unaSemanaAdelante.setDate(hoy.getDate() + 7);
          return c.fechaObj >= hoy && c.fechaObj <= unaSemanaAdelante;
        })
        .sort((a, b) => a.fechaObj - b.fechaObj);
      
      citasProximas.forEach(cita => {
        const diffTime = cita.fechaObj - hoy;
        const diasFaltantes = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        notificaciones.push({
          tipo: 'cita',
          titulo: diasFaltantes === 0 ? '¡Hoy tienes cita!' : diasFaltantes === 1 ? 'Cita mañana' : `Cita en ${diasFaltantes} días`,
          mensaje: `${cita.orientador_nombre} - ${cita.hora.substring(0,5)}`,
          icono: '📅',
          color: 'blue',
          fecha: cita.fechaObj
        });
      });
      
      const pendientes = plan.actividades.filter(a => !a.completada).length;
      if (pendientes > 0) {
        notificaciones.push({
          tipo: 'actividad',
          titulo: `${pendientes} actividad${pendientes !== 1 ? 'es' : ''} pendiente${pendientes !== 1 ? 's' : ''}`,
          mensaje: 'Completa tus actividades de bienestar',
          icono: '✨',
          color: 'green',
          fecha: new Date()
        });
      }
      
      if (notificaciones.length === 0) {
        lista.innerHTML = '<p class="text-center text-muted py-8">No tienes notificaciones</p>';
        const badge = document.getElementById('notif-badge');
        badge.classList.add('hidden');
      } else {
        lista.innerHTML = '';
        notificaciones.forEach(notif => {
          const div = document.createElement('div');
          div.className = 'p-4 hover:bg-slate-50 transition cursor-pointer border-b border-slate-100';
          div.onclick = () => {
            // Cerrar modal de notificaciones
            document.getElementById('modal-notificaciones').classList.add('hidden');
            
            // Navegar a la sección correspondiente
            if (notif.tipo === 'cita') {
              setActive('citas');
            } else if (notif.tipo === 'actividad') {
              setActive('bienestar');
            }
          };
          div.innerHTML = `
            <div class="flex items-start gap-3">
              <div class="text-2xl">${notif.icono}</div>
              <div class="flex-1">
                <p class="font-semibold text-sm">${notif.titulo}</p>
                <p class="text-xs text-muted mt-1">${notif.mensaje}</p>
              </div>
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
              </svg>
            </div>
          `;
          lista.appendChild(div);
        });
        
        // Solo mostrar badge si hay notificaciones Y el modal está cerrado
        const modal = document.getElementById('modal-notificaciones');
        if (modal.classList.contains('hidden')) {
          const badge = document.getElementById('notif-badge');
          badge.textContent = notificaciones.length;
          badge.classList.remove('hidden');
        }
      }
    } catch (e) {
      console.error('[NOTIFICACIONES]', e);
      lista.innerHTML = '<p class="text-center text-red-600 py-8">Error al cargar</p>';
    }
  }

  async function actualizarBadgeNotificaciones() {
    try {
      const resCitas = await fetch(`/api/citas/estudiante/${u.id}`);
      const citas = await resCitas.json();
      
      const resPlan = await fetch(`/api/ai/plan-bienestar/${u.id}`);
      const plan = await resPlan.json();
      
      let totalNotificaciones = 0;
      
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      
      const citasProximas = citas
        .filter(c => c.estado === 'confirmada' || c.estado === 'pendiente')
        .map(c => {
          const fechaStr = c.fecha.split('T')[0];
          const [year, month, day] = fechaStr.split('-').map(Number);
          return {
            ...c,
            fechaObj: new Date(year, month - 1, day)
          };
        })
        .filter(c => {
          const unaSemanaAdelante = new Date(hoy);
          unaSemanaAdelante.setDate(hoy.getDate() + 7);
          return c.fechaObj >= hoy && c.fechaObj <= unaSemanaAdelante;
        });
      
      totalNotificaciones += citasProximas.length;
      
      const pendientes = plan.actividades.filter(a => !a.completada).length;
      if (pendientes > 0) {
        totalNotificaciones += 1;
      }
      
      const badge = document.getElementById('notif-badge');
      if (totalNotificaciones > 0) {
        badge.textContent = totalNotificaciones;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    } catch (e) {
      console.error('[BADGE_NOTIFICACIONES]', e);
    }
  }

  async function cargarPerfilModal() {
    try {
      document.getElementById('email-perfil-modal').textContent = u.email || 'N/A';
      
      const resEstudiante = await fetch(`/api/orientador/estudiantes/${u.id}`);
      const data = await resEstudiante.json();
      
      document.getElementById('curso-perfil').textContent = data.estudiante.curso || 'N/A';
      document.getElementById('ci-perfil').textContent = data.estudiante.ci || 'N/A';
      
      const resPuntos = await fetch(`/api/puntos/estudiante/${u.id}`);
      const puntos = await resPuntos.json();
      document.getElementById('puntos-perfil').textContent = puntos.puntos_totales.toLocaleString();
      
    } catch (e) {
      console.error('[PERFIL]', e);
    }
  }

  async function cargarDashboardInicio() {
    try {
      const resPuntos = await fetch(`/api/puntos/estudiante/${u.id}`);
      const puntos = await resPuntos.json();
      
      document.getElementById('puntos-inicio-total').textContent = puntos.puntos_totales.toLocaleString();
      document.getElementById('nivel-inicio-badge').textContent = `Nivel ${puntos.nivel}`;
      document.getElementById('puntos-inicio-faltantes').textContent = puntos.puntos_para_siguiente;
      document.getElementById('barra-puntos-inicio').style.width = `${puntos.progreso}%`;
      document.getElementById('badge-puntos').textContent = puntos.puntos_totales.toLocaleString();

      const resPlan = await fetch(`/api/ai/plan-bienestar/${u.id}`);
      const plan = await resPlan.json();
      const completadas = plan.actividades.filter(a => a.completada).length;
      
      document.getElementById('actividades-completadas-home').textContent = completadas;

      const resHistorial = await fetch(`/api/orientador/estudiantes/${u.id}`);
      const historial = await resHistorial.json();
      
      let puntajeActual = '--';
      let nivelBadge = 'Sin datos';
      let badgeClass = 'bg-slate-100 text-slate-700';
      
      if (historial.historial && historial.historial.length > 0) {
        puntajeActual = Math.round(historial.historial[0].puntaje);
        
        if (puntajeActual >= 60) {
          nivelBadge = 'Estable';
          badgeClass = 'bg-green-100 text-green-700';
        } else if (puntajeActual >= 40) {
          nivelBadge = 'Alerta';
          badgeClass = 'bg-yellow-100 text-yellow-700';
        } else {
          nivelBadge = 'Crítico';
          badgeClass = 'bg-red-100 text-red-700';
        }
      }
      
      document.getElementById('puntaje-actual').textContent = puntajeActual;
      const badge = document.getElementById('bienestar-badge');
      badge.textContent = nivelBadge;
      badge.className = `text-xs px-2 py-1 rounded-full font-semibold ${badgeClass}`;

      const resCitas = await fetch(`/api/citas/estudiante/${u.id}`);
      const citas = await resCitas.json();
      
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      
      const proximasCitas = citas
        .filter(c => c.estado === 'confirmada' || c.estado === 'pendiente')
        .map(c => {
          const fechaStr = c.fecha.split('T')[0];
          const [year, month, day] = fechaStr.split('-').map(Number);
          return {
            ...c,
            fechaObj: new Date(year, month - 1, day)
          };
        })
        .filter(c => c.fechaObj >= hoy)
        .length;
      
      document.getElementById('proximas-citas-home').textContent = proximasCitas;

      const diasRacha = Math.min(completadas, 7);
      document.getElementById('racha-home').textContent = diasRacha;

      // Cargar notificaciones para actualizar badge
      await actualizarBadgeNotificaciones();

      const mensajes = [
        '✨ "El cuidado de uno mismo no es egoísta. No puedes servir de un vaso vacío." - Eleanor Brown',
        '🌱 "La salud mental es tan importante como la física. Cuida de ambas con amor y paciencia."',
        '💪 "Cada día es una nueva oportunidad para cuidar de ti. Tu bienestar es tu mayor tesoro."',
        '🌟 "No importa cuán lento vayas, siempre y cuando no te detengas." - Confucio',
        '🧘 "La paz viene de dentro. No la busques afuera." - Buda',
        '🎯 "Tu única limitación es la que te pones a ti mismo. ¡Cree en tu potencial!"',
        '🌈 "Después de la tormenta siempre llega la calma. Los tiempos difíciles pasarán."',
        '💡 "El éxito es la suma de pequeños esfuerzos repetidos día tras día." - Robert Collier',
        '🦋 "El cambio puede ser difícil al principio, complicado en el medio, pero hermoso al final."',
        '🌸 "Sé amable contigo mismo. Estás haciendo lo mejor que puedes con lo que tienes."',
        '🚀 "El único viaje imposible es el que nunca comienzas." - Tony Robbins',
        '💫 "Respira profundo. Todo va a estar bien. Tú eres más fuerte de lo que crees."',
        '🌺 "Cuida tus pensamientos, se convertirán en palabras. Cuida tus palabras, moldean tu realidad."',
        '🎨 "La vida es 10% lo que te pasa y 90% cómo reaccionas ante ello." - Charles R. Swindoll',
        '🌻 "Cada pequeño progreso es una victoria. Celebra tus logros, sin importar cuán pequeños sean."'
      ];
      
      const mensajeAleatorio = mensajes[Math.floor(Math.random() * mensajes.length)];
      document.getElementById('texto-motivacional').textContent = mensajeAleatorio;

      const proximaCita = citas
        .filter(c => c.estado === 'confirmada' || c.estado === 'pendiente')
        .map(c => {
          const fechaStr = c.fecha.split('T')[0];
          const [year, month, day] = fechaStr.split('-').map(Number);
          return {
            ...c,
            fechaObj: new Date(year, month - 1, day)
          };
        })
        .filter(c => c.fechaObj >= hoy)
        .sort((a, b) => a.fechaObj - b.fechaObj)[0];
      
      if (proximaCita) {
        const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
        const fechaStr = `${diasSemana[proximaCita.fechaObj.getDay()]} ${proximaCita.hora.substring(0, 5)}`;
        
        document.getElementById('proxima-cita-fecha').textContent = fechaStr;
        document.getElementById('proxima-cita-orientador').textContent = proximaCita.orientador_nombre;
        document.getElementById('card-proxima-cita').classList.remove('hidden');
      }
    } catch (e) {
      console.error('[DASHBOARD_INICIO]', e);
    }
  }

  function obtenerMensajeProgreso(porcentaje) {
    if (porcentaje === 0) return '¡Comienza tu semana! Cada paso cuenta';
    if (porcentaje < 30) return '¡Buen comienzo! Sigue así';
    if (porcentaje < 50) return '¡Vas bien! Ya llevas casi la mitad';
    if (porcentaje < 70) return '¡Excelente! Más de la mitad completada';
    if (porcentaje < 100) return '¡Increíble! Ya casi terminas';
    return '¡Felicitaciones! Semana completada 🎉';
  }

  async function cargarPlanBienestar() {
    try {
      const res = await fetch(`/api/ai/plan-bienestar/${u.id}`);
      const data = await res.json();      
      const completadas = data.actividades.filter(a => a.completada).length;
      const total = data.actividades.length;
      const progreso = Math.round((completadas / total) * 100);
      const pendientes = total - completadas;
      const puntosGanados = data.actividades.filter(a => a.completada).reduce((sum, a) => sum + a.puntos, 0);
      
      document.getElementById('mensaje-progreso').textContent = obtenerMensajeProgreso(progreso);
      document.getElementById('progreso-porcentaje-plan').textContent = `${progreso}%`;
      document.getElementById('actividades-completadas').textContent = `${completadas} de ${total} actividades completadas`;
      document.getElementById('actividades-pendientes').textContent = `${pendientes} pendientes`;
      document.getElementById('barra-progreso-plan').style.width = `${progreso}%`;
      document.getElementById('completadas-count').textContent = completadas;
      document.getElementById('pendientes-count').textContent = pendientes;
      document.getElementById('puntos-ganados').textContent = puntosGanados;
      
      const hoy = new Date();
      document.getElementById('fecha-generacion').textContent = 
        `Plan generado: ${hoy.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;
      
      const lista = document.getElementById('lista-actividades');
      lista.innerHTML = '';
      
      data.actividades.forEach((act, idx) => {
        const card = document.createElement('div');
        card.className = `bg-white rounded-xl border-2 ${act.completada ? 'border-green-200 bg-green-50' : 'border-slate-200'} hover:shadow-md transition overflow-hidden`;
        
        card.innerHTML = `
          <div class="flex items-center gap-4 p-4 cursor-pointer" onclick="toggleActividad(${idx})">
            <div class="w-12 h-12 ${act.completada ? 'bg-green-500' : 'bg-slate-300'} rounded-xl flex items-center justify-center text-2xl flex-shrink-0">
              ${act.completada ? '✓' : act.icono || '✨'}
            </div>
            <div class="flex-1">
              <div class="flex items-center gap-2 mb-1">
                <p class="font-semibold">${act.dia}</p>
                <span class="text-xs text-muted">${act.duracion_minutos} min</span>
                ${act.completada ? '<span class="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-semibold">✓ Completada</span>' : ''}
              </div>
              <p class="text-sm font-medium mb-1">${act.titulo}</p>
              <p class="text-xs text-muted">${act.descripcion}</p>
            </div>
            <div class="flex items-center gap-3">
              ${!act.completada ? `
                <button onclick="event.stopPropagation(); completarActividad(${act.id}, '${act.titulo.replace(/'/g, "\\'")}', ${act.puntos})" 
                  class="px-4 py-2 bg-green-600 text-white text-sm font-semibold rounded-lg hover:bg-green-700 transition">
                  Completar
                </button>
              ` : `<span class="text-2xl font-bold text-green-600">+${act.puntos} pts</span>`}
              <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-muted transition-transform actividad-chevron-${idx}" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/>
              </svg>
            </div>
          </div>
          
          <div id="detalle-${idx}" class="actividad-expandible px-4 pb-4">
            <div class="bg-blue-50 rounded-lg p-4 mt-3">
              <h4 class="font-bold text-sm mb-3">📋 Guía detallada:</h4>
              <div class="text-xs text-slate-700 space-y-2">
                ${generarDetalleActividad(act)}
              </div>
            </div>
          </div>
        `;
        
        lista.appendChild(card);
      });
      
    } catch (e) {
      console.error('[PLAN_BIENESTAR]', e);
      document.getElementById('lista-actividades').innerHTML = `
        <div class="text-center py-8">
          <p class="text-red-600 mb-4">Error al cargar el plan</p>
          <button onclick="cargarPlanBienestar()" class="px-4 py-2 bg-brand text-white rounded-lg">
            Reintentar
          </button>
        </div>
      `;
    }
  }

  function generarDetalleActividad(act) {
    const titulo = act.titulo.toLowerCase();
    
    if (titulo.includes('respiración') || titulo.includes('respiracion')) {
      return `
        <p><strong>🫁 Técnica 4-4-4:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Siéntate cómodamente</li>
          <li><strong>Inhala</strong> por la nariz 4 segundos</li>
          <li><strong>Sostén</strong> el aire 4 segundos</li>
          <li><strong>Exhala</strong> por la boca 4 segundos</li>
          <li>Repite 5-8 veces</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Reduce ansiedad, mejora concentración</p>
      `;
    }
    
    if (titulo.includes('ejercicio') || titulo.includes('cardio') || titulo.includes('correr')) {
      return `
        <p><strong>🏃 Ejercicio Aeróbico:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Intensidad: 60-75% frecuencia cardíaca</li>
          <li>Opciones: correr, nadar, bicicleta</li>
          <li>Calentamiento 5 min antes</li>
          <li>Estiramiento 5 min después</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Libera endorfinas, mejora ánimo</p>
      `;
    }
    
    if (titulo.includes('meditación') || titulo.includes('meditacion') || titulo.includes('mindfulness')) {
      return `
        <p><strong>🧘 Meditación Mindfulness:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Lugar tranquilo, postura cómoda</li>
          <li>Cierra los ojos suavemente</li>
          <li>Enfoca en tu respiración</li>
          <li>Cuando divagues, vuelve a respirar</li>
          <li>Sin juzgar pensamientos</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Reduce estrés, claridad mental</p>
      `;
    }
    
    if (titulo.includes('escribir') || titulo.includes('diario')) {
      return `
        <p><strong>✍️ Escritura Emocional:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Lugar privado y cómodo</li>
          <li>Escribe sin filtros sobre emociones</li>
          <li>Sin preocuparte por gramática</li>
          <li>¿Cómo me sentí? ¿Qué causó estrés?</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Procesa emociones, autoconocimiento</p>
      `;
    }
    
    if (titulo.includes('social') || titulo.includes('amigo') || titulo.includes('familia')) {
      return `
        <p><strong>👥 Conexión Social:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Elige alguien con quien estés cómodo</li>
          <li>Conversación cara a cara o video</li>
          <li>Comparte momentos positivos</li>
          <li>Escucha activamente</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Libera oxitocina, reduce cortisol</p>
      `;
    }
    
    if (titulo.includes('sueño') || titulo.includes('dormir')) {
      return `
        <p><strong>😴 Higiene del Sueño:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Apaga pantallas 30-60 min antes</li>
          <li>Habitación oscura, fresca (18-20°C)</li>
          <li>Misma hora de acostarse/levantarse</li>
          <li>Evita cafeína después de las 2 PM</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Mejora memoria, regulación emocional</p>
      `;
    }
    
    if (titulo.includes('naturaleza') || titulo.includes('aire libre') || titulo.includes('caminar')) {
      return `
        <p><strong>🌳 Conexión con Naturaleza:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li>Busca parque o área verde</li>
          <li>Camina sin prisa</li>
          <li>Observa árboles, pájaros, flores</li>
          <li>Usa todos tus sentidos</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Reduce cortisol 16%, mejora atención</p>
      `;
    }
    
    if (titulo.includes('nutrición') || titulo.includes('alimentación') || titulo.includes('comida')) {
      return `
        <p><strong>🥗 Nutrición para Bienestar:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li><strong>Proteínas:</strong> Huevos, pollo, pescado (25-30g)</li>
          <li><strong>Grasas saludables:</strong> Aguacate, nueces, aceite oliva</li>
          <li><strong>Vegetales:</strong> Brócoli, espinaca (2-3 porciones)</li>
          <li>Come sin distracciones, hidrátate (2L agua)</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Estabiliza glucosa, energía, función cerebral</p>
      `;
    }
    
    if (titulo.includes('planificar') || titulo.includes('organizar')) {
      return `
        <p><strong>📅 Planificación Estratégica:</strong></p>
        <ul class="list-disc list-inside ml-2 space-y-1">
          <li><strong>Review:</strong> ¿Qué logré? ¿Qué mejorar?</li>
          <li>Identifica 3 tareas más importantes</li>
          <li>Asigna horarios específicos</li>
          <li>¿Qué puedo delegar o decir no?</li>
        </ul>
        <p class="mt-2"><strong>💡 Beneficios:</strong> Reduce estrés, aumenta productividad</p>
      `;
    }
    
    return `
      <p><strong>${act.icono} ${act.titulo}:</strong></p>
      <p class="mt-2">${act.descripcion}</p>
      <p class="mt-2"><strong>⏱ Duración:</strong> ${act.duracion_minutos} minutos</p>
      <p class="mt-2"><strong>💡 Consejo:</strong> Realiza en momento con energía. Lo importante es el primer paso.</p>
    `;
  }

  window.toggleActividad = function(idx) {
    const detalle = document.getElementById(`detalle-${idx}`);
    const chevron = document.querySelector(`.actividad-chevron-${idx}`);
    
    if (detalle.classList.contains('expanded')) {
      detalle.classList.remove('expanded');
      chevron.style.transform = 'rotate(0deg)';
    } else {
      detalle.classList.add('expanded');
      chevron.style.transform = 'rotate(180deg)';
    }
  };

  window.completarActividad = async function(actividadId, titulo, puntos) {
    const esRespiracion = titulo.toLowerCase().includes('respiración') || 
                         titulo.toLowerCase().includes('respiracion');
    
    if (esRespiracion) {
      mostrarModalRespiracion(actividadId, puntos);
    } else {
      marcarCompletada(actividadId, puntos);
    }
  };

  window.mostrarModalRespiracion = function(actividadId, puntos) {
    window.actividadActual = { id: actividadId, puntos };
    document.getElementById('modal-respiracion').classList.remove('hidden');
  };

  window.cerrarModalRespiracion = function() {
    document.getElementById('modal-respiracion').classList.add('hidden');
  };

  let cicloRespiracion = 0;
  let faseRespiracion = 0;
  const fases = ['Inhala', 'Sostén', 'Exhala'];
  
  window.comenzarEjercicio = function() {
    const btn = document.getElementById('btn-comenzar-respiracion');
    btn.classList.add('hidden');
    cicloRespiracion = 0;
    faseRespiracion = 0;
    siguienteFase();
  };

  function siguienteFase() {
    if (cicloRespiracion >= 5) {
      finalizarEjercicio();
      return;
    }

    const instruccion = document.getElementById('instruccion-respiracion');
    const contador = document.getElementById('contador-respiracion');
    const cicloTexto = document.getElementById('ciclo-respiracion');
    
    instruccion.textContent = fases[faseRespiracion];
    cicloTexto.textContent = `Ciclo ${cicloRespiracion + 1} de 5`;
    
    let segundos = 4;
    contador.textContent = segundos;
    
    const interval = setInterval(() => {
      segundos--;
      contador.textContent = segundos;
      
      if (segundos === 0) {
        clearInterval(interval);
        faseRespiracion++;
        
        if (faseRespiracion >= 3) {
          faseRespiracion = 0;
          cicloRespiracion++;
        }
        
        siguienteFase();
      }
    }, 1000);
  }

  async function finalizarEjercicio() {
    document.getElementById('instruccion-respiracion').textContent = '¡Completado!';
    document.getElementById('contador-respiracion').textContent = '✓';
    
    await marcarCompletada(window.actividadActual.id, window.actividadActual.puntos);
    
    setTimeout(() => {
      cerrarModalRespiracion();
      document.getElementById('btn-comenzar-respiracion').classList.remove('hidden');
    }, 2000);
  }

  async function marcarCompletada(actividadId, puntos) {
    try {
      const response = await fetch(`/api/ai/actividades/${actividadId}/completar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id: u.id })
      });
      
      const data = await response.json();
      
      if (data.bonus_semana_completa) {
        mostrarToast(`¡🎉 Semana completa! +${puntos} pts + ${data.bonus_semana_completa} pts BONUS`, 'success');
      } else {
        mostrarToast(`¡Actividad completada! +${puntos} puntos`, 'success');
      }
      
      cargarPlanBienestar();
      cargarDashboardInicio();
      
    } catch (e) {
      console.error('[COMPLETAR]', e);
      mostrarToast('Error al completar', 'error');
    }
  }

  const go = document.getElementById('goSurvey');
  const input = document.getElementById('inpToken');
  const msg = document.getElementById('msg');

  input.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/[^0-9]/g, '');
  });

  async function openSurvey() {
    msg.textContent = '';
    const t = input.value.trim();
    
    if (!/^\d{6}$/.test(t)) {
      msg.textContent = 'PIN de 6 dígitos requerido';
      return;
    }
    
    go.disabled = true; 
    go.textContent = 'Verificando...';
    
    try {
      const r = await fetch(`/api/surveys/by-token/${encodeURIComponent(t)}`, { cache:'no-store' });
      const out = await r.json();
      
      if (!r.ok || !out?.preguntas?.length) {
        msg.textContent = 'PIN inválido o vencido';
        return;
      }
      
      location.href = `/survey.html?token=${encodeURIComponent(t)}`;
    } catch {
      msg.textContent = 'Error de conexión';
    } finally {
      go.disabled = false; 
      go.textContent = 'Abrir';
    }
  }

  go.addEventListener('click', openSurvey);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') openSurvey(); });

  function formatearFecha(fechaString) {
    try {
      let soloFecha = fechaString;
      if (fechaString.includes('T')) soloFecha = fechaString.split('T')[0];
      const [year, month, day] = soloFecha.split('-').map(Number);
      const fecha = new Date(Date.UTC(year, month - 1, day));
      return fecha.toLocaleDateString('es-ES', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC'
      });
    } catch (e) {
      return 'Fecha no disponible';
    }
  }

  async function cargarCitas() {
    const list = document.getElementById('citas-list');
    const empty = document.getElementById('citas-empty');
    
    list.innerHTML = '<p class="text-center text-muted">Cargando...</p>';
    empty.classList.add('hidden');
    
    try {
      const res = await fetch(`/api/citas/estudiante/${u.id}`);
      const citas = await res.json();
      
      if (citas.length === 0) {
        list.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }
      
      list.innerHTML = '';
      
      citas.forEach(cita => {
        const fechaStr = formatearFecha(cita.fecha);
        const horaStr = cita.hora.substring(0, 5);
        
        const estadoColor = {
          'pendiente': 'bg-yellow-100 text-yellow-700',
          'confirmada': 'bg-green-100 text-green-700',
          'cancelada': 'bg-red-100 text-red-700',
          'completada': 'bg-blue-100 text-blue-700'
        };
        
        const estadoTexto = {
          'pendiente': '⏳ Pendiente',
          'confirmada': '✓ Confirmada',
          'cancelada': '✗ Cancelada',
          'completada': '✓ Completada'
        };
        
        const card = document.createElement('div');
        card.className = 'bg-white rounded-2xl border border-slate-200 p-6 hover:shadow-lg transition w-full';
        card.innerHTML = `
          <div class="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-start">
            <div class="space-y-4">
              <div class="flex items-start justify-between">
                <div class="flex-1">
                  <h3 class="font-bold text-lg">${cita.orientador_nombre}</h3>
                  <p class="text-sm text-muted">${cita.orientador_email}</p>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-semibold ${estadoColor[cita.estado]} whitespace-nowrap">
                  ${estadoTexto[cita.estado]}
                </span>
              </div>
              
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div class="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-muted flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                  </svg>
                  <span>${fechaStr}</span>
                </div>
                
                <div class="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-muted flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                  <span>${horaStr}</span>
                </div>
                
                <div class="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-muted flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/>
                  </svg>
                  <span>${cita.tipo === 'presencial' ? 'Presencial' : 'Virtual'}</span>
                </div>
              </div>
              
              ${cita.motivo ? `<p class="text-sm text-muted italic bg-slate-50 p-3 rounded-lg">"${cita.motivo}"</p>` : ''}
            </div>
            
            ${(cita.estado === 'confirmada' || cita.estado === 'pendiente') ? `
              <div class="flex flex-col gap-3 lg:min-w-[200px]">
                <button onclick="mostrarModalCancelar(${cita.id}, '${cita.orientador_nombre.replace(/'/g, "\\'")}', '${fechaStr}', '${horaStr}')" 
                  class="w-full px-4 py-2 text-sm text-red-600 border border-red-300 rounded-lg hover:bg-red-50 transition">
                  Cancelar cita
                </button>
                
                ${cita.estado === 'confirmada' ? `
                  <button onclick="agregarAGoogleCalendar(${cita.id})" 
                    class="w-full px-4 py-2 text-sm text-blue-600 border border-blue-300 rounded-lg hover:bg-blue-50 transition flex items-center justify-center gap-2">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                    </svg>
                    Google Calendar
                  </button>
                ` : ''}
              </div>
            ` : ''}
          </div>
        `;
        
        list.appendChild(card);
      });
      
    } catch (e) {
      console.error(e);
      list.innerHTML = '<p class="text-center text-red-600">Error al cargar citas</p>';
    }
  }

  window.mostrarModalCancelar = function(citaId, orientadorNombre, fecha, hora) {
    const modal = document.createElement('div');
    modal.id = 'modal-cancelar';
    modal.className = 'fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-md w-full p-6 animate-fade-in">
        <h2 class="text-2xl font-bold mb-4 text-red-600">Cancelar Cita</h2>
        
        <div class="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
          <p class="text-sm text-red-900">
            <strong>Orientador:</strong> ${orientadorNombre}<br>
            <strong>Fecha:</strong> ${fecha}<br>
            <strong>Hora:</strong> ${hora}
          </p>
        </div>
        
        <p class="text-sm text-muted mb-4">¿Estás seguro?</p>
        
        <label class="block text-sm font-semibold mb-2">Motivo (opcional)</label>
        <textarea id="motivo-cancelacion" rows="3" 
          class="w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-none focus:ring-4 focus:ring-red-100 focus:border-red-500 transition resize-none text-sm"></textarea>
        
        <div class="flex gap-3 mt-6">
          <button onclick="cerrarModalCancelar()" 
            class="flex-1 px-6 py-3 border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition">
            Mantener cita
          </button>
          <button onclick="confirmarCancelacion(${citaId})" 
            class="flex-1 px-6 py-3 bg-red-600 text-white font-semibold rounded-xl hover:bg-red-700 transition">
            Cancelar
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  };

  window.cerrarModalCancelar = function() {
    const modal = document.getElementById('modal-cancelar');
    if (modal) modal.remove();
  };

  window.confirmarCancelacion = async function(citaId) {
    const motivo = document.getElementById('motivo-cancelacion')?.value.trim();
    const btn = event.target;
    btn.disabled = true;
    btn.textContent = 'Cancelando...';
    
    try {
      const res = await fetch(`/api/citas/${citaId}/cancelar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id: u.id, motivo_cancelacion: motivo || 'Cancelada' })
      });
      
      if (!res.ok) throw new Error();
      
      cerrarModalCancelar();
      mostrarToast('✓ Cita cancelada', 'success');
      cargarCitas();
      cargarDashboardInicio();
    } catch (e) {
      mostrarToast('✗ Error', 'error');
      btn.disabled = false;
      btn.textContent = 'Cancelar';
    }
  };

  async function cargarDatosPuntos() {
    try {
      const resPuntos = await fetch(`/api/puntos/estudiante/${u.id}`);
      const puntos = await resPuntos.json();
      
      document.getElementById('puntos-totales').textContent = puntos.puntos_totales.toLocaleString();
      document.getElementById('nivel-texto').textContent = `⭐ Nivel ${puntos.nivel}`;
      document.getElementById('nivel-actual').textContent = `Progreso al Nivel ${puntos.nivel + 1}`;
      document.getElementById('progreso-porcentaje').textContent = `${puntos.progreso}%`;
      document.getElementById('barra-progreso').style.width = `${puntos.progreso}%`;
      document.getElementById('puntos-faltantes').textContent = `Te faltan ${puntos.puntos_para_siguiente} puntos →`;
      document.getElementById('badge-puntos').textContent = puntos.puntos_totales.toLocaleString();
      
      const resPremios = await fetch('/api/premios');
      const premios = await resPremios.json();
      
      const catalogo = document.getElementById('catalogo-premios');
      catalogo.innerHTML = '';
      
      premios.forEach(premio => {
        const puedeCanjear = puntos.puntos_totales >= premio.costo_puntos;
        const sinStock = premio.stock !== null && premio.stock <= 0;
        
        const card = document.createElement('div');
        card.className = `bg-white rounded-2xl border-2 p-6 text-center transition ${
          puedeCanjear && !sinStock ? 'border-green-200 hover:shadow-lg hover:-translate-y-1' : 'border-slate-200 opacity-60'
        }`;
        
        card.innerHTML = `
          <div class="text-5xl mb-3">${premio.icono}</div>
          <h3 class="font-bold text-lg mb-2">${premio.nombre}</h3>
          <p class="text-2xl font-bold text-orange-500 mb-3">💰 ${premio.costo_puntos}</p>
          ${premio.stock !== null ? `<p class="text-xs text-muted mb-3">Stock: ${premio.stock}</p>` : ''}
          ${sinStock ? 
            '<span class="inline-block px-4 py-2 bg-red-100 text-red-700 rounded-lg text-sm font-semibold">🔒 Sin stock</span>' :
            puedeCanjear ? 
              `<button onclick="mostrarModalCanje(${premio.id}, '${premio.nombre.replace(/'/g, "\\'")}', ${premio.costo_puntos}, '${premio.icono}')" 
                class="w-full bg-green-600 text-white font-semibold py-2.5 rounded-xl hover:bg-green-700 transition">
                Canjear
              </button>` :
              '<span class="inline-block px-4 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm font-semibold">🔒 Más puntos</span>'
          }
        `;
        
        catalogo.appendChild(card);
      });
      
    } catch (e) {
      console.error(e);
    }
  }

  window.cargarDatosPuntos = cargarDatosPuntos;

  window.mostrarModalCanje = function(premioId, nombre, costo, icono) {
    const modal = document.getElementById('modal-canje');
    modal.classList.remove('hidden');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-md w-full p-6 animate-fade-in">
        <button onclick="document.getElementById('modal-canje').classList.add('hidden')" 
          class="float-right text-2xl text-slate-400 hover:text-slate-600">×</button>
        <div class="text-center">
          <div class="text-6xl mb-4">${icono}</div>
          <h2 class="text-2xl font-bold mb-2">${nombre}</h2>
          <p class="text-3xl font-bold text-orange-500 mb-4">💰 ${costo} puntos</p>
          
          <div class="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6 text-left text-sm">
            <p class="font-semibold mb-2">📌 Próximos pasos:</p>
            <ol class="list-decimal list-inside space-y-1 text-slate-700">
              <li>Recibirás un correo</li>
              <li>Dirígete a orientación</li>
              <li>Presenta tu código</li>
            </ol>
          </div>
          
          <div class="flex gap-3">
            <button onclick="document.getElementById('modal-canje').classList.add('hidden')" 
              class="flex-1 px-6 py-3 border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition">
              Cancelar
            </button>
            <button onclick="confirmarCanje(${premioId}, '${nombre.replace(/'/g, "\\'")}', ${costo})" 
              class="flex-1 px-6 py-3 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition">
              Confirmar
            </button>
          </div>
        </div>
      </div>
    `;
  };

  window.confirmarCanje = async function(premioId, nombre, costo) {
    const btn = event.target;
    btn.disabled = true;
    btn.textContent = 'Canjeando...';
    
    try {
      const res = await fetch('/api/premios/canjear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id: u.id, premio_id: premioId })
      });
      
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error);
      
      document.getElementById('modal-canje').innerHTML = `
        <div class="bg-white rounded-2xl max-w-md w-full p-8 animate-fade-in text-center">
          <div class="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg class="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
            </svg>
          </div>
          <h2 class="text-2xl font-bold mb-4">¡Canje Exitoso!</h2>
          <p class="text-lg mb-2">Canjeaste <strong>${nombre}</strong> por <strong>${costo} puntos</strong></p>
          
          <div class="bg-green-50 border border-green-200 rounded-xl p-4 my-6">
            <p class="font-semibold mb-2">✅ Próximos pasos:</p>
            <ol class="list-decimal list-inside text-left space-y-1 text-sm">
              <li>Recibirás un correo</li>
              <li>Dirígete a orientación</li>
              <li>Código: <strong>${data.codigo_retiro}</strong></li>
            </ol>
          </div>
          
          <button onclick="document.getElementById('modal-canje').classList.add('hidden'); cargarDatosPuntos();" 
            class="w-full bg-brand text-white font-semibold py-3 rounded-xl hover:bg-brand2 transition">
            Volver
          </button>
        </div>
      `;
      
    } catch (e) {
      alert('Error al canjear');
      btn.disabled = false;
      btn.textContent = 'Confirmar';
    }
  };

  window.agregarAGoogleCalendar = async function(citaId) {
    try {
      const res = await fetch(`/api/citas/${citaId}/google-calendar-url?tipo=estudiante`);
      const data = await res.json();
      
      if (data.url) {
        window.open(data.url, '_blank');
        mostrarToast('✓ Abriendo Google Calendar', 'success');
      } else {
        throw new Error('No se pudo generar el link');
      }
    } catch (e) {
      console.error('[GOOGLE_CALENDAR]', e);
      mostrarToast('✗ Error al abrir Google Calendar', 'error');
    }
  };

  function mostrarToast(mensaje, tipo = 'success') {
    const toast = document.createElement('div');
    const bgColor = tipo === 'success' ? 'bg-green-600' : 'bg-red-600';
    toast.className = `fixed top-4 right-4 ${bgColor} text-white px-6 py-3 rounded-xl shadow-lg z-50 animate-fade-in`;
    toast.textContent = mensaje;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }
})();