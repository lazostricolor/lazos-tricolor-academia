/* ═══════════════════════════════════════════════════════════
   fotos.js
   Fotos de las alumnas en la nube
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   Cada foto es un documento academias/lazos-tricolor/fotos/{id de la alumna}
   con { foto: 'data:image/...', ts, h }. Va aparte del documento principal
   (límite de 1 MB) y la cubre la regla general: solo la administración.

   En el equipo hay dos lugares, con reglas distintas:
   - localStorage._fotos: fotos que AÚN NO se confirmaron en la nube. Una foto
     sale de aquí solo cuando la nube devuelve exactamente la misma.
   - IndexedDB 'lazos_fotos': copia de las que ya están en la nube, para no
     bajarlas cada vez. Se puede borrar sin perder nada.

   Si un equipo tiene una foto distinta y no se sabe cuál es la buena, la suya
   sube como '{id}~{h}' y se elige en Configuración.
═══════════════════════════════════════════════════════════ */

const FOTOS_URL = FB_URL.replace(/\/datos\/principal$/, '/fotos');
const _RE_FOTO = /^data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/;
const FOTO_MAX = 900000;          // caracteres; el documento admite 1 MB

let _fotosNube = {};              // { id: {f, h} } copia en memoria de IndexedDB
let _fotosSoloMemoria = {};       // pendientes que no cupieron en localStorage
let _fotosOtras = [];             // versiones distintas por elegir: [{doc, id, h, foto}]
let _fotosTotal = null;           // cuántas hay en la nube; null = aún no se sabe
let _fotosEnCurso = null, _fotosUltima = 0;

// Huella de 53 bits + largo: basta para saber si dos fotos son la misma
function huellaFoto(s){
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for(let i=0; i<s.length; i++){
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a>>>16), 2246822507) ^ Math.imul(b ^ (b>>>13), 3266489909);
  b = Math.imul(b ^ (b>>>16), 2246822507) ^ Math.imul(a ^ (a>>>13), 3266489909);
  return (4294967296 * (2097151 & b) + (a>>>0)).toString(36) + '-' + s.length.toString(36);
}

// Qué hacer con una foto pendiente frente a la que hay en la nube.
// ts = cuándo se eligió; 0 = foto anterior a este sistema, no se sabe.
function decidirFoto(pendiente, nube){
  if(!nube) return 'subir';
  if(nube.h === pendiente.h) return 'ya-esta';
  return pendiente.ts > nube.ts ? 'reemplazar' : 'guardar-aparte';
}

// Eliminada con "Quitar del archivo" (y no por importar un respaldo, que se puede deshacer)
function alumnaEliminada(db, id){
  id = String(id);
  const b = db._borrados || {};
  const esta = l => (l||[]).some(a=>a && String(a.id)===id);
  return ((b.alumnosRetirados||{})[id]||0) > 0 && esta(db.alumnosHistoricas)
    && !esta(db.alumnos) && !esta(db.alumnosRetirados);
}

// ── Pendientes (localStorage) ──
function _leerLS(k){ try{ return JSON.parse(localStorage.getItem(k)||'{}') || {}; }catch(e){ return {}; } }
function fotosPendientes(){ return Object.assign(_leerLS('_fotos'), _fotosSoloMemoria); }
function hayFotosPendientes(){ return Object.keys(fotosPendientes()).length > 0; }

function guardarFotoPendiente(id, foto, ts){
  const f = _leerLS('_fotos'), t = _leerLS('_fotos_ts');
  f[id] = foto; t[id] = ts;
  try{
    localStorage.setItem('_fotos_ts', JSON.stringify(t));
    localStorage.setItem('_fotos', JSON.stringify(f));
    delete _fotosSoloMemoria[id];
  }catch(e){
    _fotosSoloMemoria[id] = foto;
    console.warn('📷 La foto no cabe en localStorage; queda en memoria hasta subir');
  }
}
// Solo se quita si sigue siendo la misma: pudo cambiarse mientras subía
function _quitarPendiente(id, foto){
  const f = _leerLS('_fotos'), t = _leerLS('_fotos_ts');
  if(_fotosSoloMemoria[id] === foto) delete _fotosSoloMemoria[id];
  if(f[id] !== foto) return;
  delete f[id]; delete t[id];
  localStorage.setItem('_fotos', JSON.stringify(f));
  localStorage.setItem('_fotos_ts', JSON.stringify(t));
}

