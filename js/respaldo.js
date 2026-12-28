/* ═══════════════════════════════════════════════════════════
   respaldo.js
   Respaldos fechados en la nube e importación con vista previa
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   Cada respaldo es un documento academias/lazos-tricolor/respaldos/{id}
   con el mismo JSON del documento principal en `data`:
     2026-12-28              copia diaria: la base como estaba al abrir ese día
     previo-2026-12-28-<ms>  copia hecha justo antes de importar
   Una copia nunca se sobrescribe: si hoy se daña algo, la de hoy sigue sana.
   Los cubre la regla general de firestore.rules (solo la administración).
═══════════════════════════════════════════════════════════ */

const RESPALDOS_URL = FB_URL.replace(/\/datos\/principal$/, '/respaldos');
const RESPALDOS_DIARIOS = 30;   // cuántas copias se conservan de cada tipo
const RESPALDOS_PREVIOS = 10;
const _RE_DIARIO = /^\d{4}-\d{2}-\d{2}$/, _RE_PREVIO = /^previo-\d{4}-\d{2}-\d{2}-\d+$/;

let _respaldos = null;          // lista en memoria (sin los datos); null = no leída
let _respaldoDe = null;         // día cuya copia ya se confirmó en esta sesión
let _respaldando = false, _avisoRespaldoDado = false;

async function _respaldoFetch(url, opts){
  const ctrl = new AbortController(), t = setTimeout(()=>ctrl.abort(), 30000);
  try{
    const r = await fetch(url, Object.assign({}, opts, { headers: await fbHeaders({'Content-Type':'application/json'}), signal: ctrl.signal }));
    const j = await r.json().catch(()=>({}));
    if(!r.ok) throw Object.assign(new Error(j?.error?.message || 'HTTP '+r.status), { estado: r.status });
    return j;
  } finally { clearTimeout(t); }
}

// Lista del más nuevo al más viejo. La máscara evita bajar los datos.
async function listarRespaldos(){
  const j = await _respaldoFetch(`${RESPALDOS_URL}?key=${FB_KEY}&pageSize=300&mask.fieldPaths=creado&mask.fieldPaths=alumnas&mask.fieldPaths=kb`);
  _respaldos = (j.documents||[]).map(d=>({
    id: d.name.split('/').pop(),
    creado: Number(d.fields?.creado?.integerValue||0),
    alumnas: Number(d.fields?.alumnas?.integerValue||0),
    kb: Number(d.fields?.kb?.integerValue||0)
  })).filter(r=>_RE_DIARIO.test(r.id) || _RE_PREVIO.test(r.id)).sort((a,b)=>b.creado-a.creado);
  return _respaldos;
}

// Crea la copia. Si ya existe una con ese id, la respeta.
async function _crearRespaldo(id, json){
  const base = JSON.parse(json);
  const fields = {
    data:    { stringValue: json },
    creado:  { integerValue: String(Date.now()) },
    alumnas: { integerValue: String((base.alumnos||[]).length) },
    kb:      { integerValue: String(Math.round(new TextEncoder().encode(json).length/1024)) }
  };
  try{
    await _respaldoFetch(`${RESPALDOS_URL}?key=${FB_KEY}&documentId=${id}&mask.fieldPaths=creado`, { method:'POST', body: JSON.stringify({ fields }) });
  }catch(e){ if(e.estado!==409) throw e; }
}

// Solo se llama después de crear una copia nueva
async function _limpiarRespaldos(){
  const lista = await listarRespaldos();
  const sobran = lista.filter(r=>_RE_DIARIO.test(r.id)).slice(RESPALDOS_DIARIOS)
    .concat(lista.filter(r=>_RE_PREVIO.test(r.id)).slice(RESPALDOS_PREVIOS));
  for(const r of sobran) await _respaldoFetch(`${RESPALDOS_URL}/${r.id}?key=${FB_KEY}`, { method:'DELETE' });
  if(sobran.length) _respaldos = lista.filter(r=>!sobran.includes(r));
}

// Copia del día, tomada de la nube y no de este equipo, que podría estar atrasado
async function respaldoDiario(){
  const hoy = dateStr(getHoyReal());
  if(_respaldando || _sesionCerrada || _respaldoDe===hoy || !fbAuth.currentUser) return;
  _respaldando = true;
  try{
    if(!(await listarRespaldos()).some(r=>r.id===hoy)){
      const j = await _respaldoFetch(`${FB_URL}?key=${FB_KEY}`);
      const raw = j.fields?.data?.stringValue;
      const base = raw ? JSON.parse(raw) : {};
      if(!(base.alumnos||[]).length && !(base.alumnosRetirados||[]).length) return;   // nada que respaldar
      await _crearRespaldo(hoy, raw);
      console.log('🗂️ Respaldo del día guardado: '+hoy);
      _respaldoDe = hoy;
      await _limpiarRespaldos();
    }
    _respaldoDe = hoy;
  }catch(e){
    console.warn('Respaldo diario:', e.message);
    if(_respaldoDe!==hoy && !_avisoRespaldoDado){
      _avisoRespaldoDado = true;
      toast('No se pudo guardar el respaldo de hoy en la nube. Se volverá a intentar.','err');
    }
  }finally{
    _respaldando = false;
    if(activeSection==='config') _pintarRespaldos();
  }
}
function iniciarRespaldos(){
  setTimeout(respaldoDiario, 5000);
  setInterval(respaldoDiario, 30*60*1000);   // reintenta, y cubre el panel abierto de un día para otro
}

