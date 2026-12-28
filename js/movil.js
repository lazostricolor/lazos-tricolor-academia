/* ═══════════════════════════════════════════════════════════
   movil.js
   Tablas legibles en el celular. Lo usan admin.html y
   panel-sudaderas.html. No toca datos: solo marca cada celda con
   el título de su columna para que styles.css pueda mostrar cada
   fila como una tarjeta en pantallas angostas.
   En el computador las tablas se ven igual que siempre.
═══════════════════════════════════════════════════════════ */

// Título que le corresponde a cada celda, contando las que ocupan varias columnas
function etiquetasDeFila(titulos, anchos){
  let col = 0;
  return anchos.map(n => { const t = titulos[col] || ''; col += n; return n > 1 ? '' : t; });
}

// Tablas de hasta 3 columnas caben en el celular; la de asistencias se desliza de lado
function apilarTablas(raiz){
  raiz.querySelectorAll('table').forEach(t => {
    if(!t.tHead || !t.tHead.rows[0] || t.classList.contains('asist-table')) return;
    const titulos = [...t.tHead.rows[0].cells].map(c => c.textContent.trim());
    if(titulos.length < 4) return;
    t.classList.add('apilable');
    [...t.tBodies].forEach(b => [...b.rows].forEach(f => {
      const celdas = [...f.cells];
      const et = etiquetasDeFila(titulos, celdas.map(c => c.colSpan));
      celdas.forEach((c, i) => {
        c.dataset.th = et[i];
        c.classList.toggle('celda-botones', !!c.querySelector('button,a.btn'));
        c.classList.toggle('celda-ancha', c.colSpan > 1);
        c.classList.toggle('celda-vacia', !c.textContent.trim() && !c.querySelector('input,img'));
      });
    }));
  });
}

if(typeof document !== 'undefined'){
  // Cada sección se vuelve a pintar con innerHTML: se marcan las tablas nuevas al aparecer
  let _apilarPend = false;
  new MutationObserver(() => {
    if(_apilarPend) return;
    _apilarPend = true;
    requestAnimationFrame(() => { _apilarPend = false; apilarTablas(document); });
  }).observe(document.body, { childList:true, subtree:true });
}
if(typeof module !== 'undefined') module.exports = { etiquetasDeFila };