// ── Copia de lo que ya está en la nube (IndexedDB) ──
function _bdFotos(modo, accion){
  return new Promise((res, rej)=>{
    const ab = indexedDB.open('lazos_fotos', 1);
    ab.onupgradeneeded = ()=>ab.result.createObjectStore('fotos');
    ab.onerror = ()=>rej(ab.error);
    ab.onsuccess = ()=>{
      const bd = ab.result, tx = bd.transaction('fotos', modo), pedido = accion(tx.objectStore('fotos'));
      tx.oncomplete = ()=>{ bd.close(); res(pedido && pedido.result); };
      tx.onerror = tx.onabort = ()=>{ bd.close(); rej(tx.error); };
    };
  });
}
async function cargarFotosEquipo(){
  try{ (await _bdFotos('readonly', s=>s.getAll()) || []).forEach(x=>{ _fotosNube[x.id] = { f:x.f, h:x.h }; }); }
  catch(e){ console.warn('Copia de fotos no disponible:', e && e.message); }
}
function _recordarFoto(id, f, h){
  _fotosNube[id] = { f, h };
  // La ficha cambia a la vez: si no, la foto anterior parecería una sin subir
  todosLosAlumnos().forEach(a=>{ if(String(a.id)===String(id)) a.foto = f; });
  if(_sesionCerrada) return;
  _bdFotos('readwrite', s=>s.put({ id:String(id), f, h }, String(id))).catch(()=>{});
}
function _olvidarFoto(id){
  delete _fotosNube[id];
  todosLosAlumnos().forEach(a=>{ if(String(a.id)===String(id)) a.foto = null; });
  _bdFotos('readwrite', s=>s.delete(String(id))).catch(()=>{});
}
// Al cerrar sesión, con todo confirmado en la nube
async function borrarFotosEquipo(){
  if(hayFotosPendientes()) return;
  localStorage.removeItem('_fotos'); localStorage.removeItem('_fotos_ts');
  try{ await _bdFotos('readwrite', s=>s.clear()); }catch(e){ console.warn('Copia de fotos:', e && e.message); }
}

// Fotos que llegaron dentro de la ficha (bases viejas, un JSON importado) y no
// están en ningún otro lado: la siguiente fusión con la nube las borraría.
function _recogerFotosSueltas(){
  const p = fotosPendientes();
  todosLosAlumnos().forEach(a=>{
    if(a && a.foto && !p[a.id] && !(_fotosNube[a.id] && _fotosNube[a.id].f===a.foto)) guardarFotoPendiente(a.id, a.foto, 0);
  });
}
// Pone en cada ficha su foto: manda la pendiente (lo último elegido aquí)
function _restaurarFotos(){
  _recogerFotosSueltas();
  const p = fotosPendientes();
  todosLosAlumnos().forEach(a=>{
    if(!a) return;
    const f = p[a.id] || (_fotosNube[a.id] && _fotosNube[a.id].f);
    if(f) a.foto = f;
  });
}

// ── Nube ──
const _urlFoto = doc => FOTOS_URL+'/'+encodeURIComponent(doc);