// ===================== LISTA EN CONFIGURACIÓN =====================
function _pintarRespaldos(){
  const el = document.getElementById('respaldos-lista');
  if(!el || !_respaldos) return;
  el.innerHTML = _respaldos.length ? _respaldos.map(r=>`
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--border)">
      <div style="flex:1;min-width:190px">
        <strong style="color:var(--text)">${esc(new Date(r.creado).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'}))}</strong>
        <div style="color:var(--muted);font-size:12px">${_RE_PREVIO.test(r.id)?'Antes de importar':'Copia diaria'} · ${r.alumnas} alumnas · ${r.kb} KB</div>
      </div>
      <button class="btn btn-ghost btn-sm" data-accion="descargar" data-id="${esc(r.id)}">Descargar</button>
      <button class="btn btn-ghost btn-sm" data-accion="restaurar" data-id="${esc(r.id)}">Restaurar…</button>
    </div>`).join('') : '<div style="color:var(--muted)">Todavía no hay copias. La primera se hace sola unos segundos después de abrir el panel.</div>';
  el.onclick = async e=>{
    const b = e.target.closest('button[data-accion]');
    if(!b || b.disabled) return;
    b.disabled = true;
    try{
      const j = await _respaldoFetch(`${RESPALDOS_URL}/${b.dataset.id}?key=${FB_KEY}`);
      const raw = j.fields.data.stringValue;
      if(b.dataset.accion==='descargar') _descargarJSON(JSON.stringify(JSON.parse(raw),null,2), 'lazos-tricolor-respaldo-'+b.dataset.id+'.json');
      else await _revisarImportacion(raw, 'Copia '+b.dataset.id);
    }catch(err){ toast('No se pudo leer la copia: '+err.message,'err'); }
    b.disabled = false;
  };
}
async function renderRespaldos(){
  if(_respaldos) return _pintarRespaldos();
  try{ await listarRespaldos(); _pintarRespaldos(); }
  catch(e){
    const el = document.getElementById('respaldos-lista');
    if(el) el.textContent = 'No se pudo leer la lista de copias. Revisa la conexión y vuelve a entrar a Configuración.';
  }
}

// ===================== IMPORTAR =====================
let _impArchivo = null, _impFirma = null, _impNombre = '', _impAplicando = false;

function importarJSON(input){
  const f = input.files[0]; if(!f) return;
  const r = new FileReader();
  r.onload = ()=>_revisarImportacion(r.result, f.name);
  r.onerror = ()=>toast('No se pudo leer el archivo','err');
  r.readAsText(f);
  input.value = '';   // permite volver a elegir el mismo archivo
}

