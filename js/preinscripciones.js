/* ═══════════════════════════════════════════════════════════
   preinscripciones.js
   Preinscripciones recibidas del formulario web
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ===================== PREINSCRIPCIONES =====================
const FB_PREINSC_URL = FB_BASE + '/inscripciones';
let _preinscripciones = [];

async function cargarPreinscripciones() {
  try {
    setSyncStatus('syncing');
    const r = await fetch(`${FB_PREINSC_URL}?key=${FB_KEY}&pageSize=200`, { headers: await fbHeaders() });
    if (!r.ok) throw new Error('Error cargando preinscripciones');
    const j = await r.json();
    _preinscripciones = (j.documents || []).map(doc => {
      const f = doc.fields || {};
      // Viene de un formulario PÚBLICO: se quitan < y > para que nada con
      // forma de HTML llegue a DB.alumnos al "Convertir en alumna" (los otros
      // módulos pintan nombres sin escapar). Además se escapa al pintar.
      const get = k => String(f[k]?.stringValue || '').replace(/[<>]/g, '');
      return {
        _id:             doc.name,
        nombre:          get('nombre_estudiante'),
        fecha_nacimiento:get('fecha_nacimiento'),
        edad:            get('edad'),
        categoria:       get('categoria'),
        experiencia:     get('experiencia'),
        acudiente:       get('acudiente'),
        telefono:        get('telefono'),
        correo:          get('correo'),
        direccion:       get('direccion'),
        barrio:          get('barrio'),
        conocio:         get('conocio'),
        pantalon:        get('pantalon'),
        camiseta:        get('camiseta'),
        calzado:         get('calzado'),
        peso:            get('peso'),
        estatura:        get('estatura'),
        genero:          get('genero'),
        parentesco:      get('parentesco'),
        emergencia_nombre:   get('emergencia_nombre'),
        emergencia_telefono: get('emergencia_telefono'),
        motivo:          get('motivo'),
        comentarios:     get('comentarios'),
        _raw:            fsDoc(f),   // ficha completa (incluye salud, encuesta y autorizaciones)
        fecha_envio:     get('fecha_envio'),
        estado:          get('estado') || 'pendiente',
        timestamp:       get('timestamp')
      };
    }).sort((a,b) => Number(b.timestamp||0) - Number(a.timestamp||0));
    setSyncStatus('ok');
    renderPreinscripciones();
    // Actualizar badge en sidebar
    const pend = _preinscripciones.filter(p=>p.estado==='pendiente').length;
    const badge = document.getElementById('badge-preinsc');
    if(badge){ badge.textContent=pend; badge.style.display=pend>0?'inline':'none'; }
  } catch(e) {
    setSyncStatus('error');
    toast('Error cargando preinscripciones: '+e.message, 'err');
  }
}

function renderPreinscripciones() {
  const filtro = document.getElementById('preinsc-filtro')?.value || '';
  const lista = filtro ? _preinscripciones.filter(p => p.estado === filtro) : _preinscripciones;

  const pendientes = _preinscripciones.filter(p => p.estado === 'pendiente').length;
  const aprobadas  = _preinscripciones.filter(p => p.estado === 'aprobada').length;
  const rechazadas = _preinscripciones.filter(p => p.estado === 'rechazada').length;

  document.getElementById('preinsc-stats').innerHTML = `
    <div class="stat-card">
      <div class="stat-icon-wrap" style="background:rgba(244,169,22,.12)">⏳</div>
      <div class="stat-body"><div class="stat-label">Pendientes</div><div class="stat-val" style="color:var(--warning)">${pendientes}</div></div>
    </div>
    <div class="stat-card">
      <div class="stat-icon-wrap" style="background:rgba(26,160,83,.12)">✅</div>
      <div class="stat-body"><div class="stat-label">Aprobadas</div><div class="stat-val" style="color:var(--success)">${aprobadas}</div></div>
    </div>
    <div class="stat-card">
      <div class="stat-icon-wrap" style="background:rgba(192,50,33,.12)">❌</div>
      <div class="stat-body"><div class="stat-label">Rechazadas</div><div class="stat-val" style="color:var(--danger)">${rechazadas}</div></div>
    </div>
  `;

  if (!lista.length) {
    document.getElementById('preinsc-tabla').innerHTML = `<p style="text-align:center;color:var(--text2);padding:40px">Sin preinscripciones${filtro?' en este estado':''}</p>`;
    return;
  }

  const estadoBadge = e => e==='aprobada'
    ? '<span class="badge badge-paid">✅ Aprobada</span>'
    : e==='rechazada'
    ? '<span class="badge badge-unpaid">❌ Rechazada</span>'
    : '<span class="badge badge-partial">⏳ Pendiente</span>';

  const tabla = document.getElementById('preinsc-tabla');
  tabla.innerHTML = `
    <table>
      <thead><tr>
        <th>Nombre</th><th>Edad</th><th>Categoría</th><th>Teléfono</th>
        <th>Barrio</th><th>Acudiente</th><th>Fecha</th><th>Estado</th><th>Acciones</th>
      </tr></thead>
      <tbody>
        ${lista.map((p, i) => `<tr>
          <td>
            <div style="font-weight:600">${esc(p.nombre)}</div>
            ${p.fecha_nacimiento?`<div style="font-size:11px;color:var(--text2)">${esc(p.fecha_nacimiento)}</div>`:''}
          </td>
          <td>${p.edad?esc(p.edad)+' años':'—'}</td>
          <td><span class="badge badge-inf" style="font-size:10px">${esc(p.categoria?catNombre(p.categoria):'—')}</span></td>
          <td>
            <a href="https://wa.me/57${p.telefono.replace(/\D/g,'')}" target="_blank"
               style="color:var(--success);font-weight:600;text-decoration:none">📲 ${esc(p.telefono)}</a>
          </td>
          <td style="font-size:12px">${esc(p.barrio||'—')}</td>
          <td style="font-size:12px">${esc(p.acudiente||'—')}</td>
          <td style="font-size:11px;color:var(--text2)">${esc(p.fecha_envio||'—')}</td>
          <td>${estadoBadge(p.estado)}</td>
          <td>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              <button class="btn btn-ghost btn-sm btn-icon" title="Ver detalles" data-accion="ver" data-idx="${i}">👁️<span class="solo-movil"> Ver ficha</span></button>
              ${p.estado==='pendiente'?`
                <button class="btn btn-primary btn-sm" data-accion="aprobar" data-idx="${i}" title="Aprobar">✅<span class="solo-movil"> Aprobar</span></button>
                <button class="btn btn-danger btn-sm" data-accion="rechazar" data-idx="${i}" title="Rechazar">❌<span class="solo-movil"> Rechazar</span></button>
              `:''}
              ${p.estado==='aprobada'?`
                <button class="btn btn-primary btn-sm" data-accion="convertir" data-idx="${i}" title="Inscribir como nueva alumna">🎓 Nueva</button>
                <button class="btn btn-ghost btn-sm" data-accion="actualizar" data-idx="${i}" title="Actualizar alumna ya registrada">🔄 Actualizar</button>
              `:''}
              <button class="btn btn-ghost btn-sm btn-icon" data-accion="eliminar" data-idx="${i}" title="Eliminar definitivamente" style="color:var(--danger)">🗑️<span class="solo-movil"> Eliminar</span></button>
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>
  `;
  // Un solo manejador para todos los botones (regla de oro 5: nada de ids
  // interpolados en onclick). Se reasigna en cada render: onclick no se acumula.
  tabla.onclick = e => {
    const btn = e.target.closest('button[data-accion]');
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    const p = lista[idx];
    if (!p) return;
    const acciones = {
      ver:        () => verDetallePreinsc(idx),
      aprobar:    () => cambiarEstadoPreinsc(p._id, 'aprobada'),
      rechazar:   () => cambiarEstadoPreinsc(p._id, 'rechazada'),
      convertir:  () => convertirAAlumna(idx),
      actualizar: () => actualizarAlumnaExistente(idx),
      eliminar:   () => eliminarPreinscripcion(p._id)
    };
    acciones[btn.dataset.accion]?.();
  };
}

async function eliminarPreinscripcion(docId) {
  if (!confirm('¿Eliminar esta preinscripción definitivamente? Esta acción no se puede deshacer.')) return;
  try {
    const url = `https://firestore.googleapis.com/v1/${docId}?key=${FB_KEY}`;
    const r = await fetch(url, { method: 'DELETE', headers: await fbHeaders() });
    if (!r.ok) {
      const errBody = await r.json().catch(()=>({}));
      throw new Error(errBody?.error?.message || 'Error eliminando');
    }
    _preinscripciones = _preinscripciones.filter(x => x._id !== docId);
    renderPreinscripciones();
    toast('🗑️ Preinscripción eliminada');
  } catch(e) {
    toast('Error: ' + e.message, 'err');
  }
}

async function cambiarEstadoPreinsc(docId, nuevoEstado) {
  try {
    // docId viene como ruta completa de Firestore: projects/.../documents/inscripciones/XXXX
    // Construir URL correcta para la REST API
    const url = `https://firestore.googleapis.com/v1/${docId}?key=${FB_KEY}&updateMask.fieldPaths=estado`;
    const r = await fetch(url, {
      method: 'PATCH',
      headers: await fbHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify({fields:{estado:{stringValue:nuevoEstado}}})
    });
    if (!r.ok) {
      const errBody = await r.json();
      throw new Error(errBody?.error?.message || 'Error actualizando estado');
    }
    // Actualizar local
    const p = _preinscripciones.find(x => x._id === docId);
    if (p) p.estado = nuevoEstado;
    renderPreinscripciones();
    toast(nuevoEstado === 'aprobada' ? '✅ Preinscripción aprobada' : '❌ Preinscripción rechazada');
    return true;
  } catch(e) {
    toast('Error: '+e.message, 'err');
    return false;
  }
}

function verDetallePreinsc(idx) {
  const lista = document.getElementById('preinsc-filtro')?.value
    ? _preinscripciones.filter(p => p.estado === document.getElementById('preinsc-filtro').value)
    : _preinscripciones;
  const p = lista[idx];
  if (!p) return;

  // Usar modal de historial pagos como detalle (reutilizar)
  document.getElementById('modal-hist-title').textContent = '📋 ' + p.nombre;
  document.getElementById('modal-hist-body').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px">
      ${[
        ['Fecha nac.', p.fecha_nacimiento||'—'],
        ['Edad', p.edad?p.edad+' años':'—'],
        ['Categoría', p.categoria?catNombre(p.categoria):'—'],
        ['Experiencia', p.experiencia||'—'],
        ['Teléfono', p.telefono],
        ['Correo', p.correo||'—'],
        ['Dirección', p.direccion||'—'],
        ['Barrio', p.barrio||'—'],
        ['Acudiente', (p.acudiente||'—')+(p.parentesco?' ('+p.parentesco+')':'')],
        ['Género', p.genero==='F'?'Femenino':p.genero==='M'?'Masculino':'—'],
        ['Emergencia', p.emergencia_nombre?(p.emergencia_nombre+' · '+p.emergencia_telefono):'—'],
        ['Cómo nos conoció', p.conocio||'—'],
        ['Pantalón', p.pantalon||'—'],
        ['Camiseta', p.camiseta||'—'],
        ['Calzado', p.calzado||'—'],
        ['Peso', p.peso?p.peso+' kg':'—'],
        ['Estatura', p.estatura?p.estatura+' cm':'—'],
        ['Enviado', p.fecha_envio||'—'],
      ].map(([k,v])=>`
        <div style="background:var(--card2);border-radius:8px;padding:10px">
          <div style="font-size:10px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:3px">${k}</div>
          <div style="font-size:13px;font-weight:600">${esc(v)}</div>
        </div>
      `).join('')}
    </div>
    ${htmlFichaExtra(fichaDesdeRespuesta(p._raw)).replace(/<button[\s\S]*?<\/button>/,'')}
        <div style="margin-top:14px;display:flex;gap:8px">
      <a href="https://wa.me/57${p.telefono.replace(/\D/g,'')}" target="_blank" class="btn btn-wa btn-sm">📲 WhatsApp</a>
      ${p.correo?`<a href="mailto:${esc(p.correo)}" class="btn btn-ghost btn-sm">✉️ Email</a>`:''}
    </div>
  `;
  _pieDetallePreinsc(p);
  abrirModal('modal-hist-pagos');
}

// Botones fijos al pie de la ficha: decidir ahí mismo, sin volver a la lista.
// Al aprobar, la ventana sigue abierta y ofrece el paso que sigue: inscribirla.
function _pieDetallePreinsc(p) {
  const pie = document.getElementById('modal-hist-pie');
  const boton = (accion, clase, texto) => `<button class="btn ${clase}" data-accion="${accion}">${texto}</button>`;
  pie.innerHTML = p.estado === 'pendiente'
    ? boton('rechazada', 'btn-danger', '❌ Rechazar') + boton('aprobada', 'btn-primary', '✅ Aprobar')
    : p.estado === 'aprobada'
    ? boton('actualizar', 'btn-ghost', '🔄 Actualizar alumna') + boton('convertir', 'btn-primary', '🎓 Inscribir')
    : '';
  // El índice se busca de nuevo: con un filtro puesto, la lista cambia al aprobar
  const indice = () => {
    const filtro = document.getElementById('preinsc-filtro')?.value || '';
    return (filtro ? _preinscripciones.filter(x => x.estado === filtro) : _preinscripciones).indexOf(p);
  };
  pie.onclick = async e => {
    const accion = e.target.closest('button[data-accion]')?.dataset.accion;
    if (!accion) return;
    if (accion === 'convertir')  return convertirAAlumna(indice(), p);
    if (accion === 'actualizar') return actualizarAlumnaExistente(indice(), p);
    pie.querySelectorAll('button').forEach(b => { b.disabled = true; });
    const ok = await cambiarEstadoPreinsc(p._id, accion);
    // Mientras respondía la nube pudieron cerrar esta ficha o abrir otra
    if (!pie.contains(e.target)) return;
    if (ok && accion === 'rechazada') cerrarModal('modal-hist-pagos');
    else _pieDetallePreinsc(_preinscripciones.find(x => x._id === p._id) || p);
  };
}

function actualizarAlumnaExistente(idx, deFicha) {
  const lista = document.getElementById('preinsc-filtro')?.value
    ? _preinscripciones.filter(p => p.estado === document.getElementById('preinsc-filtro').value)
    : _preinscripciones;
  const p = deFicha || lista[idx];
  if (!p) return;

  // Crear selector de alumnas existentes
  const opciones = DB.alumnos.map(a =>
    `<option value="${esc(a.id)}">${esc(a.nombre)} (${esc(catNombre(a.categoria))})</option>`
  ).join('');

  if(!opciones){ toast('No hay alumnas registradas aún','info'); return; }

  document.getElementById('modal-hist-title').textContent = '🔄 Actualizar datos de alumna existente';
  document.getElementById('modal-hist-body').innerHTML = `
    <p style="font-size:13px;color:var(--text2);margin-bottom:16px">
      Selecciona la alumna cuyo perfil quieres actualizar con los datos de <strong>${esc(p.nombre)}</strong>.
      Solo se actualizarán los campos que llegaron en la preinscripción.
    </p>
    <div class="form-group" style="margin-bottom:20px">
      <label>Alumna a actualizar</label>
      <select id="sel-alumna-actualizar" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:14px">
        ${opciones}
      </select>
    </div>
    <div style="background:var(--card2);border-radius:8px;padding:12px;font-size:12px;color:var(--text2);margin-bottom:16px">
      <strong style="color:var(--text)">Campos que se actualizarán:</strong><br>
      Todos los datos que llegaron en la ficha (contacto, acudiente, emergencia, tallas, salud, encuesta y autorizaciones).
      No se tocan la categoría, la foto, los pagos ni las asistencias.
    </div>
  `;
  const pie = document.getElementById('modal-hist-pie');
  pie.onclick = null;
  pie.innerHTML = `
      <button class="btn btn-ghost" onclick="cerrarModal('modal-hist-pagos')">Cancelar</button>
      <button class="btn btn-primary" id="btn-confirmar-actualizar">🔄 Actualizar alumna</button>`;
  document.getElementById('btn-confirmar-actualizar').onclick = () => confirmarActualizarAlumna(p);
  abrirModal('modal-hist-pagos');
}

function confirmarActualizarAlumna(p) {
  const alumnaId = parseInt(document.getElementById('sel-alumna-actualizar').value);
  const alumna = DB.alumnos.find(a => a.id === alumnaId);
  if (!alumna || !p) return;

  if(!confirm('¿Actualizar los datos de '+alumna.nombre+' con la información de la preinscripción?')) return;

  // Actualizar solo campos que llegaron en la preinscripción (no sobreescribir foto ni id ni pagos)
  const cambios = fichaDesdeRespuesta(p._raw); delete cambios.nombre;
  Object.assign(alumna, cambios, { _editTs: Date.now() });
  if(p.fecha_nacimiento) alumna.nacimiento = p.fecha_nacimiento;
  if(p.telefono)   alumna.telefono   = p.telefono;
  if(p.correo)     alumna.correo     = p.correo;
  if(p.direccion)  alumna.direccion  = p.direccion;
  if(p.barrio)     alumna.barrio     = p.barrio;
  if(p.acudiente)  alumna.repNombre  = p.acudiente;
  if(p.conocio)    alumna.conocio    = p.conocio;
  if(p.pantalon)   alumna.pantalon   = p.pantalon;
  if(p.camiseta)   alumna.camiseta   = p.camiseta;
  if(p.calzado)    alumna.calzado    = p.calzado;
  if(p.peso)       alumna.peso       = p.peso;
  if(p.estatura)   alumna.estatura   = p.estatura;
  if(p.experiencia) alumna.experiencia = p.experiencia;

  // Marcar preinscripción como procesada
  cambiarEstadoPreinsc(p._id, 'aprobada');

  cerrarModal('modal-hist-pagos');
  tsSeccion('alumnos');
  saveAll();
  toast('✅ Datos de '+alumna.nombre+' actualizados correctamente');
}

function convertirAAlumna(idx, deFicha) {
  // idx viene de la lista renderizada (filtrada o completa según filtro activo)
  const filtro = document.getElementById('preinsc-filtro')?.value || '';
  const listaActual = filtro ? _preinscripciones.filter(p=>p.estado===filtro) : _preinscripciones;
  const p = deFicha || listaActual[idx] || _preinscripciones[idx];
  if (!p) return;
  if (!confirm('¿Convertir a ' + p.nombre + ' en alumna activa?')) return;

  // Pre-llenar modal de nueva alumna con los datos de la preinscripción
  editAlumnaId = null;
  fotoTemp = null;
  document.getElementById('modal-alumna-title').textContent = 'Nueva Alumna — desde preinscripción';
  document.getElementById('a-nombre').value   = p.nombre;
  document.getElementById('a-nacimiento').value = p.fecha_nacimiento||'';
  document.getElementById('a-categoria').innerHTML = catOptions('');
  document.getElementById('a-categoria').value  = CATS.includes(p.categoria)?p.categoria:CATS[0];
  document.getElementById('a-telefono').value   = p.telefono;
  document.getElementById('a-correo').value     = p.correo;
  document.getElementById('a-direccion').value  = p.direccion||'';
  document.getElementById('a-barrio').value     = p.barrio||p.municipio||'';
  document.getElementById('a-conocio').value    = p.conocio||'';
  document.getElementById('a-pantalon').value   = p.pantalon||'';
  document.getElementById('a-camiseta').value   = p.camiseta||'';
  document.getElementById('a-calzado').value    = p.calzado||'';
  document.getElementById('a-peso').value       = p.peso||'';
  document.getElementById('a-estatura').value   = p.estatura||'';
  document.getElementById('a-experiencia').value= p.experiencia==='Sí'?'Sí':'No';
  document.getElementById('a-repNombre').value  = p.acudiente;
  document.getElementById('a-parentesco').value = p.parentesco||'';
  document.getElementById('a-emergenciaNombre').value = p.emergencia_nombre||'';
  document.getElementById('a-emergenciaTel').value    = p.emergencia_telefono||'';
  if(p.genero==='F'||p.genero==='M') document.getElementById('a-genero').value = p.genero;
  const extra = fichaDesdeRespuesta(p._raw);
  _preinscExtra = { salud:extra.salud, encuesta:extra.encuesta, autorizaciones:extra.autorizaciones,
                    motivo:extra.motivo, comentarios:extra.comentarios,
                    fichaActualizada: p.fecha_envio || dateStr(getHoyReal()) };
  Object.keys(_preinscExtra).forEach(k=>{ if(_preinscExtra[k]==null) delete _preinscExtra[k]; });
  document.getElementById('a-ficha-extra').innerHTML = htmlFichaEditable(_preinscExtra);
  document.getElementById('a-fechaIngreso').value = dateStr(getHoyReal());
  document.getElementById('a-familiar').checked = false;
  document.getElementById('foto-preview').innerHTML = '👤';
  document.getElementById('edad-display').textContent = '';
  calcAntiguedad();

  cerrarModal('modal-hist-pagos');
  abrirModal('modal-alumna');
}
