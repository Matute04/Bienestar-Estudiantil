(function () {
  const u = window.__USER__ || {};

  if (u?.nombre) {
    const primerNombre = u.nombre.split(' ')[0];
    document.getElementById('saludo-header').innerHTML = `¡Hola, ${primerNombre}! 👋`;
    document.getElementById('nombre-perfil').textContent = primerNombre;
    document.getElementById('nombre-perfil-modal').textContent = u.nombre;
    
    // Avatar con inicial
    const inicial = u.nombre.charAt(0).toUpperCase();
    document.getElementById('avatar-perfil').textContent = inicial;
    document.getElementById('avatar-perfil-modal').textContent = inicial;
  }

  if (u?.email) {
    document.getElementById('email-perfil-modal').textContent = u.email;
  }

  // Mostrar fecha actual en header
  const hoy = new Date();
  const opcionesFecha = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  document.getElementById('fecha-header').textContent = hoy.toLocaleDateString('es-ES', opcionesFecha);

  const btns = document.querySelectorAll('.nav-btn');
  const sections = {
    dashboard: document.getElementById('sec-dashboard'),
    alertas: document.getElementById('sec-alertas'),
    citas: document.getElementById('sec-citas'),
    estudiantes: document.getElementById('sec-estudiantes'),
    encuestas: document.getElementById('sec-encuestas')
  };

  function setActive(section) {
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

    if (section === 'dashboard') cargarDashboard();
    else if (section === 'alertas') cargarAlertas();
    else if (section === 'citas') cargarCalendarioCitas();
    else if (section === 'estudiantes') { cargarEstudiantes(); cargarCursos(); }
    else if (section === 'encuestas') cargarEncuestas();
  }

  setActive('dashboard');
  btns.forEach(b => b.addEventListener('click', () => setActive(b.dataset.section)));

  document.getElementById('logout').addEventListener('click', () => {
    try { localStorage.removeItem('user'); } catch {}
    location.replace('/login.html');
  });

  let sectionAnterior = 'dashboard';

  window.volverAlPanelAlertas = function() {
    cerrarModalEstudiante();
    if (sectionAnterior === 'alertas') {
      setActive('alertas');
    }
  };

  // ============ NOTIFICACIONES Y PERFIL ============
  window.toggleNotificaciones = async function() {
    const modal = document.getElementById('modal-notificaciones');
    const modalPerfil = document.getElementById('modal-perfil');
    const badge = document.getElementById('notif-badge');
    
    modalPerfil.classList.add('hidden');
    
    if (modal.classList.contains('hidden')) {
      await cargarNotificaciones();
      modal.classList.remove('hidden');
      badge.classList.add('hidden');
    } else {
      modal.classList.add('hidden');
    }
  };

  window.togglePerfil = async function() {
    const modal = document.getElementById('modal-perfil');
    const modalNotif = document.getElementById('modal-notificaciones');
    
    modalNotif.classList.add('hidden');
    
    if (modal.classList.contains('hidden')) {
      await cargarPerfilModal();
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  };

  async function cargarNotificaciones() {
    const notificaciones = [];
    
    try {
      // 🔥 CAMBIO: Enviar orientador_id
      const resAlertas = await fetch(`/api/alertas/dashboard?orientador_id=${u.id}`);
      const dataAlertas = await resAlertas.json();
      
      if (dataAlertas.estadisticas.criticas > 0) {
        notificaciones.push({
          tipo: 'alerta',
          titulo: `${dataAlertas.estadisticas.criticas} alerta${dataAlertas.estadisticas.criticas > 1 ? 's' : ''} crítica${dataAlertas.estadisticas.criticas > 1 ? 's' : ''}`,
          mensaje: 'Estudiantes requieren atención inmediata',
          icono: '🔴',
          accion: () => {
            toggleNotificaciones();
            setTimeout(() => document.querySelector('[data-section="alertas"]').click(), 100);
          }
        });
      }
      
      // Obtener citas pendientes de confirmación
      const resCitas = await fetch(`/api/citas/orientador/${u.id}`);
      const citas = await resCitas.json();
      
      const citasPendientes = citas.filter(c => c.estado === 'pendiente');
      if (citasPendientes.length > 0) {
        notificaciones.push({
          tipo: 'cita',
          titulo: `${citasPendientes.length} cita${citasPendientes.length > 1 ? 's' : ''} pendiente${citasPendientes.length > 1 ? 's' : ''}`,
          mensaje: 'Esperando tu confirmación',
          icono: '⏳',
          accion: () => {
            toggleNotificaciones();
            setTimeout(() => document.querySelector('[data-section="citas"]').click(), 100);
          }
        });
      }
      
      // Obtener citas de hoy
      const hoy = new Date();
      const citasHoy = citas.filter(c => {
        const fechaCita = formatearFecha(c.fecha);
        return fechaCita.toDateString() === hoy.toDateString() && c.estado === 'confirmada';
      });
      
      if (citasHoy.length > 0) {
        notificaciones.push({
          tipo: 'cita-hoy',
          titulo: `${citasHoy.length} cita${citasHoy.length > 1 ? 's' : ''} hoy`,
          mensaje: citasHoy[0] ? `Primera a las ${citasHoy[0].hora.substring(0,5)}` : '',
          icono: '📅',
          accion: () => {
            toggleNotificaciones();
            setTimeout(() => document.querySelector('[data-section="citas"]').click(), 100);
          }
        });
      }
      
    } catch (e) {
      console.error('[NOTIFICACIONES]', e);
    }
    
    const lista = document.getElementById('lista-notificaciones');
    lista.innerHTML = '';
    
    if (notificaciones.length === 0) {
      lista.innerHTML = '<p class="text-center text-muted py-8">No tienes notificaciones</p>';
      return;
    }
    
    notificaciones.forEach(notif => {
      const div = document.createElement('div');
      div.className = 'p-4 hover:bg-slate-50 transition cursor-pointer border-b border-slate-100 last:border-b-0';
      div.innerHTML = `
        <div class="flex items-start gap-3">
          <span class="text-2xl">${notif.icono}</span>
          <div class="flex-1">
            <p class="font-semibold text-sm">${notif.titulo}</p>
            <p class="text-xs text-muted">${notif.mensaje}</p>
          </div>
          <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
          </svg>
        </div>
      `;
      div.addEventListener('click', notif.accion);
      lista.appendChild(div);
    });
  }

  async function cargarPerfilModal() {
    try {
      // Obtener cantidad de estudiantes
      const resEstudiantes = await fetch('/api/orientador/estudiantes');
      const estudiantes = await resEstudiantes.json();
      document.getElementById('estudiantes-cargo').textContent = estudiantes.length;
    } catch (e) {
      console.error('[PERFIL]', e);
    }
  }

  async function actualizarBadgeNotificaciones() {
    let totalNotificaciones = 0;
    
    try {
      // 🔥 CAMBIO: Enviar orientador_id
      const resAlertas = await fetch(`/api/alertas/dashboard?orientador_id=${u.id}`);
      const dataAlertas = await resAlertas.json();
      totalNotificaciones += dataAlertas.estadisticas.criticas;
      
      // Contar citas pendientes
      const resCitas = await fetch(`/api/citas/orientador/${u.id}`);
      const citas = await resCitas.json();
      const citasPendientes = citas.filter(c => c.estado === 'pendiente').length;
      totalNotificaciones += citasPendientes;
      
      const badge = document.getElementById('notif-badge');
      if (totalNotificaciones > 0) {
        badge.textContent = totalNotificaciones;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    } catch (e) {
      console.error('[BADGE]', e);
    }
  }

  // Cerrar modales al hacer click fuera
  document.addEventListener('click', (e) => {
    const modalNotif = document.getElementById('modal-notificaciones');
    const modalPerfil = document.getElementById('modal-perfil');
    
    if (!e.target.closest('#modal-notificaciones') && 
        !e.target.closest('button[onclick*="toggleNotificaciones"]')) {
      modalNotif.classList.add('hidden');
    }
    
    if (!e.target.closest('#modal-perfil') && 
        !e.target.closest('button[onclick*="togglePerfil"]')) {
      modalPerfil.classList.add('hidden');
    }
  });

  // Actualizar badge al cargar
  actualizarBadgeNotificaciones();

  // ============ DASHBOARD ============
  // ✅✅✅ CAMBIO 1: Enviar orientador_id al dashboard
  async function cargarDashboard() {
    try {
      // 🔥 NUEVO: Agregar orientador_id al query
      const res = await fetch(`/api/alertas/dashboard?orientador_id=${u.id}`);
      const data = await res.json();
      
      document.getElementById('dash-alertas-criticas').textContent = data.estadisticas.criticas;
      document.getElementById('alertas-nuevas-hoy').textContent = data.estadisticas.nuevas_hoy;
      document.getElementById('alertas-pendientes').textContent = data.estadisticas.total_pendientes;
      
      document.getElementById('dash-citas-hoy').textContent = data.citasHoy.length;
      document.getElementById('dash-total-estudiantes').textContent = data.estudiantes.total;
      
      document.getElementById('nivel-alto').textContent = data.estudiantes.alto;
      document.getElementById('nivel-medio').textContent = data.estudiantes.medio;
      document.getElementById('nivel-bajo').textContent = data.estudiantes.bajo;

      const badge = document.getElementById('badge-alertas');
      if (data.estadisticas.criticas > 0) {
        badge.textContent = data.estadisticas.criticas;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      const alertasCursoDiv = document.getElementById('alertas-por-curso');
      alertasCursoDiv.innerHTML = '';
      if (data.alertasPorCurso.length === 0) {
        alertasCursoDiv.innerHTML = '<p class="text-sm text-muted">No hay alertas críticas esta semana</p>';
      } else {
        data.alertasPorCurso.forEach(c => {
          const item = document.createElement('div');
          item.className = 'flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 transition';
          item.innerHTML = `
            <span class="font-medium">${c.curso}</span>
            <span class="font-bold text-red-600">${c.altas} crítica${c.altas !== 1 ? 's' : ''}</span>
          `;
          alertasCursoDiv.appendChild(item);
        });
      }

      if (data.citasHoy.length > 0) {
        const proxima = data.citasHoy[0];
        document.getElementById('dash-proxima-cita').textContent = `Próxima: ${proxima.hora.substring(0,5)} - ${proxima.estudiante_nombre}`;
      } else {
        document.getElementById('dash-proxima-cita').textContent = 'No hay citas hoy';
      }
      
      // Actualizar badge de notificaciones
      actualizarBadgeNotificaciones();
    } catch (e) {
      console.error('[DASHBOARD]', e);
    }
  }

  // ============ ALERTAS ============
  // ✅✅✅ CAMBIO 2: Enviar orientador_id al cargar alertas
  window.cargarAlertas = async function() {
    const buscar = document.getElementById('buscar-alerta').value;
    const curso = document.getElementById('filtro-curso-alerta').value;
    const nivel = document.getElementById('filtro-nivel-alerta')?.value;
    const estado = document.getElementById('filtro-estado-alerta').value;
    
    const params = new URLSearchParams();
    // 🔥 NUEVO: Agregar orientador_id
    params.append('orientador_id', u.id);
    
    if (buscar) params.append('buscar', buscar);
    if (curso) params.append('curso_id', curso);
    if (nivel) params.append('nivel', nivel);
    if (estado) params.append('estado', estado);
    
    try {
      const res = await fetch(`/api/alertas?${params}`);
      const data = await res.json();
    
      document.getElementById('count-alertas-activas').textContent = data.total;
    
      const lista = document.getElementById('lista-alertas');
      lista.innerHTML = '';
    
      if (data.alertas.length === 0) {
        lista.innerHTML = '<p class="text-center text-muted py-8">No hay alertas esta semana</p>';
        return;
      }
    
      data.alertas.forEach(alerta => {
        const fecha = new Date(alerta.creada_en).toLocaleDateString('es-ES', { 
          day: '2-digit', 
          month: 'short', 
          year: 'numeric' 
        });
        const initials = alerta.estudiante_nombre
          .split(' ')
          .map(n => n.charAt(0))
          .join('')
          .substring(0, 2)
          .toUpperCase();
      
        const nivelConfig = {
          'alto': { 
            gradient: 'from-red-400 to-red-600',
            bg: 'bg-red-100',
            text: 'text-red-700',
            border: 'border-red-500',
            icon: '🔴',
            label: 'Alto Riesgo'
          },
          'medio': { 
            gradient: 'from-yellow-400 to-yellow-600',
            bg: 'bg-yellow-100',
            text: 'text-yellow-700',
            border: 'border-yellow-500',
            icon: '🟡',
            label: 'Medio Riesgo'
          },
          'bajo': { 
            gradient: 'from-green-400 to-green-600',
            bg: 'bg-green-100',
            text: 'text-green-700',
            border: 'border-green-500',
            icon: '🟢',
            label: 'Bajo Riesgo'
          }
        };
      
        const config = nivelConfig[alerta.nivel] || nivelConfig.alto;
      
        let estadoBadge = '';
        if (alerta.nivel === 'alto') {
          estadoBadge = alerta.estado === 'pendiente' 
            ? '<span class="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded-full font-semibold">● Pendiente</span>' 
            : '<span class="text-xs bg-green-100 text-green-700 px-2 py-1 rounded-full font-semibold">✓ Atendida</span>';
        }
      
        const card = document.createElement('div');
        card.className = `bg-white rounded-2xl border-l-4 ${config.border} p-6 hover:shadow-lg transition cursor-pointer`;
        card.innerHTML = `
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-4 flex-1">
              <div class="w-14 h-14 rounded-full bg-gradient-to-br ${config.gradient} flex items-center justify-center text-white font-bold text-lg">
                ${initials}
              </div>
              <div class="flex-1">
                <div class="flex items-center gap-3 mb-1">
                  <h3 class="font-bold text-lg">${alerta.estudiante_nombre}</h3>
                  <span class="px-3 py-1 rounded-full text-xs font-semibold ${config.bg} ${config.text}">
                    ${config.icon} ${config.label}
                  </span>
                  ${estadoBadge}
                </div>
                <p class="text-sm text-muted mb-2">${alerta.estudiante_email}</p>
                <div class="flex items-center gap-4 text-xs">
                  <span>📚 Curso: ${alerta.curso_nombre || 'Sin curso'}</span>
                  <span>📅 Fecha: ${fecha}</span>
                  <span>📊 Puntaje: ${alerta.ultimo_puntaje}/100</span>
                </div>
              </div>
            </div>
            <button onclick="verDetalleAlerta(${alerta.estudiante_id})" 
              class="px-5 py-2.5 bg-brand text-white text-sm font-semibold rounded-lg hover:opacity-90 transition">
              Ver detalle →
            </button>
          </div>
        `;
        lista.appendChild(card);
      });
    } catch (e) {
      console.error('[LISTAR_ALERTAS]', e);
      mostrarToast('Error al cargar alertas', 'error');
    }
  };

  window.verDetalleAlerta = async function(estudianteId) {
    sectionAnterior = 'alertas';
    try {
      const res = await fetch(`/api/alertas/estudiante/${estudianteId}/detalle`);
      const data = await res.json();
    
      const { estudiante, estadisticas, alertas } = data;
      const initials = estudiante.nombre.split(' ').map(n => n.charAt(0)).join('').substring(0, 2).toUpperCase();
    
      const alertaActual = alertas[0] || {};
      const nivelActual = alertaActual.nivel || 'sin_datos';
    
      const mostrarBotonAtender = (nivelActual === 'alto' && alertaActual.estado === 'pendiente');
    
      const nivelConfig = {
        'alto': { 
          bg: 'from-red-400 to-red-600', 
          badge: 'bg-red-100 text-red-700', 
          icon: '🔴', 
          label: 'ALTO RIESGO',
          border: 'border-red-500'
        },
        'medio': { 
          bg: 'from-yellow-400 to-yellow-600', 
          badge: 'bg-yellow-100 text-yellow-700', 
          icon: '🟡', 
          label: 'RIESGO MODERADO',
          border: 'border-yellow-500'
        },
        'bajo': { 
          bg: 'from-green-400 to-green-600', 
          badge: 'bg-green-100 text-green-700', 
          icon: '🟢', 
          label: 'BAJO RIESGO',
          border: 'border-green-500'
        },
        'sin_datos': { 
          bg: 'from-gray-400 to-gray-600', 
          badge: 'bg-gray-100 text-gray-700', 
          icon: '⚪', 
          label: 'SIN DATOS',
          border: 'border-gray-500'
        }
      };
    
      const config = nivelConfig[nivelActual];
    
      const contenido = document.getElementById('modal-estudiante-contenido');
      contenido.innerHTML = `
        <div class="border-l-4 ${config.border} bg-gradient-to-r from-slate-50 to-white rounded-2xl p-8 mb-6">
          <div class="flex items-start justify-between mb-4">
            <div class="flex items-center gap-4">
              <div class="w-20 h-20 rounded-full bg-gradient-to-br ${config.bg} flex items-center justify-center text-white font-bold text-3xl shadow-lg">
                ${initials}
              </div>
              <div>
                <h3 class="text-2xl font-bold">${estudiante.nombre}</h3>
                <p class="text-sm text-muted mb-2">${estudiante.email}</p>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-3 py-1 rounded-full text-xs font-semibold ${config.badge}">
                    ${config.icon} ${config.label}
                  </span>
                  ${estadisticas.alertas_altas > 1 ? `
                    <span class="px-3 py-1 rounded-full text-xs font-semibold bg-purple-100 text-purple-700">
                      ⚠️ Recurrente (${estadisticas.alertas_altas} alertas críticas)
                    </span>
                  ` : ''}
                </div>
              </div>
            </div>
          </div>
                  
          <div class="grid grid-cols-3 gap-4 text-sm">
            <div class="bg-white rounded-lg p-3 border border-slate-200">
              <p class="text-muted text-xs mb-1">Curso</p>
              <p class="font-semibold">${estudiante.curso || 'Sin curso'}</p>
            </div>
            <div class="bg-white rounded-lg p-3 border border-slate-200">
              <p class="text-muted text-xs mb-1">CI</p>
              <p class="font-semibold">${estudiante.ci || 'No registrado'}</p>
            </div>
            <div class="bg-white rounded-lg p-3 border border-slate-200">
              <p class="text-muted text-xs mb-1">Total Alertas</p>
              <p class="font-semibold text-lg">${estadisticas.total_alertas}</p>
            </div>
          </div>
        </div>
                  
        <div class="mb-6">
          <h3 class="text-lg font-bold mb-3 flex items-center gap-2">
            <span>⚡</span>
            Acciones Disponibles
          </h3>
          <div class="grid grid-cols-2 gap-4">
            <button onclick="programarCitaEstudiante(${estudianteId}, '${estudiante.nombre.replace(/'/g, "\\'")}', '${nivelActual}')" 
              class="bg-blue-50 border-2 border-blue-200 hover:bg-blue-100 transition p-6 rounded-2xl text-left group">
              <div class="text-4xl mb-2">📅</div>
              <p class="font-bold text-blue-900 mb-1">Programar Cita</p>
              <p class="text-xs text-blue-600">Agendar reunión de seguimiento</p>
            </button>
                  
            ${mostrarBotonAtender ? `
              <button onclick="marcarComoAtendida(${alertaActual.id}, ${estudianteId})" 
                class="bg-green-50 border-2 border-green-200 hover:bg-green-100 transition p-6 rounded-2xl text-left group">
                <div class="text-4xl mb-2">✓</div>
                <p class="font-bold text-green-900 mb-1">Marcar como Atendida</p>
                <p class="text-xs text-green-600">Registrar seguimiento realizado</p>
              </button>
            ` : nivelActual === 'alto' ? `
              <div class="bg-gray-50 border-2 border-gray-200 p-6 rounded-2xl text-left opacity-60">
                <div class="text-4xl mb-2">✓</div>
                <p class="font-bold text-gray-700 mb-1">Alerta Atendida</p>
                <p class="text-xs text-gray-500">El seguimiento ya fue registrado</p>
              </div>
            ` : nivelActual === 'medio' ? `
              <div class="bg-amber-50 border-2 border-amber-200 p-6 rounded-2xl text-left">
                <div class="text-4xl mb-2">👁️</div>
                <p class="font-bold text-amber-900 mb-1">Monitoreo Activo</p>
                <p class="text-xs text-amber-700">Mantener observación del estudiante</p>
              </div>
            ` : nivelActual === 'bajo' ? `
              <div class="bg-emerald-50 border-2 border-emerald-200 p-6 rounded-2xl text-left">
                <div class="text-4xl mb-2">✨</div>
                <p class="font-bold text-emerald-900 mb-1">Estado Favorable</p>
                <p class="text-xs text-emerald-700">Continuar con seguimiento preventivo</p>
              </div>
            ` : `
              <div class="bg-slate-50 border-2 border-slate-200 p-6 rounded-2xl text-left">
                <div class="text-4xl mb-2">📊</div>
                <p class="font-bold text-slate-700 mb-1">Sin Evaluación</p>
                <p class="text-xs text-slate-600">Pendiente de completar encuesta</p>
              </div>
            `}
          </div>
        </div>
            
        <div class="bg-white rounded-2xl border border-slate-200 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-bold text-lg">Historial de Alertas</h3>
            <span class="text-xs text-muted bg-slate-100 px-3 py-1 rounded-full">${alertas.length} registro${alertas.length !== 1 ? 's' : ''}</span>
          </div>
          <div class="space-y-3 max-h-96 overflow-y-auto">
            ${alertas.length === 0 ? '<p class="text-center text-muted py-8">No hay alertas registradas</p>' : alertas.map((a, index) => {
              const fecha = new Date(a.creada_en).toLocaleDateString('es-ES', { 
                day: '2-digit', 
                month: 'short', 
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              });
            
              const nivelColor = a.nivel === 'alto' ? 'border-red-500 bg-red-50' : 
                                 a.nivel === 'medio' ? 'border-yellow-500 bg-yellow-50' : 
                                 'border-green-500 bg-green-50';
            
              const nivelBadge = a.nivel === 'alto' ? 'bg-red-100 text-red-700' : 
                                 a.nivel === 'medio' ? 'bg-yellow-100 text-yellow-700' : 
                                 'bg-green-100 text-green-700';
            
              let estadoBadge = '';
              if (a.nivel === 'alto') {
                const estadoIcon = a.estado === 'pendiente' ? '⏳' : '✓';
                const estadoText = a.estado === 'pendiente' ? 'Pendiente' : 'Atendida';
                const estadoColor = a.estado === 'pendiente' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700';
                estadoBadge = `<span class="text-xs px-2 py-0.5 rounded-full font-semibold ${estadoColor}">${estadoIcon} ${estadoText}</span>`;
              }
            
              const atendidaInfo = a.atendida_en && a.nivel === 'alto' ? `
                <p class="text-xs text-muted mt-1">
                  ✓ Atendida: ${new Date(a.atendida_en).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </p>
              ` : '';
            
              const esActual = index === 0;
            
              return `
                <div class="flex items-center justify-between p-4 rounded-lg border-l-4 ${nivelColor} hover:shadow-md transition">
                  <div class="flex-1">
                    <div class="flex items-center gap-2 mb-1 flex-wrap">
                      <p class="text-sm font-semibold">${fecha}</p>
                      ${estadoBadge}
                      ${esActual ? '<span class="text-xs bg-blue-500 text-white px-2 py-0.5 rounded-full font-bold">● ACTUAL</span>' : ''}
                    </div>
                    ${atendidaInfo}
                  </div>
                  <span class="px-3 py-1 rounded-full text-xs font-semibold ${nivelBadge}">
                    ${a.nivel === 'alto' ? '🔴 Alto' : a.nivel === 'medio' ? '🟡 Medio' : '🟢 Bajo'}
                  </span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
          
      document.getElementById('modal-estudiante').classList.remove('hidden');
    } catch (e) {
      console.error('[DETALLE_ALERTA]', e);
      mostrarToast('Error al cargar detalle', 'error');
    }
  };

  window.cerrarModalEstudiante = function() {
    document.getElementById('modal-estudiante').classList.add('hidden');
  };

  // Cargar cursos para filtro de alertas
  (async function() {
    try {
      const res = await fetch('/api/courses');
      const cursos = await res.json();
      const select = document.getElementById('filtro-curso-alerta');
      cursos.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.nombre;
        select.appendChild(opt);
      });
    } catch (e) {
      console.error('[CARGAR_CURSOS_ALERTA]', e);
    }
  })();

  // ============ CITAS ============
  let currentWeekStart = new Date();
  currentWeekStart.setHours(0, 0, 0, 0);
  const day = currentWeekStart.getDay();
  const diff = currentWeekStart.getDate() - day + (day === 0 ? -6 : 1);
  currentWeekStart.setDate(diff);

  function formatearFecha(fechaString) {
    try {
      let soloFecha = fechaString;
      if (fechaString.includes('T')) soloFecha = fechaString.split('T')[0];
      const [year, month, day] = soloFecha.split('-').map(Number);
      return new Date(year, month - 1, day);
    } catch (e) {
      console.error('Error formateando fecha:', e);
      return new Date();
    }
  }
  
  async function cargarCalendarioCitas() {
    try {
      const inicio = new Date(currentWeekStart);
      const fin = new Date(currentWeekStart);
      fin.setDate(fin.getDate() + 6);

      const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                     'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
      document.getElementById('mes-anio').innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
        </svg>
        ${meses[inicio.getMonth()]} ${inicio.getFullYear()}
      `;

      document.getElementById('semana-actual').textContent = 
        `Semana del ${inicio.getDate()} al ${fin.getDate()} de ${meses[inicio.getMonth()]} de ${inicio.getFullYear()}`;

      const res = await fetch(`/api/citas/orientador/${u.id}`);
      const citas = await res.json();

      const grid = document.getElementById('calendar-grid');
      grid.innerHTML = '';

      const diasSemana = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

      for (let i = 0; i < 7; i++) {
        const dia = new Date(inicio);
        dia.setDate(dia.getDate() + i);
        
        const diaCol = document.createElement('div');
        diaCol.className = 'border-r last:border-r-0 border-slate-200';
        
        const header = document.createElement('div');
        header.className = 'text-center p-3 border-b border-slate-200 bg-slate-50';
        const esHoy = dia.toDateString() === new Date().toDateString();
        header.innerHTML = `
          <p class="text-xs text-muted">${diasSemana[i]}</p>
          <p class="text-2xl font-bold ${esHoy ? 'text-brand' : ''}">${dia.getDate()}</p>
        `;
        diaCol.appendChild(header);

        const citasDelDia = citas.filter(c => {
          const fechaCita = formatearFecha(c.fecha);
          return fechaCita.toDateString() === dia.toDateString();
        });

        const citasContainer = document.createElement('div');
        citasContainer.className = 'p-2 space-y-2 min-h-[200px]';

        if (citasDelDia.length === 0) {
          citasContainer.innerHTML = '<p class="text-xs text-center text-muted pt-4">Sin citas</p>';
        } else {
          citasDelDia.forEach(cita => {
            const colorMap = {
              'confirmada': 'bg-green-100 border-green-300 text-green-800',
              'pendiente': 'bg-yellow-100 border-yellow-300 text-yellow-800',
              'completada': 'bg-blue-100 border-blue-300 text-blue-800',
              'cancelada': 'bg-red-100 border-red-300 text-red-800'
            };

            const citaCard = document.createElement('div');
            citaCard.className = `p-2 rounded-lg border ${colorMap[cita.estado] || 'bg-slate-100'} cursor-pointer hover:shadow-md transition text-xs relative`;
            
            const badge = cita.estado === 'pendiente' ? 
              '<span class="absolute top-1 right-1 w-2 h-2 bg-yellow-500 rounded-full animate-pulse"></span>' : '';
            
            citaCard.innerHTML = `
              ${badge}
              <p class="font-semibold flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
                </svg>
                ${cita.hora.substring(0, 5)}
              </p>
              <p class="font-medium mt-1">${cita.estudiante_nombre}</p>
              <p class="text-[10px] opacity-75">${cita.tipo === 'presencial' ? '📍 Presencial' : '🌐 Virtual'}</p>
            `;
            
            citaCard.addEventListener('click', () => verDetalleCita(cita));
            citasContainer.appendChild(citaCard);
          });
        }

        diaCol.appendChild(citasContainer);
        grid.appendChild(diaCol);
      }

      const hoy = new Date();
      const citasPendientes = citas.filter(c => c.estado === 'pendiente').length;
      const citasHoy = citas.filter(c => {
        const fechaCita = formatearFecha(c.fecha);
        return fechaCita.toDateString() === hoy.toDateString() && c.estado === 'confirmada';
      });

      const badge = document.getElementById('badge-citas');
      if (citasPendientes > 0) {
        badge.textContent = `${citasPendientes}`;
        badge.classList.remove('hidden', 'bg-teal-500');
        badge.classList.add('bg-yellow-500');
      } else if (citasHoy.length > 0) {
        badge.textContent = `${citasHoy.length}`;
        badge.classList.remove('hidden', 'bg-yellow-500');
        badge.classList.add('bg-teal-500');
      } else {
        badge.classList.add('hidden');
      }

    } catch (e) {
      console.error('Error cargando citas:', e);
    }
  }

  function verDetalleCita(cita) {
    window.citaActual = cita;
    
    const fechaFormateada = formatearFecha(cita.fecha).toLocaleDateString('es-ES', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    
    const estadoMap = {
      'pendiente': '<span class="px-3 py-1 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700">⏳ Pendiente</span>',
      'confirmada': '<span class="px-3 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700">✓ Confirmada</span>',
      'completada': '<span class="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">✓ Completada</span>',
      'cancelada': '<span class="px-3 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">✗ Cancelada</span>'
    };

    const contenido = document.getElementById('modal-contenido');
    contenido.innerHTML = `
      <div class="space-y-3">
        <div>
          <p class="text-sm text-muted">Estado</p>
          <p class="font-semibold">${estadoMap[cita.estado]}</p>
        </div>
        <div>
          <p class="text-sm text-muted">Estudiante</p>
          <p class="font-semibold text-lg">${cita.estudiante_nombre}</p>
          <p class="text-sm text-muted">${cita.estudiante_email}</p>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <p class="text-sm text-muted">Fecha</p>
            <p class="font-semibold">${fechaFormateada}</p>
          </div>
          <div>
            <p class="text-sm text-muted">Hora</p>
            <p class="font-semibold">${cita.hora.substring(0, 5)}</p>
          </div>
        </div>
        <div>
          <p class="text-sm text-muted">Modalidad</p>
          <p class="font-semibold">${cita.tipo === 'presencial' ? '📍 Presencial' : '🌐 Virtual'}</p>
        </div>
        ${cita.motivo ? `
          <div>
            <p class="text-sm text-muted">Motivo</p>
            <p class="text-sm italic bg-slate-50 p-3 rounded-lg">"${cita.motivo}"</p>
          </div>
        ` : ''}
      </div>
    `;

    const acciones = document.getElementById('modal-acciones');
    acciones.innerHTML = '';

    if (cita.estado === 'pendiente') {
      acciones.innerHTML = `
        <button onclick="confirmarCita(${cita.id})" 
          class="flex-1 px-6 py-3 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition">
          ✓ Confirmar
        </button>
        <button onclick="mostrarModalCancelarOrientador(${cita.id}, '${cita.estudiante_nombre.replace(/'/g, "\\'")}', '${fechaFormateada}', '${cita.hora.substring(0, 5)}')" 
          class="flex-1 px-6 py-3 border border-red-300 text-red-600 font-semibold rounded-xl hover:bg-red-50 transition">
          ✗ Rechazar
        </button>
      `;
    } else if (cita.estado === 'confirmada') {
      acciones.innerHTML = `
        <button onclick="mostrarModalCompletar(${cita.id}, ${cita.estudiante_id}, '${cita.estudiante_nombre.replace(/'/g, "\\'")}', '${fechaFormateada}', '${cita.hora.substring(0, 5)}')" 
          class="flex-1 px-6 py-3 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition">
          ✓ Completar
        </button>
        <button onclick="mostrarModalCancelarOrientador(${cita.id}, '${cita.estudiante_nombre.replace(/'/g, "\\'")}', '${fechaFormateada}', '${cita.hora.substring(0, 5)}')" 
          class="flex-1 px-6 py-3 border border-red-300 text-red-600 font-semibold rounded-xl hover:bg-red-50 transition">
          Cancelar
        </button>
        
        <button onclick="agregarAGoogleCalendarOrientador(${cita.id})" 
          class="px-4 py-3 border border-blue-300 text-blue-600 font-semibold rounded-xl hover:bg-blue-50 transition flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
          </svg>
          Google
        </button>
      `;
    } else {
      acciones.innerHTML = `
        <button onclick="cerrarModal()" 
          class="flex-1 px-6 py-3 border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition">
          Cerrar
        </button>
      `;
    }

    document.getElementById('modal-detalle').classList.remove('hidden');
  }

  window.cerrarModal = function() {
    document.getElementById('modal-detalle').classList.add('hidden');
  };

  window.confirmarCita = async function(citaId) {
    const btn = event.target;
    btn.disabled = true;
    btn.textContent = 'Confirmando...';
    
    try {
      const res = await fetch(`/api/citas/${citaId}/confirmar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orientador_id: u.id })
      });
      
      if (!res.ok) throw new Error('Error al confirmar');
      
      cerrarModal();
      mostrarToast('✓ Cita confirmada', 'success');
      cargarCalendarioCitas();
      actualizarBadgeNotificaciones();
    } catch (e) {
      console.error(e);
      mostrarToast('✗ Error al confirmar', 'error');
      btn.disabled = false;
      btn.textContent = '✓ Confirmar';
    }
  };

  let citaIdCancelar = null;

  window.mostrarModalCancelarOrientador = function(citaId, estudianteNombre, fecha, hora) {
    citaIdCancelar = citaId;
    document.getElementById('cancelar-info').innerHTML = `
      <p class="text-sm text-red-900">
        <strong>Estudiante:</strong> ${estudianteNombre}<br>
        <strong>Fecha:</strong> ${fecha}<br>
        <strong>Hora:</strong> ${hora}
      </p>
    `;
    document.getElementById('modal-cancelar').classList.remove('hidden');
    cerrarModal();
  };

  window.cerrarModalCancelarOrientador = function() {
    document.getElementById('modal-cancelar').classList.add('hidden');
    citaIdCancelar = null;
  };

  document.getElementById('btn-confirmar-cancelacion-orientador').addEventListener('click', async function() {
    if (!citaIdCancelar) return;
    
    const motivo = document.getElementById('motivo-cancelacion-orientador')?.value.trim();
    this.disabled = true;
    this.textContent = 'Cancelando...';
    
    try {
      const res = await fetch(`/api/citas/${citaIdCancelar}/cancelar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          usuario_id: u.id, 
          motivo_cancelacion: motivo || 'Cancelada por orientador' 
        })
      });
      
      if (!res.ok) throw new Error('Error al cancelar');
      
      cerrarModalCancelarOrientador();
      mostrarToast('✓ Cita cancelada', 'success');
      cargarCalendarioCitas();
      actualizarBadgeNotificaciones();
    } catch (e) {
      console.error(e);
      mostrarToast('✗ Error al cancelar', 'error');
      this.disabled = false;
      this.textContent = 'Confirmar';
    }
  });

  let citaIdCompletar = null;
  let estudianteIdCompletar = null;

  window.mostrarModalCompletar = function(citaId, estudianteId, estudianteNombre, fecha, hora) {
    citaIdCompletar = citaId;
    estudianteIdCompletar = estudianteId;
    document.getElementById('completar-info').innerHTML = `
      <p class="text-sm text-green-900">
        <strong>Estudiante:</strong> ${estudianteNombre}<br>
        <strong>Fecha:</strong> ${fecha}<br>
        <strong>Hora:</strong> ${hora}
      </p>
    `;
    document.getElementById('modal-completar').classList.remove('hidden');
    cerrarModal();
  };

  window.cerrarModalCompletar = function() {
    document.getElementById('modal-completar').classList.add('hidden');
    citaIdCompletar = null;
    estudianteIdCompletar = null;
  };

  document.getElementById('btn-confirmar-completar').addEventListener('click', async function() {
    if (!citaIdCompletar || !estudianteIdCompletar) return;
    
    const notas = document.getElementById('notas-cita')?.value.trim();
    const otorgarPuntos = document.getElementById('check-otorgar-puntos').checked;
    
    this.disabled = true;
    this.textContent = 'Procesando...';
    
    try {
      const res = await fetch(`/api/citas/${citaIdCompletar}/completar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          orientador_id: u.id,
          estudiante_id: estudianteIdCompletar,
          notas: notas || null,
          otorgar_puntos: otorgarPuntos
        })
      });
      
      if (!res.ok) throw new Error('Error al completar');
      
      cerrarModalCompletar();
      mostrarToast(otorgarPuntos ? '✓ Cita completada (+20 pts)' : '✓ Cita completada', 'success');
      cargarCalendarioCitas();
    } catch (e) {
      console.error(e);
      mostrarToast('✗ Error al completar', 'error');
      this.disabled = false;
      this.textContent = '✓ Completar';
    }
  });

  document.getElementById('btn-prev-week').addEventListener('click', () => {
    currentWeekStart.setDate(currentWeekStart.getDate() - 7);
    cargarCalendarioCitas();
  });

  document.getElementById('btn-next-week').addEventListener('click', () => {
    currentWeekStart.setDate(currentWeekStart.getDate() + 7);
    cargarCalendarioCitas();
  });

  // ============ ESTUDIANTES ============
  async function cargarCursos() {
    try {
      const res = await fetch('/api/courses');
      const cursos = await res.json();
      const select = document.getElementById('filtro-curso');
      cursos.forEach(c => {
        const option = document.createElement('option');
        option.value = c.id;
        option.textContent = c.nombre;
        select.appendChild(option);
      });
    } catch (e) {
      console.error('Error cargando cursos:', e);
    }
  }

  async function cargarEstudiantes() {
    const buscar = document.getElementById('buscar-estudiante').value;
    const curso = document.getElementById('filtro-curso').value;
    const nivel = document.getElementById('filtro-nivel').value;

    const params = new URLSearchParams();
    // 🔥 CORRECCIÓN: Agregar orientador_id
    params.append('orientador_id', u.id);
    
    if (buscar) params.append('buscar', buscar);
    if (curso) params.append('curso_id', curso);
    if (nivel) params.append('nivel', nivel);

    try {
      const res = await fetch(`/api/orientador/estudiantes?${params}`);
      const estudiantes = await res.json();

      const lista = document.getElementById('lista-estudiantes');
      lista.innerHTML = '';

      const contadores = { alto: 0, medio: 0, bajo: 0 };
      estudiantes.forEach(e => {
        if (e.nivel === 'alto') contadores.alto++;
        else if (e.nivel === 'medio') contadores.medio++;
        else if (e.nivel === 'bajo') contadores.bajo++;
      });

      document.getElementById('count-alto').textContent = contadores.alto;
      document.getElementById('count-medio').textContent = contadores.medio;
      document.getElementById('count-bajo').textContent = contadores.bajo;

      if (estudiantes.length === 0) {
        lista.innerHTML = '<p class="text-center text-muted py-8">No se encontraron estudiantes</p>';
        return;
      }

      estudiantes.forEach(est => {
        const nivelColor = {
          'alto': { bg: 'bg-red-100', text: 'text-red-700', icon: '🔴', label: 'Alto Riesgo', border: 'border-red-500' },
          'medio': { bg: 'bg-yellow-100', text: 'text-yellow-700', icon: '🟡', label: 'Medio Riesgo', border: 'border-yellow-500' },
          'bajo': { bg: 'bg-green-100', text: 'text-green-700', icon: '🟢', label: 'Bajo Riesgo', border: 'border-green-500' },
          'sin_datos': { bg: 'bg-gray-100', text: 'text-gray-600', icon: '⚪', label: 'Sin datos', border: 'border-gray-300' }
        };

        const color = nivelColor[est.nivel] || nivelColor.sin_datos;
        const initials = est.nombre.split(' ').map(n => n.charAt(0)).join('').substring(0, 2).toUpperCase();

        const fechaEncuesta = est.ultima_encuesta 
          ? new Date(est.ultima_encuesta).toLocaleDateString('es-ES')
          : 'Nunca';

        const card = document.createElement('div');
        card.className = `bg-white rounded-2xl border-l-4 ${color.border} p-6 hover:shadow-lg transition cursor-pointer`;
        card.innerHTML = `
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-4 flex-1">
              <div class="w-12 h-12 rounded-full bg-gradient-to-br from-${est.nivel === 'alto' ? 'red' : est.nivel === 'medio' ? 'yellow' : 'green'}-400 to-${est.nivel === 'alto' ? 'red' : est.nivel === 'medio' ? 'yellow' : 'green'}-600 flex items-center justify-center text-white font-bold">
                ${initials}
              </div>
              <div class="flex-1">
                <h3 class="font-bold text-lg">${est.nombre}</h3>
                <p class="text-sm text-muted">${est.email}</p>
                <div class="flex items-center gap-3 mt-2 text-xs">
                  <span>📚 ${est.curso || 'Sin curso'}</span>
                  <span>📅 Última encuesta: ${fechaEncuesta}</span>
                  <span>Puntaje: ${est.puntaje}/100</span>
                </div>
              </div>
            </div>
            <div class="flex flex-col items-end gap-2">
              <span class="px-3 py-1 rounded-full text-xs font-semibold ${color.bg} ${color.text}">
                ${color.icon} ${color.label}
              </span>
              <button class="px-4 py-2 bg-brand text-white text-sm font-semibold rounded-lg hover:bg-opacity-90 transition">
                Ver detalle →
              </button>
            </div>
          </div>
        `;

        card.addEventListener('click', () => verDetalleEstudiante(est.id));
        lista.appendChild(card);
      });
    } catch (e) {
      console.error('Error cargando estudiantes:', e);
      mostrarToast('Error al cargar estudiantes', 'error');
    }
  }

  document.getElementById('buscar-estudiante').addEventListener('input', cargarEstudiantes);
  document.getElementById('filtro-curso').addEventListener('change', cargarEstudiantes);
  document.getElementById('filtro-nivel').addEventListener('change', cargarEstudiantes);

  async function verDetalleEstudiante(estudianteId) {
    sectionAnterior = 'estudiantes';
    try {
      const res = await fetch(`/api/orientador/estudiantes/${estudianteId}`);
      const data = await res.json();

      const { estudiante, historial } = data;

      const contenido = document.getElementById('modal-estudiante-contenido');
      contenido.innerHTML = `
        <div class="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-2xl p-6 mb-6">
          <div class="flex items-center gap-4 mb-4">
            <div class="w-20 h-20 rounded-full bg-gradient-to-br from-purple-400 to-indigo-600 flex items-center justify-center text-white font-bold text-2xl">
              ${estudiante.nombre.split(' ').map(n => n.charAt(0)).join('').substring(0, 2).toUpperCase()}
            </div>
            <div>
              <h3 class="text-2xl font-bold">${estudiante.nombre}</h3>
              <p class="text-muted">${estudiante.email}</p>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-4 text-sm">
            <div>
              <p class="text-muted">Curso</p>
              <p class="font-semibold">${estudiante.curso || 'Sin curso'}</p>
            </div>
            <div>
              <p class="text-muted">CI</p>
              <p class="font-semibold">${estudiante.ci || 'No registrado'}</p>
            </div>
            <div>
              <p class="text-muted">Antigüedad</p>
              <p class="font-semibold">${estudiante.antiguedad_anos} años</p>
            </div>
          </div>
          <div class="mt-4 flex gap-2">
            <button onclick="location.href='/agendar-cita.html'" class="px-4 py-2 bg-white text-brand border border-brand rounded-lg hover:bg-brand hover:text-white transition text-sm font-semibold flex items-center gap-2">
              📅 Programar cita
            </button>
            <button class="px-4 py-2 bg-white text-emerald-600 border border-emerald-300 rounded-lg hover:bg-emerald-600 hover:text-white transition text-sm font-semibold flex items-center gap-2">
              ✉️ Enviar correo
            </button>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-6 mb-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-bold text-lg">Evolución de Bienestar</h3>
            <span class="text-xs text-muted">(Últimas 6 semanas)</span>
          </div>
          <div class="h-64">
            <canvas id="grafico-evolucion"></canvas>
          </div>
          <div class="mt-4 flex items-center justify-center gap-4 text-xs">
            <div class="flex items-center gap-2">
              <div class="w-3 h-3 rounded-full bg-green-500"></div>
              <span>Bajo riesgo (60-100%)</span>
            </div>
            <div class="flex items-center gap-2">
              <div class="w-3 h-3 rounded-full bg-yellow-500"></div>
              <span>Medio (40-59%)</span>
            </div>
            <div class="flex items-center gap-2">
              <div class="w-3 h-3 rounded-full bg-red-500"></div>
              <span>Alto (0-39%)</span>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-6">
          <h3 class="font-bold text-lg mb-4">Historial de Encuestas</h3>
          <div class="space-y-3">
            ${historial.length === 0 ? '<p class="text-center text-muted py-4">No hay encuestas registradas</p>' : historial.map(h => {
              const fecha = new Date(h.enviado_en).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
              
              let nivelRiesgo, nivelColor;
              if (h.puntaje < 40) {
                nivelRiesgo = 'alto';
                nivelColor = 'bg-red-100 text-red-700';
              } else if (h.puntaje < 60) {
                nivelRiesgo = 'medio';
                nivelColor = 'bg-yellow-100 text-yellow-700';
              } else {
                nivelRiesgo = 'bajo';
                nivelColor = 'bg-green-100 text-green-700';
              }
              
              return `
                <div class="flex items-center justify-between p-4 bg-slate-50 rounded-lg hover:bg-slate-100 transition">
                  <div class="flex-1">
                    <p class="text-sm font-semibold">${fecha}</p>
                    <p class="text-xs text-muted">${h.encuesta_titulo}</p>
                  </div>
                  <div class="flex items-center gap-3">
                    <span class="px-3 py-1 rounded-full text-xs font-semibold ${nivelColor}">
                      ${h.puntaje}/100
                    </span>
                    <span class="px-3 py-1 rounded-full text-xs font-semibold ${nivelColor}">
                      ${nivelRiesgo === 'alto' ? '🔴 Alto' : nivelRiesgo === 'medio' ? '🟡 Medio' : '🟢 Bajo'}
                    </span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;

      if (historial.length > 0) {
        const ctx = document.getElementById('grafico-evolucion');
        const labels = historial.slice(0, 6).reverse().map(h => {
          const fecha = new Date(h.enviado_en);
          const dia = fecha.getDate();
          const mes = fecha.toLocaleDateString('es-ES', { month: 'short' });
          return `${dia} ${mes}`;
        });
        const puntajes = historial.slice(0, 6).reverse().map(h => h.puntaje);

        new Chart(ctx, {
          type: 'bar',
          data: {
            labels: labels,
            datasets: [{
              label: 'Puntaje',
              data: puntajes,
              backgroundColor: puntajes.map(p => 
                p >= 60 ? '#22c55e' : p >= 40 ? '#eab308' : '#ef4444'
              ),
              borderRadius: 8
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: {
                beginAtZero: true,
                max: 100,
                ticks: { stepSize: 20 }
              }
            },
            plugins: {
              legend: { display: false }
            }
          }
        });
      }

      document.getElementById('modal-estudiante').classList.remove('hidden');
    } catch (e) {
      console.error('Error cargando detalle:', e);
      mostrarToast('Error al cargar detalle', 'error');
    }
  }

  // ============ ENCUESTAS ============
  window.cargarEncuestas = async function() {
    try {
      const res = await fetch('/api/orientador/encuestas');
      const encuestas = await res.json();
      
      console.log('[ENCUESTAS] Cargadas:', encuestas);
      
      const encuestaActiva = encuestas.find(e => e.activa);
      
      if (encuestaActiva) {
        document.getElementById('encuesta-activa-nombre').textContent = encuestaActiva.titulo;
        document.getElementById('encuesta-activa-stats').textContent = 
          `${encuestaActiva.estudiantes_respondieron} estudiantes han respondido (${encuestaActiva.total_respuestas} respuestas)`;
      } else {
        document.getElementById('encuesta-activa-nombre').textContent = 'Ninguna';
        document.getElementById('encuesta-activa-stats').textContent = 'No hay encuesta activa esta semana';
      }
      
      const lista = document.getElementById('lista-encuestas');
      lista.innerHTML = '';
      
      if (encuestas.length === 0) {
        lista.innerHTML = '<p class="text-center text-muted py-8">No hay encuestas creadas</p>';
        return;
      }
      
      encuestas.forEach(enc => {
        const card = document.createElement('div');
        card.className = `bg-white rounded-2xl border-2 ${enc.activa ? 'border-green-500 shadow-lg' : 'border-slate-200'} p-6 hover:shadow-lg transition`;
        
        const fecha = new Date(enc.creada_en).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
        
        card.innerHTML = `
          <div class="flex items-start justify-between mb-4">
            <div class="flex-1">
              <div class="flex items-center gap-3 mb-2">
                <h3 class="text-xl font-bold">${enc.titulo}</h3>
                ${enc.activa ? '<span class="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold">✓ ACTIVA</span>' : '<span class="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-xs font-bold">○ Inactiva</span>'}
              </div>
              <p class="text-sm text-muted mb-3">${enc.periodo_nombre || 'Sin periodo asignado'}</p>
              
              <div class="grid grid-cols-4 gap-4 text-sm">
                <div class="bg-blue-50 rounded-lg p-3">
                  <p class="text-3xl font-bold text-blue-600">${enc.total_preguntas}</p>
                  <p class="text-xs text-muted">Preguntas</p>
                </div>
                <div class="bg-purple-50 rounded-lg p-3">
                  <p class="text-3xl font-bold text-purple-600">${enc.total_respuestas}</p>
                  <p class="text-xs text-muted">Respuestas</p>
                </div>
                <div class="bg-green-50 rounded-lg p-3">
                  <p class="text-3xl font-bold text-green-600">${enc.estudiantes_respondieron}</p>
                  <p class="text-xs text-muted">Estudiantes</p>
                </div>
                <div class="bg-slate-50 rounded-lg p-3">
                  <p class="text-xs text-muted mb-1">Creada</p>
                  <p class="text-sm font-semibold">${fecha}</p>
                </div>
              </div>
            </div>
          </div>
          
          <div class="flex gap-3 border-t border-slate-100 pt-4">
            ${enc.activa ? `
              <button onclick="toggleEncuesta(${enc.id}, false)" 
                class="flex-1 px-4 py-2 bg-red-100 text-red-700 font-semibold rounded-lg hover:bg-red-200 transition">
                ✗ Desactivar
              </button>
            ` : `
              <button onclick="toggleEncuesta(${enc.id}, true)" 
                class="flex-1 px-4 py-2 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 transition">
                ✓ Activar para esta semana
              </button>
            `}
          </div>
          
          <p class="text-xs text-muted mt-3 text-center">
            📧 Los links se envían automáticamente por N8N cuando activas la encuesta
          </p>
        `;
        
        lista.appendChild(card);
      });
    } catch (e) {
      console.error('[CARGAR_ENCUESTAS]', e);
      mostrarToast('Error al cargar encuestas', 'error');
    }
  };

  window.toggleEncuesta = async function(encuestaId, activar) {
    const confirmMsg = activar 
      ? '¿Activar esta encuesta para la semana? (se desactivarán las demás y se enviarán los links automáticamente)'
      : '¿Desactivar esta encuesta?';
    
    if (!confirm(confirmMsg)) return;
    
    try {
      const res = await fetch(`/api/orientador/encuestas/${encuestaId}/toggle`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activa: activar })
      });
      
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error);
      
      mostrarToast(data.message, 'success');
      cargarEncuestas();
    } catch (e) {
      console.error('[TOGGLE_ENCUESTA]', e);
      mostrarToast('Error al cambiar estado', 'error');
    }
  };

  // ============ CREAR ENCUESTAS ============

  let preguntasCounter = 0;

  window.abrirModalNuevaEncuesta = function() {
    document.getElementById('nueva-encuesta-titulo').value = '';
    document.getElementById('lista-preguntas-nueva').innerHTML = '';
    preguntasCounter = 0;
    actualizarContadorPreguntas();
    
    agregarPregunta();
    agregarPregunta();
    agregarPregunta();
    
    document.getElementById('modal-nueva-encuesta').classList.remove('hidden');
  };

  window.cerrarModalNuevaEncuesta = function() {
    document.getElementById('modal-nueva-encuesta').classList.add('hidden');
  };

  window.agregarPregunta = function() {
    preguntasCounter++;
    const lista = document.getElementById('lista-preguntas-nueva');
    
    const preguntaDiv = document.createElement('div');
    preguntaDiv.className = 'flex items-center gap-3 bg-slate-50 p-3 rounded-xl';
    preguntaDiv.id = `pregunta-${preguntasCounter}`;
    
    preguntaDiv.innerHTML = `
      <div class="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
        ${preguntasCounter}
      </div>
      <input type="text" 
        class="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand" 
        placeholder="Escribe tu pregunta aquí..."
        data-pregunta-id="${preguntasCounter}">
      <button onclick="eliminarPregunta(${preguntasCounter})" 
        class="w-8 h-8 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition flex items-center justify-center flex-shrink-0">
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
        </svg>
      </button>
    `;
    
    lista.appendChild(preguntaDiv);
    actualizarContadorPreguntas();
    preguntaDiv.querySelector('input').focus();
  };

  window.eliminarPregunta = function(id) {
    const preguntaDiv = document.getElementById(`pregunta-${id}`);
    if (preguntaDiv) {
      preguntaDiv.remove();
      actualizarContadorPreguntas();
      renumerarPreguntas();
    }
  };

  function actualizarContadorPreguntas() {
    const total = document.querySelectorAll('#lista-preguntas-nueva > div').length;
    document.getElementById('contador-preguntas').textContent = `${total} pregunta${total !== 1 ? 's' : ''}`;
  }

  function renumerarPreguntas() {
    const preguntas = document.querySelectorAll('#lista-preguntas-nueva > div');
    preguntas.forEach((div, index) => {
      const numero = div.querySelector('.bg-brand');
      if (numero) numero.textContent = index + 1;
    });
  }

  window.guardarNuevaEncuesta = async function() {
    const titulo = document.getElementById('nueva-encuesta-titulo').value.trim();
    
    if (!titulo) {
      mostrarToast('❌ Debes ingresar un título para la encuesta', 'error');
      document.getElementById('nueva-encuesta-titulo').focus();
      return;
    }
    
    const preguntasInputs = document.querySelectorAll('#lista-preguntas-nueva input[type="text"]');
    const preguntas = [];
    
    preguntasInputs.forEach(input => {
      const texto = input.value.trim();
      if (texto) {
        preguntas.push({
          texto: texto,
          tipo: 'escala',
          max_puntos: 5,
          peso: 1
        });
      }
    });
    
    if (preguntas.length < 3) {
      mostrarToast('❌ Debes agregar al menos 3 preguntas', 'error');
      return;
    }
    
    if (preguntas.length > 20) {
      mostrarToast('❌ Máximo 20 preguntas por encuesta', 'error');
      return;
    }
    
    const btnGuardar = event.target;
    btnGuardar.disabled = true;
    btnGuardar.innerHTML = '<svg class="w-5 h-5 animate-spin mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>';
    
    try {
      const res = await fetch('/api/surveys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titulo: titulo,
          periodo_id: null,
          preguntas: preguntas,
          reglas: { alto: '<40', medio: '40-59.99', bajo: '>=60' }
        })
      });
      
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error || 'Error al crear encuesta');
      
      cerrarModalNuevaEncuesta();
      mostrarToast('✅ Encuesta creada exitosamente', 'success');
      setTimeout(() => cargarEncuestas(), 500);
      
    } catch (e) {
      console.error('[CREAR_ENCUESTA]', e);
      mostrarToast(`❌ Error: ${e.message}`, 'error');
      btnGuardar.disabled = false;
      btnGuardar.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>Crear Encuesta';
    }
  };

  // ============ UTILIDADES ============
  function mostrarToast(mensaje, tipo = 'success') {
    const toast = document.createElement('div');
    const bgColor = tipo === 'success' ? 'bg-green-600' : tipo === 'error' ? 'bg-red-600' : 'bg-blue-600';
    toast.className = `fixed top-4 right-4 ${bgColor} text-white px-6 py-3 rounded-xl shadow-lg z-50 animate-fade-in`;
    toast.textContent = mensaje;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  window.agregarAGoogleCalendarOrientador = async function(citaId) {
    try {
      const res = await fetch(`/api/citas/${citaId}/google-calendar-url?tipo=orientador`);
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

  window.marcarComoAtendida = function(alertaId, estudianteId) {
    const modal = document.createElement('div');
    modal.id = 'modal-atender-alerta';
    modal.className = 'fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-md w-full p-6 animate-fade-in">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-12 h-12 rounded-xl bg-green-100 flex items-center justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
            </svg>
          </div>
          <h2 class="text-2xl font-bold text-green-600">Marcar como Atendida</h2>
        </div>
        
        <p class="text-sm text-muted mb-4">Registra las acciones tomadas para dar seguimiento a esta alerta. Esta información es importante para el historial del estudiante.</p>
        
        <label class="block text-sm font-semibold mb-2">Notas de Seguimiento <span class="text-red-500">*</span></label>
        <textarea id="notas-seguimiento" rows="4" 
          class="w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-none focus:ring-4 focus:ring-green-100 focus:border-green-500 transition resize-none text-sm mb-4"
          placeholder="Ej: Se realizó entrevista con el estudiante. Presenta problemas de concentración debido a situación familiar. Se acordó realizar seguimiento semanal y programar reunión con apoderados."></textarea>
        
        <div class="flex gap-3">
          <button onclick="document.getElementById('modal-atender-alerta').remove()" 
            class="flex-1 px-6 py-3 border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition">
            Cancelar
          </button>
          <button onclick="confirmarAtenderAlerta(${alertaId}, ${estudianteId})" 
            class="flex-1 px-6 py-3 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
            </svg>
            Confirmar
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    setTimeout(() => document.getElementById('notas-seguimiento').focus(), 100);
  };

  window.confirmarAtenderAlerta = async function(alertaId, estudianteId) {
    const notas = document.getElementById('notas-seguimiento')?.value.trim();
    
    if (!notas || notas.length < 10) {
      mostrarToast('❌ Debes agregar notas de seguimiento (mínimo 10 caracteres)', 'error');
      return;
    }
    
    const btn = event.target;
    btn.disabled = true;
    btn.innerHTML = '<svg class="w-5 h-5 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Guardando...';
    
    try {
      const res = await fetch(`/api/alertas/${alertaId}/atender`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orientador_id: window.__USER__.id,
          notas: notas
        })
      });
      
      if (!res.ok) throw new Error('Error al marcar como atendida');
      
      document.getElementById('modal-atender-alerta')?.remove();
      mostrarToast('✅ Alerta marcada como atendida', 'success');
      
      setTimeout(() => {
        verDetalleAlerta(estudianteId);
        cargarAlertas();
        cargarDashboard();
      }, 500);
      
    } catch (e) {
      console.error('[ATENDER_ALERTA]', e);
      mostrarToast('❌ Error al marcar como atendida', 'error');
      btn.disabled = false;
      btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg> Confirmar';
    }
  };

  window.programarCitaEstudiante = function(estudianteId, estudianteNombre, nivelRiesgo) {
    sessionStorage.setItem('citaEstudiante', JSON.stringify({
      id: estudianteId,
      nombre: estudianteNombre,
      nivel: nivelRiesgo
    }));
    window.location.href = '/agendar-cita.html';
  };

})();