// Valida, trae lo último de la nube y muestra qué cambiaría. No modifica los datos.
async function _revisarImportacion(texto, nombre, aviso){
  let j;
  try{ j = JSON.parse(texto); }catch(e){ toast('El archivo está dañado o no es JSON. No se importó nada.','err'); return; }
  const v = validarImportacion(j);
  if(v.errores.length){
    _pintarImportacion(nombre, `<p><strong>No se puede importar. No se cambió nada.</strong></p>${_listaHTML(v.errores)}`, false);
    return;
  }
  toast('Comparando con la nube...','info');
  // Sin lo último de la nube el resumen mentiría, y sin internet no hay copia previa
  try{ await _fbLeerYFusionar(); }
  catch(e){ toast('Para importar se necesita internet: antes hay que guardar una copia en la nube. No se importó nada.','err'); return; }

  const { db, resumen } = prepararImportacion(DB, j);
  const kb = Math.round(new TextEncoder().encode(JSON.stringify(_sinFotos(db))).length/1024);
  if(kb > 1000){
    _pintarImportacion(nombre, `<p><strong>No se puede importar.</strong> La base quedaría de ${kb} KB y Firebase acepta hasta 1024 KB. No se cambió nada.</p>`, false);
    return;
  }
  _impArchivo = texto; _impNombre = nombre; _impFirma = _firmaDatos(DB);

  const ultimo = Math.max(0, ...Object.keys(j).filter(k=>k.startsWith('_ts_')).map(k=>Number(j[k])||0));
  const quita = resumen.reduce((n,r)=>n+r.quita.length, 0);
  const num = (n,color)=>`<td style="text-align:right;padding:6px 8px;${n?'font-weight:700;color:var('+color+')':'color:var(--muted)'}">${n}</td>`;
  const detalle = (t,l)=>l.length ? `<div><strong>${t}:</strong> ${l.slice(0,40).map(esc).join(', ')}${l.length>40?' y '+(l.length-40)+' más':''}</div>` : '';
  _pintarImportacion(nombre, `
    ${aviso?`<p style="color:var(--danger)"><strong>${esc(aviso)}</strong></p>`:''}
    ${ultimo?`<p>El archivo llega hasta el <strong>${esc(new Date(ultimo).toLocaleString('es-CO',{dateStyle:'long',timeStyle:'short'}))}</strong>; lo registrado después se reemplaza.</p>`:''}
    ${v.avisos.length?_listaHTML(v.avisos):''}
    ${!resumen.length ? '<p><strong>El archivo es igual a lo que ya hay. No hay nada que importar.</strong></p>' : `
    <table style="width:100%;border-collapse:collapse;margin:12px 0">
      <thead><tr><th style="text-align:left;padding:6px 8px">Sección</th><th style="text-align:right;padding:6px 8px">Agrega</th><th style="text-align:right;padding:6px 8px">Cambia</th><th style="text-align:right;padding:6px 8px">Quita</th></tr></thead>
      <tbody>${resumen.map(r=>`<tr style="border-top:1px solid var(--border)"><td style="padding:6px 8px">${esc(r.nombre)}</td>${num(r.agrega.length,'--success')}${num(r.cambia.length,'--primary')}${num(r.quita.length,'--danger')}</tr>`).join('')}</tbody>
    </table>
    <details${quita?' open':''} style="margin-bottom:12px"><summary style="cursor:pointer">Ver el detalle</summary>
      ${resumen.map(r=>`<div style="margin-top:10px"><strong style="color:var(--text)">${esc(r.nombre)}</strong>${detalle('Quita',r.quita)}${detalle('Cambia',r.cambia)}${detalle('Agrega',r.agrega)}</div>`).join('')}
    </details>
    <p>Antes de aplicar se guarda una copia de lo que hay ahora. Para deshacer, restáurala desde Configuración, «Respaldos en la nube».</p>`}`, resumen.length>0);
}
const _listaHTML = l => '<ul style="margin:8px 0 12px 18px">'+l.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';

function _pintarImportacion(nombre, html, aplicable){
  document.getElementById('imp-title').textContent = 'Importar: '+nombre;
  document.getElementById('imp-body').innerHTML = html;
  document.getElementById('imp-aplicar').style.display = aplicable ? '' : 'none';
  abrirModal('modal-importar');
}

async function aplicarImportacion(){
  if(_impAplicando || !_impArchivo) return;
  _impAplicando = true;
  let aplicada = false;
  const btn = document.getElementById('imp-aplicar'), textoBtn = btn.textContent;
  btn.disabled = true; btn.textContent = 'Guardando copia previa...';
  try{
    // Si algo cambió desde el resumen (aquí o en otro equipo), hay que volver a mirarlo
    const cambio = ()=>_firmaDatos(DB)!==_impFirma;
    const AVISO = 'Los datos cambiaron mientras revisabas. Este es el resumen actualizado.';
    await _fbLeerYFusionar();
    if(cambio()) return await _revisarImportacion(_impArchivo, _impNombre, AVISO);
    const ahora = Date.now();
    await _crearRespaldo('previo-'+dateStr(getHoyReal())+'-'+ahora, JSON.stringify(_sinFotos(DB)));
    if(cambio()) return await _revisarImportacion(_impArchivo, _impNombre, AVISO);

    DB = prepararImportacion(DB, JSON.parse(_impArchivo)).db;
    aplicada = true;
    _impArchivo = null;
    repararFechasIngreso();
    _restaurarFotos();
    btn.textContent = 'Subiendo...';
    const ok = await saveAll();
    cerrarModal('modal-importar');
    renderSection(activeSection);
    if(ok) toast('Importación guardada en la nube','ok');
    else toast('Importación aplicada en este equipo. Falta subirla: no cierres el panel.','info');
    _limpiarRespaldos().then(_pintarRespaldos).catch(e=>console.warn('Limpieza de respaldos:', e.message));
  }catch(e){
    console.error('Importación:', e);
    toast(aplicada ? 'La importación se aplicó, pero algo falló al terminar: '+e.message
      : 'No se importó nada: no se pudo guardar la copia previa ('+e.message+')','err');
  }finally{
    _impAplicando = false;
    btn.disabled = false; btn.textContent = textoBtn;
  }
}
