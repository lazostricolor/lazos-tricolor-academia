/* ═══════════════════════════════════════════════════════════
   navegacion.js
   Sidebar, cambio de sección y navegación de meses
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   Las opciones del menú izquierdo están en menu.js.
═══════════════════════════════════════════════════════════ */

// ===================== NAVEGACION =====================
function showSection(name){
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  document.getElementById('sec-'+name).classList.add('active');
  marcarMenu(name);   // menu.js
  activeSection=name;
  const titles={dashboard:'Dashboard',alumnos:'Alumnas',pagos:'Mensualidades',asistencias:'Asistencias',profesores:'Profesores',finanzas:'Finanzas',presentaciones:'Presentaciones',archivo:'Archivo',config:'Configuración',preinscripciones:'📥 Preinscripciones',planificador:'📅 Planificador',gastos:'🧾 Gastos',ingresos:'💰 Otros Ingresos',recaudos:'🎯 Recaudos',rifas:'🎟️ Rifas',encuestas:'📊 Encuesta 2026'};
  document.getElementById('header-title').innerHTML=titles[name]||name;
  closeSidebar();
  renderSection(name);
}
function renderSection(name){
  if(name==='dashboard') renderDashboard();
  else if(name==='alumnos') renderAlumnos();
  else if(name==='pagos') renderPagos();
  else if(name==='asistencias') renderAsistencias();
  else if(name==='profesores') renderProfesores();
  else if(name==='finanzas') renderFinanzas();
  else if(name==='presentaciones'){
    renderPresentaciones();
    // Si la sub-pestaña activa es Vestuario, refrescarla también
    var tv=document.getElementById('tabpres-vestuario');
    if(tv && tv.style.display!=='none' && typeof renderVestuario==='function') renderVestuario();
  }
  else if(name==='archivo') renderArchivo();
  else if(name==='config') renderConfig();
  else if(name==='planificador'){ renderPlanificador(); }
  else if(name==='gastos'){ renderGastosV(); }
  else if(name==='ingresos'){ renderOtrosIngresos(); }
  else if(name==='recaudos'){ renderRecaudos(); }
  else if(name==='rifas'){ renderRifas(); }
  else if(name==='preinscripciones'){ cargarPreinscripciones(); }
  else if(name==='encuestas'){ renderEncuestas(); }
}
// Opciones del menú: js/menu.js
pintarMenu('dashboard', o => { if(o.sec) showSection(o.sec); else location.href = o.url; });

// ===================== CAMBIAR MES =====================
function cambiarMes(seccion,delta){
  if(!mesSec[seccion]) mesSec[seccion]=getMesHoy();
  mesSec[seccion]=sumarMes(mesSec[seccion],delta);
  const labelMap={dash:'dash-mes-label',alumnos:'alumnos-mes-label',pagos:'pagos-mes-label',
    asist:'asist-mes-label',fin:'fin-mes-label',gastos:'gastos-mes-label',ingresos:'ingresos-mes-label'};
  const el=document.getElementById(labelMap[seccion]);
  if(el) el.textContent=mesLabel(mesSec[seccion]);
  if(seccion==='dash') renderDashboard();
  else if(seccion==='alumnos') renderAlumnos();
  else if(seccion==='pagos') renderPagos();
  else if(seccion==='asist') renderAsistencias();
  else if(seccion==='fin') renderFinanzas();
  else if(seccion==='gastos') renderGastosV();
  else if(seccion==='ingresos') renderOtrosIngresos();
}
function cambiarSemana(d){ semanaOfs+=d; renderProfesores(); }

// ===================== IR A SECCIÓN POR URL =====================
/* Abre una sección concreta cuando se llega con hash en la dirección.
   Ejemplo: admin.html#pagos  →  entra directo a Mensualidades.

   Lo usa el menú izquierdo de panel-sudaderas.html y rumba.html para volver
   al panel y caer en la sección correcta en vez de siempre en el Dashboard.

   Es completamente pasivo: si la URL no trae hash, no ejecuta nada.
   No toca datos, ni Firebase, ni el guardado.                          */
function irSeccionDesdeURL(){
  var destino = (location.hash || '').replace('#','').trim();
  if(!destino) return;

  // Solo secciones conocidas — evita llamar showSection con basura
  var validas = seccionesDelMenu();
  if(validas.indexOf(destino) === -1) return;

  var intentos = 0;
  var reloj = setInterval(function(){
    intentos++;
    if(intentos > 60){ clearInterval(reloj); return; }   // se rinde a los 30 segundos

    var app     = document.getElementById('app');
    var seccion = document.getElementById('sec-' + destino);
    if(!app || !seccion) return;

    // Espera a que el panel sea visible, es decir, que ya se pasó el login
    if(getComputedStyle(app).visibility === 'hidden') return;

    clearInterval(reloj);
    try{
      showSection(destino);
      history.replaceState(null, '', location.pathname);   // limpia el # de la barra
    }catch(e){
      console.warn('irSeccionDesdeURL: no se pudo abrir', destino, e);
    }
  }, 400);
}
irSeccionDesdeURL();
