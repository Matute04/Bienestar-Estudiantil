(function () {
  const u = window.__USER__ || {};
  
  // Personalización del header y perfil
  if (u?.nombre) {
    const nombreCompleto = u.nombre;
    const primerNombre = u.nombre.split(' ')[0];
    const inicial = u.nombre.charAt(0).toUpperCase();
    
    document.getElementById('saludo-header').innerHTML = `¡Hola, ${primerNombre}! 👋`;
    document.getElementById('nombre-perfil').textContent = primerNombre;
    document.getElementById('nombre-perfil-modal').textContent = nombreCompleto;
    document.getElementById('avatar-perfil').textContent = inicial;
    document.getElementById('avatar-perfil-modal').textContent = inicial;
  }

  if (u?.email) {
    document.getElementById('email-perfil-modal').textContent = u.email;
  }

  // Fecha actual en header
  const hoy = new Date();
  const opcionesFecha = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  document.getElementById('fecha-header').textContent = hoy.toLocaleDateString('es-ES', opcionesFecha);

  // Toggle modales
  window.toggleNotificaciones = function() {
    const modal = document.getElementById('modal-notificaciones');
    const badge = document.getElementById('notif-badge');
    
    if (modal.classList.contains('hidden')) {
      modal.classList.remove('hidden');
      badge.classList.add('hidden'); // Ocultar badge al abrir
      cargarNotificaciones();
    } else {
      modal.classList.add('hidden');
    }
  };

  window.togglePerfil = function() {
    const modal = document.getElementById('modal-perfil');
    
    if (modal.classList.contains('hidden')) {
      modal.classList.remove('hidden');
      cargarPerfilModal();
    } else {
      modal.classList.add('hidden');
    }
  };

  // Click fuera para cerrar modales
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

  async function cargarNotificaciones() {
    const lista = document.getElementById('lista-notificaciones');
    const notificaciones = [];

    try {
      // Obtener alertas críticas
      const resAlertas = await fetch('/api/direccion/alertas-activas?semana_offset=0');
      const dataAlertas = await resAlertas.json();
      
      if (dataAlertas.criticas > 0) {
        notificaciones.push({
          tipo: 'alerta',
          titulo: `${dataAlertas.criticas} alerta(s) crítica(s)`,
          mensaje: 'Estudiantes requieren atención inmediata',
          icono: '🔴',
          accion: () => {
            document.querySelector('[data-section="alertas"]').click();
            toggleNotificaciones();
          }
        });
      }

      // Obtener premios pendientes
      const resPremios = await fetch('/api/direccion/premios-canjeados?estado=pendiente');
      const dataPremios = await resPremios.json();
      const premiosPendientes = dataPremios.estadisticas?.pendientes || 0;
      
      if (premiosPendientes > 0) {
        notificaciones.push({
          tipo: 'premio',
          titulo: `${premiosPendientes} premio(s) pendiente(s)`,
          mensaje: 'Esperando retiro de estudiantes',
          icono: '🎁',
          accion: () => {
            document.querySelector('[data-section="premios"]').click();
            toggleNotificaciones();
          }
        });
      }

      // Actualizar badge
      const badge = document.getElementById('notif-badge');
      const totalNotif = notificaciones.length;
      
      if (totalNotif > 0) {
        badge.textContent = totalNotif;
        badge.classList.remove('hidden');
      }

      // Renderizar notificaciones
      if (notificaciones.length === 0) {
        lista.innerHTML = '<p class="text-center text-muted py-8">No tienes notificaciones</p>';
      } else {
        lista.innerHTML = notificaciones.map(n => `
          <div onclick="(${n.accion.toString()})()" 
            class="p-4 hover:bg-slate-50 cursor-pointer transition border-b border-slate-100">
            <div class="flex items-start gap-3">
              <span class="text-2xl">${n.icono}</span>
              <div class="flex-1">
                <p class="font-semibold text-sm">${n.titulo}</p>
                <p class="text-xs text-muted mt-1">${n.mensaje}</p>
              </div>
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
              </svg>
            </div>
          </div>
        `).join('');
      }

    } catch (e) {
      console.error('[NOTIFICACIONES]', e);
      lista.innerHTML = '<p class="text-center text-muted py-8">Error al cargar notificaciones</p>';
    }
  }

  async function cargarPerfilModal() {
    try {
      const res = await fetch('/api/direccion/dashboard');
      const data = await res.json();
      document.getElementById('perfil-total-estudiantes').textContent = data.total_estudiantes || 0;
    } catch (e) {
      console.error('[PERFIL]', e);
    }
  }

  const navBtns = document.querySelectorAll('.nav-btn');
  const sections = {
    dashboard: document.getElementById('sec-dashboard'),
    reportes: document.getElementById('sec-reportes'),
    alertas: document.getElementById('sec-alertas'),
    premios: document.getElementById('sec-premios')
  };

  function setActive(section) {
    navBtns.forEach(btn => {
      const isActive = btn.dataset.section === section;
      btn.classList.toggle('bg-white', isActive);
      btn.classList.toggle('text-side', isActive);
      btn.classList.toggle('font-semibold', isActive);
      btn.classList.toggle('shadow-sm', isActive);
      btn.classList.toggle('text-white', !isActive);
      btn.classList.toggle('hover:bg-white/10', !isActive);
    });

    Object.keys(sections).forEach(key => {
      sections[key].classList.toggle('hidden', key !== section);
    });

    if (section === 'dashboard') cargarDashboard();
    if (section === 'reportes') cargarReportes();
    if (section === 'alertas') cargarAlertas(0);
    if (section === 'premios') cargarPremios();
  }

  navBtns.forEach(btn => btn.addEventListener('click', () => setActive(btn.dataset.section)));

  document.getElementById('logout').addEventListener('click', () => {
    try { localStorage.removeItem('user'); } catch {}
    location.replace('/login.html');
  });

  let datosReporteActual = {};
  let canjeIdActual = null;

  window.cerrarModalReporte = function() {
    document.getElementById('modal-reporte').classList.add('hidden');
  };

  window.cerrarModalRetiro = function() {
    document.getElementById('modal-confirmar-retiro').classList.add('hidden');
  };

  window.cerrarModalExito = function() {
    document.getElementById('modal-exito').classList.add('hidden');
  };

  window.mostrarExito = function(mensaje) {
    document.getElementById('modal-exito-mensaje').textContent = mensaje;
    document.getElementById('modal-exito').classList.remove('hidden');
  };

  window.descargarReporte = async function() {
    const estudianteId = datosReporteActual.id;
    const nombreArchivo = `Reporte_${datosReporteActual.nombre.replace(/\s/g, '_')}.pdf`;
    
    const btnDescargar = document.getElementById('btn-descargar-pdf');
    const textoOriginal = btnDescargar.innerHTML;
    
    try {
      btnDescargar.innerHTML = `
        <svg class="w-5 h-5 animate-spin mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
      `;
      btnDescargar.disabled = true;

      const res = await fetch(`/api/reportes/descargar/${estudianteId}`, {
        method: 'GET',
        headers: { 'Accept': 'application/pdf' }
      });

      if (!res.ok) {
        const errorText = await res.text();
        console.error('[PDF] Error response:', errorText);
        throw new Error(`Error del servidor: ${res.status}`);
      }

      const blob = await res.blob();

      if (blob.size === 0) {
        throw new Error('El PDF está vacío');
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = nombreArchivo;

      document.body.appendChild(a);
      a.click();

      setTimeout(() => {
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }, 100);

      btnDescargar.innerHTML = textoOriginal;
      btnDescargar.disabled = false;

      cerrarModalReporte();
      setTimeout(() => {
        mostrarExito('✅ Reporte PDF descargado exitosamente');
      }, 300);

    } catch (e) {
      console.error('[DESCARGAR_REPORTE]', e);
      btnDescargar.innerHTML = textoOriginal;
      btnDescargar.disabled = false;
      mostrarExito('❌ Error al descargar el reporte: ' + e.message);
    }
  };

  window.confirmarRetiro = async function() {
    try {
      const res = await fetch(`/api/direccion/premios/${canjeIdActual}/marcar-retirado`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' }
      });

      if (!res.ok) throw new Error('Error al marcar como retirado');

      cerrarModalRetiro();
      mostrarExito('Premio marcado como retirado exitosamente');
      setTimeout(() => {
        cerrarModalExito();
        cargarPremios();
      }, 1500);

    } catch (e) {
      mostrarExito('Error: ' + e.message);
    }
  };

  let vistaActual = 1;
  let datosAlertas = null;
  let chartAlertasSemanales = null;

  async function cargarDashboard() {
    try {
      console.log('[DASHBOARD] Cargando datos...');
      const res = await fetch('/api/direccion/dashboard');
      const data = await res.json();
      
      console.log('[DASHBOARD] Datos recibidos:', data);

      document.getElementById('total-estudiantes').textContent = data.total_estudiantes || 0;
      document.getElementById('porcentaje-respuesta').textContent = `${data.participacion || 0}%`;

      const casos = data.casos_activos || {};
      document.getElementById('casos-activos-total').textContent = casos.total || 0;
      document.getElementById('casos-criticos').textContent = casos.criticos || 0;
      document.getElementById('casos-moderados').textContent = casos.moderados || 0;

      const badge = document.getElementById('badge-alertas');
      const criticasSemana = data.alertas_criticas_semana || 0;
      
      if (criticasSemana > 0) {
        badge.textContent = criticasSemana;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      const totalEncuestas = data.encuestas_mes || 0;
      document.getElementById('total-encuestas').textContent = totalEncuestas;

      datosAlertas = data.alertas_semanales || [];
      
      if (datosAlertas.length > 0) {
        dibujarGraficoAlertas();
      } else {
        const canvas = document.getElementById('chart-alertas-semanales');
        const ctx = canvas.getContext('2d');
        ctx.font = '14px sans-serif';
        ctx.fillStyle = '#6b7280';
        ctx.textAlign = 'center';
        ctx.fillText('Sin datos de alertas', canvas.width / 2, canvas.height / 2);
      }

      // Cargar notificaciones inicial
      cargarNotificaciones();

    } catch (e) {
      console.error('[DASHBOARD] Error:', e);
    }
  }

  function dibujarGraficoAlertas() {
    if (!datosAlertas || datosAlertas.length === 0) {
      console.warn('[GRAFICO] No hay datos para dibujar');
      return;
    }

    const ctxAlertas = document.getElementById('chart-alertas-semanales');
    
    if (!ctxAlertas) {
      console.error('[GRAFICO] Canvas no encontrado');
      return;
    }

    if (chartAlertasSemanales) {
      chartAlertasSemanales.destroy();
    }
    
    const labels = datosAlertas.map(s => s.semana_label || 'N/A');
    const altas = datosAlertas.map(s => parseInt(s.total_altas) || 0);
    const medias = datosAlertas.map(s => parseInt(s.total_medias) || 0);
    const bajas = datosAlertas.map(s => parseInt(s.total_bajas) || 0);

    let datasets = [];
    let labelTexto = '';

    switch(vistaActual) {
      case 1:
        labelTexto = 'Solo alertas de alto riesgo';
        datasets = [{
          label: 'Alto Riesgo',
          data: altas,
          backgroundColor: 'rgba(239, 68, 68, 0.8)',
          borderColor: 'rgba(239, 68, 68, 1)',
          borderWidth: 2,
          borderRadius: 8
        }];
        break;
      
      case 2:
        labelTexto = 'Solo alertas de riesgo medio';
        datasets = [{
          label: 'Riesgo Medio',
          data: medias,
          backgroundColor: 'rgba(245, 158, 11, 0.8)',
          borderColor: 'rgba(245, 158, 11, 1)',
          borderWidth: 2,
          borderRadius: 8
        }];
        break;
      
      case 3:
        labelTexto = 'Solo alertas de bajo riesgo';
        datasets = [{
          label: 'Bajo Riesgo',
          data: bajas,
          backgroundColor: 'rgba(16, 185, 129, 0.8)',
          borderColor: 'rgba(16, 185, 129, 1)',
          borderWidth: 2,
          borderRadius: 8
        }];
        break;
    }

    document.getElementById('vista-nivel-label').textContent = labelTexto;
    
    chartAlertasSemanales = new Chart(ctxAlertas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            stacked: false,
            title: { 
              display: true, 
              text: 'Semana', 
              font: { weight: 'bold', size: 12 }
            }
          },
          y: {
            stacked: false,
            beginAtZero: true,
            ticks: { 
              stepSize: 1,
              precision: 0
            },
            title: {
              display: true,
              text: 'Cantidad de Alertas',
              font: { weight: 'bold', size: 12 }
            }
          }
        },
        plugins: {
          legend: { 
            display: true,
            position: 'top',
            labels: { font: { size: 11, weight: 'bold' } }
          },
          tooltip: {
            mode: 'index',
            intersect: false
          }
        }
      }
    });
  }

  document.getElementById('btn-vista-anterior')?.addEventListener('click', () => {
    vistaActual = vistaActual - 1;
    if (vistaActual < 1) vistaActual = 3;
    dibujarGraficoAlertas();
  });

  document.getElementById('btn-vista-siguiente')?.addEventListener('click', () => {
    vistaActual = vistaActual + 1;
    if (vistaActual > 3) vistaActual = 1;
    dibujarGraficoAlertas();
  });

  async function cargarReportes() {
    try {
      const [resCursos, resEstudiantes] = await Promise.all([
        fetch('/api/courses'),
        fetch('/api/orientador/estudiantes')
      ]);

      const cursos = await resCursos.json();
      const estudiantes = await resEstudiantes.json();

      const selectCurso = document.getElementById('filtro-curso-reporte');
      selectCurso.innerHTML = '<option value="">Todos los cursos</option>' +
        cursos.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');

      mostrarEstudiantesReporte(estudiantes);

      document.getElementById('buscar-reporte').addEventListener('input', filtrarEstudiantes);
      document.getElementById('filtro-curso-reporte').addEventListener('change', filtrarEstudiantes);
      document.getElementById('filtro-nivel-reporte').addEventListener('change', filtrarEstudiantes);

      window.todosEstudiantes = estudiantes;

    } catch (e) {
      console.error('[REPORTES]', e);
    }
  }

  function filtrarEstudiantes() {
    const buscar = document.getElementById('buscar-reporte').value.toLowerCase();
    const cursoId = document.getElementById('filtro-curso-reporte').value;
    const nivel = document.getElementById('filtro-nivel-reporte').value;

    let filtrados = window.todosEstudiantes || [];

    if (buscar) {
      filtrados = filtrados.filter(e => 
        e.nombre.toLowerCase().includes(buscar) || 
        (e.email && e.email.toLowerCase().includes(buscar))
      );
    }

    if (cursoId) {
      filtrados = filtrados.filter(e => e.curso_id == cursoId);
    }

    if (nivel) {
      filtrados = filtrados.filter(e => e.nivel === nivel);
    }

    mostrarEstudiantesReporte(filtrados);
  }

  function mostrarEstudiantesReporte(estudiantes) {
    const lista = document.getElementById('lista-estudiantes-reporte');
    document.getElementById('count-estudiantes').textContent = estudiantes.length;

    if (estudiantes.length === 0) {
      lista.innerHTML = '<p class="text-center text-muted py-8">No se encontraron estudiantes</p>';
      return;
    }

    lista.innerHTML = estudiantes.map(est => {
      const nivelColor = {
        'alto': 'bg-red-100 text-red-700 border-red-200',
        'medio': 'bg-yellow-100 text-yellow-700 border-yellow-200',
        'bajo': 'bg-green-100 text-green-700 border-green-200',
        'sin_datos': 'bg-gray-100 text-gray-700 border-gray-200'
      };

      const nivelTexto = {
        'alto': 'Alto',
        'medio': 'Medio',
        'bajo': 'Bajo',
        'sin_datos': 'Sin datos'
      };

      const iniciales = est.nombre.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
      const colorFondo = ['bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-pink-500'][est.id % 4];

      return `
        <div class="border-l-4 ${nivelColor[est.nivel || 'sin_datos'].split(' ')[2]} bg-white rounded-xl p-4 shadow-sm hover:shadow-md transition">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 ${colorFondo} rounded-full grid place-items-center text-white font-bold flex-shrink-0">
              ${iniciales}
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 mb-1">
                <p class="font-bold text-lg">${est.nombre}</p>
                <span class="px-2 py-0.5 rounded-full text-xs font-semibold border ${nivelColor[est.nivel || 'sin_datos']}">
                  ${nivelTexto[est.nivel || 'sin_datos']}
                </span>
              </div>
              <div class="flex flex-wrap gap-4 text-sm text-muted">
                <span>Curso: ${est.curso || 'N/A'}</span>
                ${est.ultima_encuesta ? `<span>Última encuesta: ${new Date(est.ultima_encuesta).toLocaleDateString('es-ES')}</span>` : ''}
                ${est.puntaje !== undefined ? `<span>Puntaje: ${est.puntaje}/100</span>` : ''}
              </div>
            </div>
            <button onclick="generarReporte(${est.id}, '${est.nombre.replace(/'/g, "\\'")}', ${est.puntaje || 0}, '${est.nivel || 'sin_datos'}')" 
              class="px-4 py-2 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 1 9.9M9 19l3 3m0 0l3-3m-3 3V10"/></svg>
              Generar Reporte
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  window.generarReporte = async function(estudianteId, nombre, puntaje, nivel) {
    datosReporteActual = { id: estudianteId, nombre, puntaje, nivel };
    
    try {
      const res = await fetch(`/api/reportes/estudiantes-para-reportar?limite=999`);
      const data = await res.json();

      // Buscar el estudiante específico en la lista
      const estudiante = data.estudiantes.find(e => e.id === estudianteId);

      if (!estudiante) {
        throw new Error('No se encontraron datos del estudiante');
      }

      // ✅ CALCULAR PROMEDIO DE ÚLTIMAS 4 ENCUESTAS
      const resEncuestas = await fetch(`/api/orientador/estudiantes/${estudianteId}`);
      const dataEncuestas = await resEncuestas.json();
      const historial = dataEncuestas.historial || [];

      let puntajePromedio = 0;
      if (historial.length > 0) {
        const ultimas4 = historial.slice(0, 4);
        const suma = ultimas4.reduce((acc, h) => acc + parseFloat(h.puntaje || 0), 0);
        puntajePromedio = Math.round(suma / ultimas4.length);
      } else {
        puntajePromedio = parseFloat(estudiante.puntaje) || 0;
      }

      // ✅ CALCULAR NIVEL BASADO EN PROMEDIO
      let nivelCalculado = 'bajo';
      if (puntajePromedio < 40) {
        nivelCalculado = 'alto';
      } else if (puntajePromedio < 60) {
        nivelCalculado = 'medio';
      }

      // ✅ CONTAR ENCUESTAS COMPLETADAS EN EL MES
      const hace30Dias = new Date();
      hace30Dias.setDate(hace30Dias.getDate() - 30);

      const encuestasDelMes = historial.filter(h => {
        const fechaEncuesta = new Date(h.enviado_en);
        return fechaEncuesta >= hace30Dias;
      }).length;

      const encuestasEsperadas = 4; // 1 por semana en un mes
      const porcentajeEncuestas = Math.min(100, Math.round((encuestasDelMes / encuestasEsperadas) * 100));

      // ✅ ACTUALIZAR MODAL CON DATOS CORRECTOS
      document.getElementById('modal-reporte-estudiante').textContent = nombre;
      document.getElementById('modal-reporte-puntaje').textContent = puntajePromedio; // ✅ Promedio
      document.getElementById('modal-reporte-nivel').textContent = nivelCalculado.toUpperCase();
      document.getElementById('modal-reporte-alertas').textContent = `${encuestasDelMes}/${encuestasEsperadas} (${porcentajeEncuestas}%)`; // ✅ Porcentaje

      // Resetear botones
      const btnGenerar = document.getElementById('btn-generar-reporte');
      const btnDescargar = document.getElementById('btn-descargar-pdf');

      btnGenerar.classList.remove('hidden');
      btnGenerar.disabled = false;
      btnGenerar.innerHTML = `
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
        </svg>
        Generar Reporte
      `;

      btnDescargar.classList.add('hidden');

      const mensajeExito = document.getElementById('mensaje-exito-generacion');
      if (mensajeExito) mensajeExito.classList.add('hidden');
    
      document.getElementById('modal-reporte').classList.remove('hidden');

    } catch (e) {
      console.error('[GENERAR_REPORTE]', e);
      mostrarExito('Error al cargar datos del estudiante: ' + e.message);
    }
  };

  window.generarReporteBackend = async function() {
    const estudianteId = datosReporteActual.id;
    const btnGenerar = document.getElementById('btn-generar-reporte');
    const btnDescargar = document.getElementById('btn-descargar-pdf');
    
    const textoOriginal = btnGenerar.innerHTML;
    
    try {
      btnGenerar.innerHTML = `
        <svg class="w-5 h-5 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span class="ml-2">Generando...</span>
      `;
      btnGenerar.disabled = true;
    
      const res = await fetch(`/api/reportes/generar/${estudianteId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      
      if (!res.ok) {
        const errorText = await res.text();
        console.error('[REPORTE] Error response:', errorText);
        throw new Error(`Error del servidor: ${res.status}`);
      }
    
      const result = await res.json();
    
      btnGenerar.classList.add('hidden');
      btnDescargar.classList.remove('hidden');
      btnDescargar.disabled = false;
      
      const mensajeExito = document.getElementById('mensaje-exito-generacion');
      if (mensajeExito) {
        mensajeExito.classList.remove('hidden');
      }
    
    } catch (e) {
      console.error('[GENERAR_REPORTE]', e);
      btnGenerar.innerHTML = textoOriginal;
      btnGenerar.disabled = false;
      mostrarExito('❌ Error al generar el reporte: ' + e.message);
    }
  };

  let semanaActual = 0;

  window.cargarAlertas = async function(offset = null) {
    if (offset !== null) semanaActual = offset;
    
    try {
      const res = await fetch(`/api/direccion/alertas-activas?semana_offset=${semanaActual}`);
      const data = await res.json();

      document.getElementById('semana-label').textContent = data.semana.label;

      const formatFecha = (fechaISO) => {
        const [year, month, day] = fechaISO.split('-').map(Number);
        const fecha = new Date(year, month - 1, day); // Crear fecha en hora local
        return fecha.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
      };

      document.getElementById('periodo-semana').textContent = 
        `${formatFecha(data.semana.inicio)} - ${formatFecha(data.semana.fin)}`;

      document.getElementById('btn-semana-siguiente').disabled = (semanaActual === 0);

      if (semanaActual === 0) {
        const badge = document.getElementById('badge-alertas');
        if (data.criticas > 0) {
          badge.textContent = data.criticas;
          badge.classList.remove('hidden');
        } else {
          badge.classList.add('hidden');
        }
      }

      const lista = document.getElementById('lista-alertas-global');
      lista.innerHTML = '';

      if (data.alertas.length === 0) {
        lista.innerHTML = `
          <div class="text-center py-12">
            <div class="w-16 h-16 bg-green-100 rounded-full grid place-items-center mx-auto mb-4">
              <svg class="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <p class="text-lg font-semibold">Sin alertas registradas</p>
            <p class="text-muted text-sm">No hay alertas de estudiantes ${data.semana.label.toLowerCase()}</p>
          </div>
        `;
        return;
      }

      const nivelConfig = {
        'alto': {
          border: 'border-red-500',
          bg: 'bg-red-50',
          badge: 'bg-red-600 text-white',
          label: 'ALTO'
        },
        'medio': {
          border: 'border-yellow-500',
          bg: 'bg-yellow-50',
          badge: 'bg-yellow-600 text-white',
          label: 'MEDIO'
        },
        'bajo': {
          border: 'border-green-500',
          bg: 'bg-green-50',
          badge: 'bg-green-600 text-white',
          label: 'BAJO'
        }
      };

      data.alertas.forEach(a => {
        const fecha = new Date(a.creada_en);
        const diasDesde = Math.floor((Date.now() - fecha) / (1000 * 60 * 60 * 24));

        const config = nivelConfig[a.nivel] || nivelConfig.alto;
      
        const card = document.createElement('div');
        card.className = `border-2 ${config.border} ${config.bg} rounded-xl p-4`;
        card.innerHTML = `
          <div class="flex items-start justify-between gap-4">
            <div class="flex-1">
              <div class="flex items-center gap-3 mb-2">
                <span class="px-3 py-1 rounded-full text-xs font-bold ${config.badge}">
                  ${config.label}
                </span>
                <span class="text-xs text-muted">${diasDesde === 0 ? 'Hoy' : `Hace ${diasDesde} día${diasDesde !== 1 ? 's' : ''}`}</span>
              </div>
              <p class="font-bold text-lg mb-1">${a.estudiante_nombre}</p>
              <div class="flex gap-4 text-sm text-muted">
                <span>Curso: ${a.curso || 'N/A'}</span>
                <span>Puntaje: ${a.puntaje || 'N/A'}/100</span>
              </div>
            </div>
            <div class="text-right">
              <p class="text-xs text-muted mb-2">${fecha.toLocaleDateString('es-ES')}</p>
            </div>
          </div>
        `;
        lista.appendChild(card);
      });

    } catch (e) {
      console.error('[ALERTAS_GLOBALES]', e);
      mostrarExito('Error al cargar alertas');
    }
  };

  document.getElementById('btn-semana-anterior').addEventListener('click', () => {
    semanaActual++;
    cargarAlertas();
  });

  document.getElementById('btn-semana-siguiente').addEventListener('click', () => {
    if (semanaActual > 0) {
      semanaActual--;
      cargarAlertas();
    }
  });

  async function cargarPremios() {
    try {
      const estado = document.getElementById('filtro-estado-premios').value;
      const desde = document.getElementById('filtro-fecha-desde').value;
      const hasta = document.getElementById('filtro-fecha-hasta').value;

      const params = new URLSearchParams();
      if (estado) params.append('estado', estado);
      if (desde) params.append('fecha_desde', desde);
      if (hasta) params.append('fecha_hasta', hasta);

      const res = await fetch(`/api/direccion/premios-canjeados?${params}`);
      const data = await res.json();

      const stats = data.estadisticas || {};
      document.getElementById('stats-total-canjes').textContent = stats.total_canjes || 0;
      document.getElementById('stats-puntos-gastados').textContent = stats.puntos_totales || 0;
      document.getElementById('stats-pendientes').textContent = stats.pendientes || 0;
      document.getElementById('stats-retirados').textContent = stats.retirados || 0;

      const lista = document.getElementById('lista-premios-canjeados');
      const canjes = data.canjes || [];

      if (canjes.length === 0) {
        lista.innerHTML = '<p class="text-center text-muted py-8">No hay canjes registrados</p>';
        return;
      }

      lista.innerHTML = canjes.map(c => {
        const estadoColor = {
          'pendiente': 'bg-yellow-100 text-yellow-700',
          'retirado': 'bg-green-100 text-green-700'
        };

        const estadoTexto = {
          'pendiente': 'Pendiente de retiro',
          'retirado': 'Retirado'
        };

        const fecha = new Date(c.canjeado_en).toLocaleDateString('es-ES');
        const fechaRetiro = c.retirado_en ? new Date(c.retirado_en).toLocaleDateString('es-ES') : null;

        return `
          <div class="bg-white border border-slate-200 rounded-xl p-4 hover:shadow-md transition">
            <div class="flex items-start gap-4">
              <div class="text-4xl">${c.premio_icono || '🎁'}</div>
              <div class="flex-1">
                <div class="flex items-center gap-3 mb-2">
                  <p class="font-bold text-lg">${c.premio_nombre}</p>
                  <span class="px-3 py-1 rounded-full text-xs font-semibold ${estadoColor[c.estado]}">
                    ${estadoTexto[c.estado]}
                  </span>
                </div>
                <p class="text-sm mb-3">
                  <strong>${c.estudiante_nombre}</strong> • ${c.curso || 'Sin curso'}
                </p>
                <div class="flex flex-wrap gap-4 text-xs text-muted">
                  <span>Código: <strong class="font-mono">${c.codigo_retiro}</strong></span>
                  <span>Puntos: <strong class="text-orange-600">${c.puntos_gastados}</strong></span>
                  <span>Canjeado: ${fecha}</span>
                  ${fechaRetiro ? `<span>Retirado: ${fechaRetiro}</span>` : ''}
                </div>
              </div>
              ${c.estado === 'pendiente' ? `
                <button onclick="marcarRetirado(${c.id}, '${c.premio_nombre.replace(/'/g, "\\'")}', '${c.estudiante_nombre.replace(/'/g, "\\'")}', '${c.codigo_retiro}')" 
                  class="px-4 py-2 bg-green-600 text-white text-sm font-semibold rounded-lg hover:bg-green-700 transition">
                  Marcar como retirado
                </button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');

    } catch (e) {
      console.error('[PREMIOS_CANJEADOS]', e);
    }
  }

  window.marcarRetirado = function(canjeId, nombrePremio, nombreEstudiante, codigo) {
    canjeIdActual = canjeId;
    document.getElementById('modal-premio-nombre').textContent = nombrePremio;
    document.getElementById('modal-premio-estudiante').textContent = nombreEstudiante;
    document.getElementById('modal-premio-codigo').textContent = codigo;
    document.getElementById('modal-confirmar-retiro').classList.remove('hidden');
  };

  document.getElementById('filtro-estado-premios').addEventListener('change', cargarPremios);
  document.getElementById('filtro-fecha-desde').addEventListener('change', cargarPremios);
  document.getElementById('filtro-fecha-hasta').addEventListener('change', cargarPremios);

  setActive('dashboard');
})();