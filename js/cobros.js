/* ═══════════════════════════════════════════════════════════
   cobros.js
   Lista de cobro por WhatsApp del mes que se ve en Mensualidades:
   quién debe, cuánto, y a quién ya se le avisó.
   El panel solo ABRE el chat con el mensaje escrito; lo envía la persona.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   MODELO DE DATOS
       DB.avisosCobro = { [mes]: { [alumnaId]: ts } }
   ts = cuándo se abrió su WhatsApp; negativo = se quitó la marca.
   Va aparte de DB.pagos a propósito: allí gana la edición más reciente del
   mes completo, y un aviso podría borrar un pago marcado en otro equipo.
   La fusión entre equipos está en merge.js (_fusionarAvisos).
═══════════════════════════════════════════════════════════ */

// Lo que falta por pagar de un mes, descontando los abonos del estado de cuenta
function _saldoCobro(a, mk){
  const est = ecCalcularEstado(a.id, mk.substring(0,4));
  const m = est && est.meses.find(x => x.mk === mk);
  if (m) return { saldo: m.saldo, abonado: m.abonado };
  // Mes futuro: el estado de cuenta aún no lo causa
  const p = getPago(a.id, mk), base = calcMensualidad(a, mk);
  return { saldo: p.pagado ? 0 : (p.beca ? Math.floor(base/2) : base), abonado: 0 };
}

function cobrosDelMes(mk){
  const avisos = (DB.avisosCobro || {})[mk] || {};
  return getAlumnasMes(mk)
    .map(a => ({ a, ..._saldoCobro(a, mk), num: _waNumero(a.telefono), avisada: Math.max(0, avisos[a.id] || 0) }))
    .filter(c => c.saldo > 0)
    .sort((x, y) => (x.a.nombre || '').localeCompare(y.a.nombre || ''));
}

function _mensajeCobro(c, mk){
  return `Hola ${(c.a.nombre || '').split(' ')[0]}! 👋\n\nTe recordamos que ${c.abonado ? 'el saldo de ' : ''}tu mensualidad de *${mesLabel(mk)}* por *${formatCOP(c.saldo)}* está pendiente.\n\n💃 Academia de Danzas Lazos Tricolor\n📍 Soacha, Cundinamarca`;
}

function _marcarAvisoCobro(id, mk, avisada){
  if (!DB.avisosCobro) DB.avisosCobro = {};
  if (!DB.avisosCobro[mk]) DB.avisosCobro[mk] = {};
  DB.avisosCobro[mk][id] = avisada ? Date.now() : -Date.now();
  tsSeccion('avisosCobro');
  renderBannerCobros();
  saveAll();   // si falla, _fbSave avisa y reintenta
}

function abrirCobrosWA(){
  renderCobrosWA();
  abrirModal('modal-cobros');
}

// Banner de Mensualidades; si la lista está abierta, también la refresca
function renderBannerCobros(){
  const mk = mesSec.pagos, cobros = cobrosDelMes(mk), n = cobros.length;
  const avisadas = cobros.filter(c => c.avisada).length;
  document.getElementById('wa-banner-pagos').style.display = n ? 'flex' : 'none';
  document.getElementById('wa-banner-text').textContent =
    `${n} alumna${n === 1 ? ' con pago pendiente' : 's con pagos pendientes'} en ${mesLabel(mk)}`
    + (avisadas ? ` · ${avisadas} ya avisada${avisadas === 1 ? '' : 's'}` : '');
  if (document.getElementById('modal-cobros').classList.contains('show')) renderCobrosWA();
}

function renderCobrosWA(){
  const mk = mesSec.pagos, cobros = cobrosDelMes(mk);
  const faltan = cobros.filter(c => !c.avisada), avisadas = cobros.filter(c => c.avisada);
  const total = cobros.reduce((s, c) => s + c.saldo, 0);
  document.getElementById('modal-cobros-title').textContent = 'Cobros por WhatsApp — ' + mesLabel(mk);

  const fila = c => {
    const id = esc(c.a.id);
    const detalle = [
      c.abonado ? 'Abonó ' + formatCOP(c.abonado) : '',
      c.a.fechaRetiro ? 'Retirada' : '',
      c.avisada ? '✓ Avisada el ' + new Date(c.avisada).toLocaleDateString('es-CO', { day:'numeric', month:'short' }) : '',
      c.num ? '' : (c.a.telefono ? 'Teléfono no válido: ' + c.a.telefono : 'Sin teléfono')
    ].filter(Boolean).join(' · ');
    return `<div class="hist-item" style="gap:10px;flex-wrap:wrap">
      <div style="flex:1;min-width:130px">
        <div style="font-weight:600">${esc(c.a.nombre)}</div>
        ${detalle ? `<div style="font-size:12px;color:var(--text2)">${esc(detalle)}</div>` : ''}
      </div>
      <div style="font-weight:700">${formatCOP(c.saldo)}</div>
      <div style="display:flex;gap:6px">
        ${c.num ? `<button class="btn ${c.avisada ? 'btn-ghost' : 'btn-wa'} btn-sm" data-accion="abrir" data-id="${id}">📲 ${c.avisada ? 'Abrir otra vez' : 'Abrir WhatsApp'}</button>` : ''}
        ${c.avisada
          ? `<button class="btn btn-ghost btn-sm" data-accion="quitar" data-id="${id}">Quitar marca</button>`
          : c.num ? '' : `<button class="btn btn-ghost btn-sm" data-accion="marcar" data-id="${id}">Marcar avisada</button>`}
      </div>
    </div>`;
  };
  const grupo = (titulo, lista) => lista.length
    ? `<h4 style="font-size:13px;margin:18px 0 4px">${titulo} (${lista.length})</h4>${lista.map(fila).join('')}` : '';

  const body = document.getElementById('modal-cobros-body');
  body.innerHTML = cobros.length
    ? `<p style="font-size:13px;color:var(--text2);line-height:1.5"><b style="color:var(--text)">${formatCOP(total)}</b> por cobrar.
        Se abre el chat con el mensaje escrito y la alumna pasa a «Ya avisadas». Si al final no lo envías, usa «Quitar marca».</p>
      ${grupo('Por avisar', faltan)}${grupo('Ya avisadas', avisadas)}`
    : `<p style="text-align:center;color:var(--muted);padding:20px">✅ Nadie debe ${esc(mesLabel(mk))}</p>`;

  body.onclick = e => {
    const b = e.target.closest('[data-accion]');
    if (!b) return;
    if (b.dataset.accion !== 'abrir') { _marcarAvisoCobro(b.dataset.id, mk, b.dataset.accion === 'marcar'); return; }
    // Se recalcula al hacer clic: pudo entrar un abono desde otro equipo
    const c = cobrosDelMes(mk).find(x => String(x.a.id) === b.dataset.id);
    if (!c || !c.num) { renderBannerCobros(); toast('Esta alumna ya no tiene saldo pendiente', 'info'); return; }
    const win = window.open(`https://wa.me/${c.num}?text=${encodeURIComponent(_mensajeCobro(c, mk))}`, '_blank');
    if (!win) { toast('El navegador bloqueó la ventana de WhatsApp. Permite las ventanas emergentes de esta página.', 'err'); return; }
    _marcarAvisoCobro(b.dataset.id, mk, true);
  };
}
