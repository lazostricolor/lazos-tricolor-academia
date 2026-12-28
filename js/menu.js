/* ═══════════════════════════════════════════════════════════
   menu.js
   Menú izquierdo del panel, escrito UNA sola vez.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   Lo usan admin.html, panel-sudaderas.html y rumba.html (su aspecto está en menu.css).
   Para agregar, quitar, reordenar o agrupar opciones, se cambia
   solo MENU_PANEL. No toca datos, ni Firebase, ni el guardado.
═══════════════════════════════════════════════════════════ */

// `sec` abre una sección de admin.html; `url` abre una página aparte
const MENU_PANEL = [
  { grupo:'Principal', opciones:[
    { sec:'dashboard',        icono:'📊', nombre:'Dashboard' },
    { sec:'alumnos',          icono:'🎓', nombre:'Alumnas' },
    { sec:'pagos',            icono:'💳', nombre:'Mensualidades' },
    { sec:'asistencias',      icono:'📋', nombre:'Asistencias' }
  ]},
  { grupo:'Gestión', opciones:[
    { sec:'profesores',       icono:'👨‍🏫', nombre:'Profesores' },
    { sec:'recaudos',         icono:'🎯', nombre:'Recaudos' },
    { sec:'rifas',            icono:'🎟️', nombre:'Rifas' },
    { url:'panel-sudaderas.html', icono:'👕', nombre:'Sudaderas' },
    { url:'rumba.html',       icono:'💃', nombre:'Rumba' },
    { sec:'ingresos',         icono:'💰', nombre:'Otros Ingresos' },
    { sec:'gastos',           icono:'🧾', nombre:'Gastos' },
    { sec:'finanzas',         icono:'📈', nombre:'Finanzas' },
    { sec:'presentaciones',   icono:'🎭', nombre:'Presentaciones' }
  ]},
  { grupo:'Inscripciones', opciones:[
    { sec:'preinscripciones', icono:'📥', nombre:'Preinscripciones', contador:'badge-preinsc' }
  ]},
  { grupo:'Academia', opciones:[
    { sec:'planificador',     icono:'📅', nombre:'Planificador' },
    { sec:'encuestas',        icono:'📊', nombre:'Encuesta 2026' }
  ]},
  { grupo:'Sistema', opciones:[
    { sec:'archivo',          icono:'🗃️', nombre:'Archivo' },
    { sec:'config',           icono:'⚙️', nombre:'Configuración' }
  ]}
];

// Secciones de admin.html que se pueden abrir desde otra página (admin.html#pagos)
function seccionesDelMenu(){
  return MENU_PANEL.flatMap(g => g.opciones).filter(o => o.sec).map(o => o.sec);
}

/* Pinta el menú en #menu-panel.
   activa: `sec` o `url` de la opción que está abierta.
   abrir(opcion): qué hacer al tocar una opción distinta de la página actual. */
function pintarMenu(activa, abrir){
  const caja = document.getElementById('menu-panel');
  caja.innerHTML = MENU_PANEL.map(g =>
    `<div class="nav-section">${g.grupo}</div>` + g.opciones.map(o =>
      `<button type="button" class="nav-item" data-menu="${o.sec || o.url}"><span class="nav-icon">${o.icono}</span>${o.nombre}${
        o.contador ? `<span id="${o.contador}" class="nav-badge" style="display:none">0</span>` : ''}</button>`).join('')
  ).join('');
  caja.onclick = e => {
    const b = e.target.closest('[data-menu]');
    if(!b) return;
    const o = MENU_PANEL.flatMap(g => g.opciones).find(x => (x.sec || x.url) === b.dataset.menu);
    abrir(o);
  };
  marcarMenu(activa);
}
function marcarMenu(activa){
  document.querySelectorAll('#menu-panel .nav-item').forEach(b => {
    const es = b.dataset.menu === activa;
    b.classList.toggle('active', es);
    if(es) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  });
}

// En el celular el menú está escondido y se abre con ☰
function toggleSidebar(){
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('overlay').classList.toggle('show');
}
function closeSidebar(){
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('show');
}
if(typeof module !== 'undefined') module.exports = { MENU_PANEL, seccionesDelMenu };
