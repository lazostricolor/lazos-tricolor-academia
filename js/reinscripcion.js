/* ═══════════════════════════════════════════════════════════
   reinscripcion.js
   Reinscripción 2027: cada alumna recibe por WhatsApp un enlace
   personal a inscripcion.html con su ficha ya llena. Lo que la
   familia envía se aplica solo a la ficha (sin duplicar alumnas,
   sin tocar pagos ni asistencias) y el enlace deja de funcionar.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

const FB_REINSC_URL = 'https://firestore.googleapis.com/v1/projects/lazos-tricolor-academia/databases/(default)/documents/reinscripciones';
let _reinscFiltro = 'todas';

function _reinscToken(){
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function urlInscripcion(token){
  const u = new URL('inscripcion.html', location.href);
  u.search = ''; u.hash = token ? 'r=' + token : '';
  return u.toString();
}
function _waNumero(tel){
  let d = String(tel||'').replace(/\D/g,'');
  if (d.length === 10 && d[0] === '3') d = '57' + d;
  return d.length >= 11 ? d : '';
}
function estadoReinsc(a){
  if (a.fichaActualizada) return 'actualizada';
  if (a.reinscToken) return 'enviada';
  return 'sin-enviar';
}

// ── 📲 Enviar (o reenviar) el enlace personal ──
async function enviarReinscripcion(id){
  const a = DB.alumnos.find(x => String(x.id) === String(id));
  if (!a) return;
  const num = _waNumero(a.telefono);
  // Se abre la ventana ya (antes del await) para que el celular no la bloquee
  const win = num ? window.open('', '_blank') : null;
  let token = a.reinscToken;
  try {
    if (!token) {
      token = _reinscToken();
      const fields = {
        alumnaId: fsEnc(String(a.id)),
        nombre:   fsEnc(a.nombre || ''),
        prefill:  fsEnc(fichaPrefill(a)),
        estado:   fsEnc('pendiente'),
        creado:   fsEnc(Date.now())
      };
      const r = await fetch(`${FB_REINSC_URL}/${token}?key=${FB_KEY}&currentDocument.exists=false`, {
        method: 'PATCH', headers: { ...(await fbHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields })
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      Object.assign(a, { reinscToken: token, reinscEnviado: dateStr(getHoyReal()), _editTs: Date.now() });
      tsSeccion('alumnos');
      saveAll();
    }
  } catch (e) {
    if (win) win.close();
    toast('No se pudo crear el enlace: ' + e.message + '. Revisa que las reglas de Firebase estén publicadas.', 'err');
    return;
  }
  const link = urlInscripcion(token);
  const quien = (a.repNombre || '').split(' ')[0];
  const msg = `Hola${quien ? ' ' + quien : ''} 👋 En la Academia de Danzas Lazos Tricolor estamos actualizando la ficha de inscripción 2027 de *${a.nombre}*.\n\n`
    + `Por favor revisa los datos, corrige lo que haya cambiado y completa lo que falte (toma unos 5 minutos):\n${link}\n\n`
    + `El enlace es personal y funciona una sola vez. ¡Gracias! 💃🎭`;
  if (win) {
    win.location.href = `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  } else {
    _copiarTexto(msg, a.telefono ? '📋 Teléfono no válido: el mensaje con el enlace quedó copiado' : '📋 Sin teléfono: el mensaje con el enlace quedó copiado');
  }
  if (document.getElementById('modal-reinsc')?.classList.contains('show')) renderReinscripcion();
  renderAlumnos();
}

function copiarEnlaceNuevas(){
  _copiarTexto(urlInscripcion(null), '📋 Enlace de inscripción copiado');   // _copiarTexto: rifas.js
}

// ── Traer las fichas enviadas y aplicarlas a cada alumna ──
// Después de guardar en Firebase se borra el documento: la información de
// salud queda solo en la base principal (privada de la academia).
let _reinscSincronizando = false;
async function sincronizarReinscripciones(silencioso){
  if (_reinscSincronizando) return 0;
  _reinscSincronizando = true;
  try {
    const r = await fetch(`${FB_REINSC_URL}?key=${FB_KEY}&pageSize=300`, { headers: await fbHeaders() });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const enviadas = (j.documents || []).map(d => ({ name: d.name, token: d.name.split('/').pop(), ...fsDoc(d.fields) }))
      .filter(d => d.estado === 'enviada');
    if (!enviadas.length) return 0;
    const aplicadas = [];
    enviadas.forEach(d => {
      const a = DB.alumnos.find(x => String(x.id) === String(d.alumnaId))
             || (DB.alumnosRetirados || []).find(x => String(x.id) === String(d.alumnaId));
      if (!a) return;
      const cambios = fichaDesdeRespuesta(d.respuesta);
      const fecha = d.enviadoEn ? dateStr(new Date(d.enviadoEn)) : dateStr(getHoyReal());
      Object.assign(a, cambios, { fichaActualizada: fecha, reinscToken: null, _editTs: Date.now() });
      aplicadas.push(d);
    });
    if (!aplicadas.length) return 0;
    tsSeccion('alumnos'); tsSeccion('alumnosRetirados');
    const ok = await saveAll();
    if (ok) {
      const h = await fbHeaders();
      await Promise.all(aplicadas.map(d => fetch(`https://firestore.googleapis.com/v1/${d.name}?key=${FB_KEY}`, { method: 'DELETE', headers: h }).catch(() => null)));
    }
    if (typeof renderAlumnos === 'function') renderAlumnos();
    if (document.getElementById('modal-reinsc')?.classList.contains('show')) renderReinscripcion();
    toast(`📋 ${aplicadas.length} ficha${aplicadas.length > 1 ? 's' : ''} actualizada${aplicadas.length > 1 ? 's' : ''} por las familias`, 'ok');
    return aplicadas.length;
  } catch (e) {
    if (!silencioso) toast('No se pudieron traer las fichas: ' + e.message, 'err');
    return 0;
  } finally { _reinscSincronizando = false; }
}

// ── Vista: quién ya actualizó y quién falta ──
function abrirReinscripcion(){
  _reinscFiltro = 'todas';
  renderReinscripcion();
  abrirModal('modal-reinsc');
  sincronizarReinscripciones(true);
}
function filtrarReinsc(f){ _reinscFiltro = f; renderReinscripcion(); }

function renderReinscripcion(){
  const body = document.getElementById('reinsc-body');
  if (!body) return;
  const lista = DB.alumnos.slice().sort((x, y) => (x.nombre || '').localeCompare(y.nombre || ''));
  const cuenta = { actualizada: 0, enviada: 0, 'sin-enviar': 0 };
  lista.forEach(a => cuenta[estadoReinsc(a)]++);
  const total = lista.length || 1;
  const pct = Math.round(cuenta.actualizada / total * 100);
  const q = (document.getElementById('reinsc-buscar')?.value || '').toLowerCase();
  const filas = lista.filter(a => (_reinscFiltro === 'todas' || estadoReinsc(a) === _reinscFiltro)
                                && (!q || (a.nombre || '').toLowerCase().includes(q)));
  const chip = (f, txt, n) => `<button class="btn btn-sm ${_reinscFiltro === f ? 'btn-primary' : 'btn-ghost'}" onclick="filtrarReinsc('${f}')">${txt} <b>${n}</b></button>`;
  const etiqueta = a => {
    const e = estadoReinsc(a);
    if (e === 'actualizada') return `<span class="badge badge-paid">✓ Actualizada ${esc(a.fichaActualizada)}</span>`;
    if (e === 'enviada') return `<span class="badge" style="background:rgba(244,169,22,.14);color:#a86b00">⏳ Enlace enviado ${esc(a.reinscEnviado || '')}</span>`;
    return `<span class="badge" style="background:var(--card2);color:var(--text2)">Sin enviar</span>`;
  };
  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
      <div style="font-size:14px;font-weight:700">${cuenta.actualizada} de ${lista.length} fichas actualizadas</div>
      <button class="btn btn-ghost btn-sm" onclick="copiarEnlaceNuevas()" title="Para alumnas nuevas y para la página web">🔗 Copiar enlace para nuevas</button>
    </div>
    <div style="height:10px;background:var(--card2);border-radius:99px;overflow:hidden;margin-bottom:16px">
      <div style="height:100%;width:${pct}%;background:var(--success);border-radius:99px"></div>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
      ${chip('todas', 'Todas', lista.length)}${chip('sin-enviar', 'Sin enviar', cuenta['sin-enviar'])}${chip('enviada', '⏳ Esperando', cuenta.enviada)}${chip('actualizada', '✓ Actualizadas', cuenta.actualizada)}
    </div>
    <input type="text" class="search-input" id="reinsc-buscar" placeholder="🔍 Buscar alumna..." value="${esc(q)}" oninput="renderReinscripcion()" style="width:100%;margin-bottom:12px">
    <div class="table-card" style="margin:0"><table>
      <thead><tr><th>Alumna</th><th>Categoría</th><th>Estado</th><th></th></tr></thead>
      <tbody>${filas.map(a => {
        const e = estadoReinsc(a);
        const btn = e === 'actualizada'
          ? `<button class="btn btn-ghost btn-sm" onclick="nuevoEnlaceReinsc(${a.id})" title="Si la familia necesita corregir algo">↻ Nuevo enlace</button>`
          : `<button class="btn btn-wa btn-sm" onclick="enviarReinscripcion(${a.id})">📲 ${e === 'enviada' ? 'Reenviar' : 'Enviar'}</button>`;
        return `<tr><td style="font-weight:600">${esc(a.nombre)}<div style="font-size:11px;color:var(--muted)">${esc(a.repNombre || '')}${a.telefono ? ' · ' + esc(a.telefono) : ' · <span style="color:var(--danger)">sin teléfono</span>'}</div></td>
          <td>${catBadge(a.categoria)}</td><td>${etiqueta(a)}</td><td style="text-align:right">${btn}</td></tr>`;
      }).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px">Nada en esta lista</td></tr>'}</tbody>
    </table></div>`;
  const inp = document.getElementById('reinsc-buscar');
  if (q && inp) { inp.focus(); inp.setSelectionRange(q.length, q.length); }
}

// Para corregir una ficha ya actualizada: se genera otro enlace de una sola vez
function nuevoEnlaceReinsc(id){
  const a = DB.alumnos.find(x => String(x.id) === String(id));
  if (!a || !confirm2('¿Enviar a ' + a.nombre + ' un enlace nuevo para corregir su ficha?')) return;
  Object.assign(a, { fichaActualizada: null, reinscToken: null, _editTs: Date.now() });
  tsSeccion('alumnos');
  enviarReinscripcion(id);
}

// ── Bloque de solo lectura en la ficha: salud, bienestar, encuesta, autorizaciones ──
function htmlFichaExtra(a){
  if (!a) return '';
  const s = a.salud || {}, en = a.encuesta || {}, au = a.autorizaciones;
  const fila = (k, v) => v ? `<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px dashed var(--border);font-size:13px"><span style="color:var(--text2)">${esc(k)}</span><b style="text-align:right">${esc(v)}</b></div>` : '';
  const sn = (k, kc) => s[k] ? s[k] + (s[k] === 'Sí' && s[kc] ? ' — ' + s[kc] : '') : '';
  const salud = fila('EPS', s.eps ? s.eps + (s.eps_cual ? ' — ' + s.eps_cual : '') + (s.regimen ? ' (' + s.regimen + ')' : '') : '')
    + fila('Alergia a medicamentos', sn('alergia', 'alergia_cual'))
    + fila('Fracturas', sn('fractura', 'fractura_cual'))
    + fila('Operaciones', sn('operado', 'operado_cual'));
  const mental = fila('Medicamento último año', sn('medicamento', 'medicamento_cual'))
    + fila('Psicólogo / psiquiatra último año', s.psicologo || '')
    + fila('Para acompañarlo mejor', s.acompanar || '');
  const encuesta = FICHA_ENCUESTA.map(([k, t]) => fila(t, en[k] || '')).join('') + fila('Condición o comentario', en.condicion || '');
  const otros = fila('Motivo', a.motivo || '') + fila('Comentarios', a.comentarios || '');
  const caja = (titulo, contenido, privado) => contenido ? `<div style="background:${privado ? 'rgba(122,79,208,.07)' : 'var(--card2)'};border-radius:10px;padding:10px 14px;margin-bottom:10px">
      <div style="font-size:11px;font-weight:700;color:${privado ? '#7a4fd0' : 'var(--muted)'};text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">${titulo}</div>${contenido}</div>` : '';
  const cuerpo = caja('🩺 Salud · confidencial', salud, true) + caja('💜 Bienestar emocional · confidencial', mental, true)
    + caja('🚌 Encuesta de participación', encuesta) + caja('📝 Otros', otros);
  const estado = a.fichaActualizada
    ? `✓ Ficha 2027 actualizada por la familia el ${esc(a.fichaActualizada)}`
    : (a.reinscToken ? `⏳ Enlace enviado el ${esc(a.reinscEnviado || '')}, esperando respuesta` : 'Ficha 2027 sin actualizar');
  const auts = au ? ` · Autorizó: datos ${au.datos ? '✓' : '✗'}, veracidad ${au.veraz ? '✓' : '✗'}, salud ${au.salud ? '✓' : '—'}` : '';
  return `<div style="margin-bottom:20px;padding-bottom:20px;border-bottom:1px solid var(--border)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
      <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:1px">📋 Ficha llenada por la familia</div>
      ${DB.alumnos.some(x => String(x.id) === String(a.id)) ? `<button type="button" class="btn btn-wa btn-sm" onclick="${a.fichaActualizada ? 'nuevoEnlaceReinsc' : 'enviarReinscripcion'}(${a.id})">📲 ${a.fichaActualizada ? 'Pedir corrección' : (a.reinscToken ? 'Reenviar enlace' : 'Enviar enlace')}</button>` : ''}
    </div>
    <div style="font-size:12px;color:var(--text2);margin-bottom:10px">${estado}${auts}</div>
    ${cuerpo || '<div style="font-size:12px;color:var(--muted)">Aún sin información de salud ni encuesta.</div>'}
  </div>`;
}

// ── Ficha del panel: salud, bienestar, otros y encuesta EDITABLES (mismas preguntas
//    que el formulario de inscripción) + estado de la ficha y autorizaciones ──
function htmlFichaEditable(a){
  a = a || {};
  const s = a.salud || {}, en = a.encuesta || {}, au = a.autorizaciones;
  const H = 'font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:14px';
  const SEC = 'margin-bottom:20px;padding-bottom:20px;border-bottom:1px solid var(--border)';
  const opciones = (lista, v) => ['', ...lista].map(o => `<option value="${esc(o)}"${o === (v || '') ? ' selected' : ''}>${o || '—'}</option>`).join('');
  const campo = ([k, txt, tipo], v, full) => {
    let ctl;
    if (tipo === 'sn') ctl = `<select id="af-${k}">${opciones(['Sí', 'No'], v)}</select>`;
    else if (tipo === 'regimen') ctl = `<select id="af-${k}">${opciones(['Contributivo', 'Subsidiado', 'Especial'], v)}</select>`;
    else if (tipo === 'sd') ctl = `<select id="af-${k}">${opciones(['Sí', 'No', 'Depende'], v)}</select>`;
    else if (tipo === 'area') ctl = `<textarea id="af-${k}" rows="2">${esc(v || '')}</textarea>`;
    else ctl = `<input type="text" id="af-${k}" value="${esc(v || '')}">`;
    return `<div class="form-group"${full ? ' style="grid-column:1/-1"' : ''}><label>${esc(txt)}</label>${ctl}</div>`;
  };
  const salud = FICHA_SALUD.map(c => campo(c, s[c[0]])).join('');
  const mental = FICHA_SALUD_MENTAL.map(c => campo(c[0] === 'acompanar' ? [c[0], c[1], 'area'] : c, s[c[0]], c[0] === 'acompanar')).join('');
  const encuesta = FICHA_ENCUESTA.map(([k, t]) => campo([k, t, 'sd'], en[k])).join('')
    + campo(['condicion', '¿Alguna condición o comentario?', 'area'], en.condicion, true);
  const enDB = a.id != null && DB.alumnos.some(x => String(x.id) === String(a.id));
  const estado = a.fichaActualizada
    ? `✓ Ficha 2027 actualizada por la familia el ${esc(a.fichaActualizada)}`
    : (a.reinscToken ? `⏳ Enlace enviado el ${esc(a.reinscEnviado || '')}, esperando respuesta` : 'Ficha 2027 sin actualizar por la familia');
  const auts = au
    ? `Autorizó el ${esc(au.fecha || '')}: tratamiento de datos ${au.datos ? '✓' : '✗'} · información correcta ${au.veraz ? '✓' : '✗'} · datos de salud ${au.salud ? '✓' : '—'}`
    : 'Sin autorizaciones firmadas todavía: llegan cuando la familia envía el formulario.';
  return `
    <div style="${SEC}">
      <div style="${H}">🩺 Salud <span style="text-transform:none;letter-spacing:0;font-weight:600;color:#7a4fd0">· confidencial</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">${salud}</div>
    </div>
    <div style="${SEC}">
      <div style="${H}">💜 Bienestar emocional <span style="text-transform:none;letter-spacing:0;font-weight:600;color:#7a4fd0">· confidencial</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">${mental}</div>
    </div>
    <div style="${SEC}">
      <div style="${H}">📝 Otros</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
        ${campo(['motivo', '¿Por qué quiere estudiar danza con nosotros?', 'area'], a.motivo)}
        ${campo(['comentarios', 'Comentarios', 'area'], a.comentarios)}
      </div>
    </div>
    <div style="${SEC}">
      <div style="${H}">🚌 Encuesta para los papás · ¿Dejaría participar a su hijo(a) en…?</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">${encuesta}</div>
    </div>
    <div style="${SEC}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <div style="${H};margin:0">✍️ Ficha 2027 y autorizaciones</div>
        ${enDB ? `<button type="button" class="btn btn-wa btn-sm" onclick="${a.fichaActualizada ? 'nuevoEnlaceReinsc' : 'enviarReinscripcion'}(${a.id})">📲 ${a.fichaActualizada ? 'Pedir corrección' : (a.reinscToken ? 'Reenviar enlace' : 'Enviar enlace')}</button>` : ''}
      </div>
      <div style="font-size:12px;color:var(--text2);line-height:1.7">${estado}<br>${auts}</div>
    </div>`;
}

// Lee lo editable de la ficha para guardarAlumna(). Un grupo vacío queda en null.
function leerFichaEditable(){
  const v = k => { const el = document.getElementById('af-' + k); return el ? el.value.trim() : ''; };
  if (!document.getElementById('af-eps')) return {};
  const mapa = claves => { const o = {}; claves.forEach(k => { if (v(k)) o[k] = v(k); }); return Object.keys(o).length ? o : null; };
  return {
    salud: mapa(FICHA_SALUD.concat(FICHA_SALUD_MENTAL).map(c => c[0])),
    encuesta: mapa(FICHA_ENCUESTA.map(c => c[0]).concat(['condicion'])),
    motivo: v('motivo'),
    comentarios: v('comentarios')
  };
}