async function _listarFotos(){
  const r = {};
  let pagina = '';
  do{
    const j = await _respaldoFetch(`${FOTOS_URL}?key=${FB_KEY}&pageSize=300&mask.fieldPaths=ts&mask.fieldPaths=h${pagina?'&pageToken='+encodeURIComponent(pagina):''}`);
    (j.documents||[]).forEach(d=>{
      r[decodeURIComponent(d.name.split('/').pop())] = { ts:Number(d.fields?.ts?.integerValue||0), h:d.fields?.h?.stringValue||'', version:d.updateTime };
    });
    pagina = j.nextPageToken || '';
  }while(pagina);
  return r;
}
async function _bajarFoto(doc){
  const j = await _respaldoFetch(`${_urlFoto(doc)}?key=${FB_KEY}`);
  const f = j.fields?.foto?.stringValue || '';
  if(!_RE_FOTO.test(f)) throw new Error('foto no válida en la nube');
  return f;
}
// Sube y compara lo que la nube dice haber guardado. version = la que se
// reemplaza; null = no debe existir (si otro equipo se adelantó, falla y se reintenta).
async function _subirFoto(doc, foto, h, ts, version){
  const cond = version ? 'currentDocument.updateTime='+encodeURIComponent(version) : 'currentDocument.exists=false';
  const j = await _respaldoFetch(`${_urlFoto(doc)}?key=${FB_KEY}&${cond}`, { method:'PATCH',
    body: JSON.stringify({ fields:{ foto:{ stringValue:foto }, h:{ stringValue:h }, ts:{ integerValue:String(ts) } } }) });
  if(j.fields?.foto?.stringValue !== foto) throw new Error('la nube no devolvió la misma foto');
}
// Las fotos viejas sin reducir pueden pasar del límite por documento
function _reducirFoto(foto){
  if(foto.length <= FOTO_MAX) return Promise.resolve(foto);
  return new Promise((res, rej)=>{
    const img = new Image();
    img.onerror = ()=>rej(new Error('la imagen no se puede leer'));
    img.onload = ()=>{
      for(const lado of [1200, 900, 600, 480]){
        const k = Math.min(1, lado/Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width*k); cv.height = Math.round(img.height*k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const r = cv.toDataURL('image/jpeg', 0.82);
        if(r.length <= FOTO_MAX) return res(r);
      }
      rej(new Error('la foto es demasiado grande'));
    };
    img.src = foto;
  });
}
async function _deACinco(lista, tarea){
  const cola = lista.slice();
  await Promise.all(Array.from({ length:5 }, async ()=>{ while(cola.length) await tarea(cola.shift()); }));
}

// Sube lo pendiente y baja lo que falte. Devuelve true si no quedó nada por subir.
function sincronizarFotos(){
  const previa = _fotosEnCurso || Promise.resolve();
  const esta = previa.catch(()=>{}).then(_sincronizarFotos);
  _fotosEnCurso = esta;
  const fin = ()=>{ if(_fotosEnCurso===esta) _fotosEnCurso = null; };
  esta.then(fin, fin);
  return esta;
}
async function _sincronizarFotos(){
  if(_sesionCerrada || !fbAuth.currentUser) return !hayFotosPendientes();
  _recogerFotosSueltas();
  const nube = await _listarFotos();
  const pend = fotosPendientes(), tss = _leerLS('_fotos_ts');
  let cambio = false;

  await _deACinco(Object.keys(pend), async id=>{
    const original = pend[id];
    try{
      if(alumnaEliminada(DB, id)){ _quitarPendiente(id, original); return; }
      if(!_RE_FOTO.test(original)) throw new Error('formato no reconocido');
      const foto = await _reducirFoto(original), h = huellaFoto(foto), ts = tss[id]||0;
      const que = decidirFoto({ h, ts }, nube[id]);
      if(que==='guardar-aparte'){
        const doc = id+'~'+h;
        if(!nube[doc]){ await _subirFoto(doc, foto, h, ts, null); nube[doc] = { ts, h }; }
      } else {
        if(que!=='ya-esta') await _subirFoto(id, foto, h, ts, nube[id] && nube[id].version);
        nube[id] = { ts, h };
        _recordarFoto(id, foto, h);
      }
      _quitarPendiente(id, original);
      cambio = true;
    }catch(e){ console.warn('📷 Foto pendiente ('+id+'):', e.message); }
  });

  // Alumnas eliminadas del archivo: su foto (y las versiones aparte) también se borra
  for(const doc of Object.keys(nube)){
    if(!alumnaEliminada(DB, doc.split('~')[0])) continue;
    await _respaldoFetch(`${_urlFoto(doc)}?key=${FB_KEY}`, { method:'DELETE' });
    delete nube[doc];
  }
  Object.keys(_fotosNube).forEach(id=>{ if(!nube[id]){ _olvidarFoto(id); cambio = true; } });

  const enPanel = new Set(todosLosAlumnos().map(a=>String(a.id)));
  await _deACinco(Object.keys(nube).filter(d=>enPanel.has(d) && !(_fotosNube[d] && _fotosNube[d].h===nube[d].h)), async id=>{
    try{ _recordarFoto(id, await _bajarFoto(id), nube[id].h); cambio = true; }
    catch(e){ console.warn('📷 No se pudo bajar la foto '+id+':', e.message); }
  });
  const otras = [];
  for(const doc of Object.keys(nube).filter(d=>d.includes('~') && enPanel.has(d.split('~')[0]))){
    const ya = _fotosOtras.find(o=>o.doc===doc);
    try{ otras.push(ya || { doc, id:doc.split('~')[0], h:nube[doc].h, foto:await _bajarFoto(doc) }); }
    catch(e){ console.warn('📷 '+doc+':', e.message); }
  }
  _fotosOtras = otras;
  _fotosTotal = Object.keys(nube).filter(d=>!d.includes('~')).length;
  _fotosUltima = Date.now();
  if(cambio){ _restaurarFotos(); renderSection(activeSection); }
  else if(activeSection==='config') renderFotosNube();
  return !hayFotosPendientes();
}

function iniciarFotos(){
  const intentar = ()=>sincronizarFotos().catch(e=>console.warn('📷 Fotos:', e.message));
  setTimeout(intentar, 2500);
  // Lo pendiente se reintenta cada 2 minutos; lo de otros equipos se busca cada 30
  setInterval(()=>{ if(hayFotosPendientes() || Date.now()-_fotosUltima > 30*60*1000) intentar(); }, 2*60*1000);
  window.addEventListener('online', ()=>{ if(hayFotosPendientes()) setTimeout(intentar, 2000); });
}

// Desde la ficha: queda en el equipo al instante y se avisa solo si no subió
async function registrarFotoNueva(id, foto){
  guardarFotoPendiente(id, foto, Date.now());
  let ok = false;
  try{ await sincronizarFotos(); ok = !fotosPendientes()[id]; }catch(e){ console.warn('📷 Fotos:', e.message); }
  if(!ok) toast('La foto quedó en este equipo y todavía no sube a la nube. Se reintentará sola.','info');
}

// ===================== TARJETA EN CONFIGURACIÓN =====================
function renderFotosNube(){
  const el = document.getElementById('fotos-nube');
  if(!el) return;
  const n = Object.keys(fotosPendientes()).length;
  const cara = (src, texto, boton)=>`<div style="text-align:center;font-size:12px;color:var(--muted)">
      <img src="${esc(src)}" alt="${esc(texto)}" style="width:96px;height:96px;object-fit:cover;border-radius:8px;display:block;margin:0 auto 6px">${esc(texto)}<br>${boton}</div>`;
  el.innerHTML = `
    <div>${_fotosTotal===null ? 'Consultando la nube...' : `<strong style="color:var(--text)">${_fotosTotal}</strong> en la nube`}${n?` · <strong style="color:var(--danger)">${n} por subir</strong>`:''}
      <button class="btn btn-ghost btn-sm" data-foto="sincronizar" style="margin-left:8px">Sincronizar ahora</button></div>
    ${_fotosOtras.length ? `<p style="margin:14px 0 8px;color:var(--text)"><strong>Hay alumnas con dos fotos distintas en equipos diferentes. Elige cuál queda.</strong></p>` : ''}
    ${_fotosOtras.map(o=>`<div style="display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--border)">
      <strong style="flex:1;min-width:140px;color:var(--text)">${esc(nombreAlumnaId(o.id))}</strong>
      ${_fotosNube[o.id] ? cara(_fotosNube[o.id].f, 'La que se ve hoy', `<button class="btn btn-ghost btn-sm" data-foto="dejar" data-doc="${esc(o.doc)}">Dejar esta</button>`) : ''}
      ${cara(o.foto, 'La otra', `<button class="btn btn-ghost btn-sm" data-foto="usar" data-doc="${esc(o.doc)}">Usar esta</button>`)}
    </div>`).join('')}`;
  el.onclick = async e=>{
    const b = e.target.closest('button[data-foto]');
    if(!b || b.disabled) return;
    b.disabled = true;
    try{
      const o = _fotosOtras.find(x=>x.doc===b.dataset.doc);
      if(o){
        if(b.dataset.foto==='usar'){
          guardarFotoPendiente(o.id, o.foto, Date.now());
          await sincronizarFotos();
          if(fotosPendientes()[o.id]) throw new Error('la foto elegida no subió');
        }
        await _respaldoFetch(`${_urlFoto(o.doc)}?key=${FB_KEY}`, { method:'DELETE' });
        _fotosOtras = _fotosOtras.filter(x=>x!==o);
      } else if(!await sincronizarFotos()) throw new Error('quedaron fotos por subir');
      toast('Fotos al día en la nube','ok');
    }catch(err){ toast('No se pudo completar: '+err.message,'err'); }
    renderFotosNube();
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { huellaFoto, decidirFoto, alumnaEliminada };
