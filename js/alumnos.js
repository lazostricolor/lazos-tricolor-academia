/* ═══════════════════════════════════════════════════════════
   alumnos.js
   Alumnas: CRUD, ficha, historial de pagos
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ===================== ALUMNAS =====================
let alumnasFotoTemp={};
let _fotoNueva=false;   // se eligió una foto en la ficha abierta
function renderAlumnos(){
  const mk=mesSec.alumnos;
  // Autocuración: si una alumna quedó a la vez en activas y en el archivo
  // (o repetida dentro del archivo), se corrige antes de pintar la tabla.
  if(typeof coherenciaAlumnas==='function' && coherenciaAlumnas(DB)){
    tsSeccion('alumnos'); tsSeccion('alumnosRetirados'); saveAll();
  }
  document.getElementById('alumnos-mes-label').textContent=mesLabel(mk);
  // Alumnas ACTIVAS del mes (nunca las del archivo) y, aparte, las que se
  // retiraron durante este mes: se muestran como referencia al final, pero
  // no cuentan como activas ni se pueden volver a retirar.
  const activasMes  = (DB.alumnos||[]).filter(a=>alumnaActivaEnMes(a,mk));
  const retiradasMes= (DB.alumnosRetirados||[]).filter(a=>alumnaActivaEnMes(a,mk));
  // Badge cumpleaños — extraer mes directamente del string YYYY-MM-DD
  const mesMkStr=mk.split('-')[1]; // "04" para abril
  const cumpleMes=activasMes.filter(a=>{
    if(!a.nacimiento||a.nacimiento.length<7) return false;
    return a.nacimiento.split('-')[1]===mesMkStr;
  });
  const bdayBadge=document.getElementById('badge-cumples');
  if(bdayBadge){
    bdayBadge.textContent='🎂 '+cumpleMes.length+' cumpleaños en '+mesLabel(mk);
    bdayBadge.style.display=cumpleMes.length>0?'inline-flex':'none';
  }
  const buscar=document.getElementById('alumnos-search')?.value.toLowerCase()||'';
  const cat=document.getElementById('alumnos-cat')?.value||'';
  const estado=document.getElementById('alumnos-estado')?.value||'';
  const todasActivas=activasMes;
  let lista=todasActivas.filter(a=>{
    if(buscar&&!a.nombre.toLowerCase().includes(buscar)) return false;
    if(cat&&a.categoria!==cat) return false;
    if(estado==='pagado'&&!estadoMes(a,mk).pagado) return false;
    if(estado==='pendiente'&&estadoMes(a,mk).pagado) return false;
    return true;
  });

  // ── Resumen por categoría y género ──
  const CATS_R=catsEnUso(todasActivas);
  // resumen[cat] = {F, M, S} (S = sin género definido)
  const resumen={}; CATS_R.forEach(c=>resumen[c]={F:0,M:0,S:0});
  let totF=0,totM=0,totS=0;
  todasActivas.forEach(a=>{
    if(!resumen[a.categoria]) return;
    const g=a.genero==='M'?'M':a.genero==='F'?'F':'S';
    resumen[a.categoria][g]++;
    if(g==='F')totF++; else if(g==='M')totM++; else totS++;
  });
  const totalR=todasActivas.length;
  const resWrap=document.getElementById('alumnos-resumen');
  if(resWrap){
    let cardsHTML=CATS_R.map(c=>{
      const r=resumen[c]; const tot=r.F+r.M+r.S;
      return `<div style="flex:1;min-width:150px;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px 16px;border-left:4px solid ${catColor(c)}">
        <div style="font-size:12px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">${esc(catNombre(c))}</div>
        <div style="font-size:26px;font-weight:800;line-height:1;margin-bottom:8px">${tot}</div>
        <div style="display:flex;gap:12px;font-size:12px">
          <span style="color:#d6006a;font-weight:600">♀ ${r.F}</span>
          <span style="color:#0077b6;font-weight:600">♂ ${r.M}</span>
          ${r.S?`<span style="color:var(--text2)">? ${r.S}</span>`:''}
        </div>
      </div>`;
    }).join('');
    const totalCard=`<div style="flex:1;min-width:150px;background:linear-gradient(135deg,var(--primary),#5a76f5);color:#fff;border-radius:12px;padding:14px 16px">
        <div style="font-size:12px;font-weight:700;opacity:.85;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Total activas</div>
        <div style="font-size:26px;font-weight:800;line-height:1;margin-bottom:8px">${totalR}</div>
        <div style="display:flex;gap:12px;font-size:12px">
          <span style="font-weight:600">♀ ${totF}</span>
          <span style="font-weight:600">♂ ${totM}</span>
          ${totS?`<span style="opacity:.8">? ${totS}</span>`:''}
        </div>
      </div>`;
    resWrap.innerHTML=`<div style="display:flex;gap:12px;flex-wrap:wrap">${cardsHTML}${totalCard}</div>`;
  }

  // ── Gráfico de distribución por categoría ──
  const dist={}; CATS_R.forEach(c=>dist[c]=0);
  todasActivas.forEach(a=>{ if(dist[a.categoria]!==undefined) dist[a.categoria]++; });
  const pagadasCnt=todasActivas.filter(a=>estadoMes(a,mk).pagado).length;
  const pendCnt=todasActivas.length-pagadasCnt;
  const chartWrap=document.getElementById('alumnos-charts');
  if(chartWrap){
    // Destruir charts previos
    ['ch-alumnos-cat','ch-alumnos-pagos'].forEach(id=>{
      const el=document.getElementById(id);
      if(el&&el._ch){el._ch.destroy();el._ch=null;}
    });
    chartWrap.innerHTML=`
      <div class="chart-card" style="flex:1;min-width:220px">
        <h4>Distribución por categoría</h4>
        <canvas id="ch-alumnos-cat" style="max-height:180px"></canvas>
      </div>
      <div class="chart-card" style="flex:1;min-width:220px">
        <h4>Estado de pagos del mes</h4>
        <canvas id="ch-alumnos-pagos" style="max-height:180px"></canvas>
      </div>`;
    setTimeout(()=>{
      const tc='#8a92a6';
      const elC=document.getElementById('ch-alumnos-cat');
      if(elC) elC._ch=new Chart(elC,{type:'doughnut',
        data:{labels:CATS_R.map(catNombre),datasets:[{data:CATS_R.map(c=>dist[c]),
          backgroundColor:CATS_R.map(c=>catRgba(c,.75)),borderWidth:2,borderColor:'#fff'}]},
        options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:tc,font:{size:11},boxWidth:12,padding:8}}}}
      });
      const elP=document.getElementById('ch-alumnos-pagos');
      if(elP) elP._ch=new Chart(elP,{type:'doughnut',
        data:{labels:['Pagadas','Pendientes'],datasets:[{data:[pagadasCnt,pendCnt],
          backgroundColor:['rgba(26,160,83,.8)','rgba(176,16,32,.6)'],borderWidth:2,borderColor:'#fff'}]},
        options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:tc,font:{size:11},boxWidth:12,padding:8}}}}
      });
    },80);
  }

  const container=document.getElementById('alumnos-list');
  if(vistaAlumnosAgrupada){
    let html=`<div style="display:grid;grid-template-columns:1fr;gap:16px">`;
    catsEnUso(lista).forEach(c=>{
      const grupo=lista.filter(a=>a.categoria===c);
      if(!grupo.length) return;
      html+=`<div class="table-card">
        <div class="table-card-header" style="border-left:3px solid ${catColor(c)}"><h3>${esc(catNombre(c))} <span style="color:var(--muted);font-weight:400">(${grupo.length})</span></h3></div>
        ${tablaAlumnas(grupo,mk)}
      </div>`;
    });
    html+='</div>';
    container.innerHTML=html+bloqueRetiradasMes(retiradasMes,mk);
  } else {
    container.innerHTML=`<div class="table-card">${tablaAlumnas(lista,mk)}</div>`+bloqueRetiradasMes(retiradasMes,mk);
  }
}
// Tarjeta informativa: alumnas que se retiraron durante el mes que se está viendo.
// Solo lectura — ya están en el Archivo, por eso no llevan el botón "Retirar".
function bloqueRetiradasMes(retiradas,mk){
  if(!retiradas||!retiradas.length) return '';
  return `<div class="table-card" style="margin-top:16px;opacity:.85">
    <div class="table-card-header" style="border-left:3px solid var(--muted)">
      <h3>🚪 Retiradas <span style="color:var(--muted);font-weight:400">— estuvieron activas en ${mesLabel(mk)} (${retiradas.length})</span></h3>
    </div>
    ${tablaAlumnas(retiradas,mk,true)}
    <div style="padding:10px 16px;font-size:12px;color:var(--muted)">
      Ya no cuentan como activas. Se listan aquí solo por el registro del mes; para reactivarlas ve a <strong>Archivo</strong>.
    </div>
  </div>`;
}
function tablaAlumnas(lista,mk,soloLectura){
  const hoy=getHoyReal();
  const esPasado=mk<mesKey(hoy);
  return`<table>
    <thead><tr><th>Alumna</th><th>Categoría</th><th>F. Ingreso</th><th>Mensualidad</th><th>Estado</th><th>Acciones</th></tr></thead>
    <tbody>${lista.map(a=>{
      const e=estadoMes(a,mk), b=badgeMes(e);
      const vencido=!e.pagado&&(esPasado||(hoy.getDate()>15&&mk===mesKey(hoy)));
      return`<tr>
        <td><div style="display:flex;align-items:center;gap:8px;cursor:pointer" onclick="verFichaAlumna(${a.id})">
          <div class="avatar">${a.foto?`<img src="${a.foto}">`:''}${!a.foto?iniciales(a.nombre):''}</div>
          <div>
            <div style="font-weight:600">${esc(a.nombre)} ${(()=>{if(!a.nacimiento||a.nacimiento.length<7)return'';return a.nacimiento.split('-')[1]===mk.split('-')[1]?'🎂':'';})()}</div>
            <div style="font-size:11px;color:var(--muted)">${a.familiar?'👨‍👩‍👧 Familiar':''}${(()=>{if(!a.nacimiento||a.nacimiento.length<7)return'';if(a.nacimiento.split('-')[1]!==mk.split('-')[1])return'';const partes=a.nacimiento.split('-');const dia=parseInt(partes[2]);const mesNom=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][parseInt(partes[1])-1];return(a.familiar?' · ':'')+'🎂 '+dia+' '+mesNom;})()}</div>
          </div>
        </div></td>
        <td>${catBadge(a.categoria)}</td>
        <td style="font-size:12px;color:var(--muted)">${a.fechaIngreso||'—'}</td>
        <td>${formatCOP(e.valor)}</td>
        <td><span class="badge ${b.clase}">${vencido?'<span class="led-red"></span>':''}${b.texto}</span>${soloLectura&&a.fechaRetiro?`<div style="font-size:11px;color:var(--muted);margin-top:4px">🚪 Retirada ${a.fechaRetiro}</div>`:''}</td>
        <td>
          <div style="display:flex;gap:4px">
            ${soloLectura?'':`<button class="btn btn-ghost btn-sm btn-icon" title="Editar" onclick="abrirModalAlumna(${a.id})">✏️<span class="solo-movil"> Editar</span></button>`}
            ${soloLectura?'':a.fichaActualizada?`<span class="btn btn-ghost btn-sm btn-icon" title="Ficha 2027 actualizada el ${esc(a.fichaActualizada)}" style="cursor:default;color:var(--success)">📋<span class="solo-movil"> Ficha al día</span></span>`:`<button class="btn btn-wa btn-sm btn-icon" title="${a.reinscToken?'Reenviar':'Enviar'} enlace de reinscripción por WhatsApp" onclick="enviarReinscripcion(${a.id})">${a.reinscToken?'⏳':'📲'}<span class="solo-movil"> ${a.reinscToken?'Reenviar ficha':'Enviar ficha'}</span></button>`}
            <button class="btn btn-ghost btn-sm btn-icon" title="Historial pagos" onclick="verHistorialPagos(${a.id})">💰<span class="solo-movil"> Pagos</span></button>
            ${soloLectura?'':`<button class="btn btn-danger btn-sm btn-icon" title="Retirar" onclick="retirarAlumna(${a.id})">🚪<span class="solo-movil"> Retirar</span></button>`}
          </div>
        </td>
      </tr>`;
    }).join('')||'<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px">Sin alumnas en este período</td></tr>'}
    </tbody>
  </table>`;
}
function toggleVistaAlumnos(){
  vistaAlumnosAgrupada=!vistaAlumnosAgrupada;
  document.getElementById('vista-label').textContent=vistaAlumnosAgrupada?'Vista Lista':'Vista Agrupada';
  renderAlumnos();
}
function verFichaAlumna(id){
  abrirModalAlumna(id);
}
function calcEdad(){
  const nac=document.getElementById('a-nacimiento').value;
  if(!nac) return;
  const n=new Date(nac), h=getHoyReal();
  let y=h.getFullYear()-n.getFullYear(), m=h.getMonth()-n.getMonth();
  if(m<0){y--;m+=12;}
  document.getElementById('edad-display').textContent=`🎂 Edad: ${y} años, ${m} meses`;
}
function calcAntiguedad(){
  const fi=document.getElementById('a-fechaIngreso').value;
  if(!fi){document.getElementById('antiguedad-display').textContent='—';return;}
  const n=new Date(fi), h=getHoyReal();
  let y=h.getFullYear()-n.getFullYear(), m=h.getMonth()-n.getMonth();
  if(m<0){y--;m+=12;}
  document.getElementById('antiguedad-display').textContent=`🎓 ${y} año${y!==1?'s':''}, ${m} mes${m!==1?'es':''} en la academia`;
}
// La foto se reduce a 480 px y JPEG antes de guardarla: el original de un
// celular pesa 4-10 MB en base64 y llenaba la cuota de localStorage (~5 MB),
// lo que dejaba el panel sin poder guardar.
function cargarFoto(input){
  const f=input.files[0];
  if(!f)return;
  if(f.size>12*1024*1024){ toast('La foto pesa más de 12 MB. Elige otra.','err'); input.value=''; return; }
  const url=URL.createObjectURL(f);
  const img=new Image();
  img.onload=()=>{
    const MAX=480, k=Math.min(1, MAX/Math.max(img.width, img.height));
    const cv=document.createElement('canvas');
    cv.width=Math.round(img.width*k); cv.height=Math.round(img.height*k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    fotoTemp=cv.toDataURL('image/jpeg', 0.72); _fotoNueva=true;
    const prev=document.getElementById('foto-preview');
    prev.innerHTML=`<img src="${fotoTemp}" style="width:100%;height:100%;object-fit:cover">`;
  };
  img.onerror=()=>{
    URL.revokeObjectURL(url);
    toast('No se pudo leer la imagen (¿formato HEIC del iPhone?). Usa JPG o PNG.','err');
    input.value='';
  };
  img.src=url;
}
let _preinscExtra=null;   // datos extra de una preinscripción mientras se convierte en alumna
function abrirModalAlumna(id=null){
  editAlumnaId=id;
  fotoTemp=null; _fotoNueva=false;
  document.getElementById('modal-alumna-title').textContent=id?'Editar Alumna':'Nueva Alumna';
  const campos=['nombre','nacimiento','categoria','genero','fechaIngreso','direccion','barrio','pantalon','camiseta','calzado','peso','estatura','experiencia','repNombre','parentesco','correo','telefono','conocio','emergenciaNombre','emergenciaTel'];
  _preinscExtra=null;
  if(id){
    // También permite abrir la ficha de una alumna del archivo (antes no hacía nada)
    const a=DB.alumnos.find(x=>String(x.id)===String(id))
          ||(DB.alumnosRetirados||[]).find(x=>String(x.id)===String(id));
    if(!a)return;
    document.getElementById('a-categoria').innerHTML=catOptions(a.categoria);
    document.getElementById('a-ficha-extra').innerHTML=htmlFichaEditable(a);
    campos.forEach(c=>{ const el=document.getElementById('a-'+c); if(el) el.value=a[c]||''; });
    document.getElementById('a-familiar').checked=!!a.familiar;
    const prev=document.getElementById('foto-preview');
    if(a.foto){ fotoTemp=a.foto; prev.innerHTML=`<img src="${a.foto}" style="width:100%;height:100%;object-fit:cover">`; }
    else { prev.innerHTML='👤'; fotoTemp=null; }
    calcEdad(); calcAntiguedad();
  } else {
    campos.forEach(c=>{ const el=document.getElementById('a-'+c); if(el) el.value=''; });
    document.getElementById('a-categoria').innerHTML=catOptions('');
    document.getElementById('a-categoria').value=CATS[0];
    document.getElementById('a-ficha-extra').innerHTML=htmlFichaEditable({});
    document.getElementById('a-genero').value='F';
    document.getElementById('a-fechaIngreso').value=dateStr(getHoyReal());
    document.getElementById('a-familiar').checked=false;
    document.getElementById('foto-preview').innerHTML='👤';
    const edadEl=document.getElementById('edad-display');
    if(edadEl) edadEl.textContent='';
    const antEl=document.getElementById('antiguedad-display');
    if(antEl) antEl.textContent='—';
    calcAntiguedad();
  }
  abrirModal('modal-alumna');
}
async function guardarAlumna(){
  const nombre=document.getElementById('a-nombre').value.trim();
  if(!nombre){toast('El nombre es obligatorio','err');return;}
  const fiRaw=document.getElementById('a-fechaIngreso').value.trim();
  const fi=fiRaw||dateStr(getHoyReal());
  const datos={
    nombre,
    nacimiento:document.getElementById('a-nacimiento').value,
    categoria:document.getElementById('a-categoria').value,
    genero:document.getElementById('a-genero').value,
    fechaIngreso:fi,
    direccion:document.getElementById('a-direccion').value,
    barrio:document.getElementById('a-barrio').value,
    pantalon:document.getElementById('a-pantalon').value,
    camiseta:document.getElementById('a-camiseta').value,
    calzado:document.getElementById('a-calzado').value,
    peso:document.getElementById('a-peso').value,
    estatura:document.getElementById('a-estatura').value,
    experiencia:document.getElementById('a-experiencia').value,
    repNombre:document.getElementById('a-repNombre').value,
    parentesco:document.getElementById('a-parentesco').value,
    emergenciaNombre:document.getElementById('a-emergenciaNombre').value,
    emergenciaTel:document.getElementById('a-emergenciaTel').value,
    correo:document.getElementById('a-correo').value,
    telefono:document.getElementById('a-telefono').value,
    conocio:document.getElementById('a-conocio').value,
    familiar:document.getElementById('a-familiar').checked,
    foto:fotoTemp||null
  };
  const fotoElegida=_fotoNueva ? fotoTemp : null;
  let idGuardada=editAlumnaId;
  // Sin foto nueva no se toca la que tiene: pudo llegar otra de la nube con la ficha abierta
  if(editAlumnaId && !fotoElegida) delete datos.foto;
  Object.assign(datos, leerFichaEditable());   // salud, bienestar, otros y encuesta (reinscripcion.js)
  if(editAlumnaId){
    const idx=DB.alumnos.findIndex(x=>String(x.id)===String(editAlumnaId));
    if(idx>=0){
      DB.alumnos[idx]={...DB.alumnos[idx],...datos,_editTs:Date.now()};
    } else {
      // La alumna está en el archivo: se edita allí, sin revivirla como activa
      const iR=(DB.alumnosRetirados||[]).findIndex(x=>String(x.id)===String(editAlumnaId));
      if(iR>=0){
        DB.alumnosRetirados[iR]={...DB.alumnosRetirados[iR],...datos,_editTs:Date.now()};
        tsSeccion('alumnosRetirados');
      }
    }
  } else {
    // Si viene de una preinscripción, se guarda también lo que no está en el formulario
    // del panel (salud, encuesta, autorizaciones, motivo, comentarios)
    const nuevo={id:nuevoIdNumerico(),...(_preinscExtra||{}),...datos,_editTs:Date.now()};
    _preinscExtra=null;
    DB.alumnos.push(nuevo);
    idGuardada=nuevo.id;
  }
  tsSeccion('alumnos');
  cerrarModal('modal-alumna');
  renderAlumnos();

  if(fotoElegida) registrarFotoNueva(idGuardada, fotoElegida);

  // Guardar con confirmación visual
  const ok = await saveAll();
  if(ok){
    toast(editAlumnaId?'✅ Alumna actualizada y guardada en Firebase':'✅ Alumna registrada y guardada en Firebase','ok');
  } else {
    toast('⚠️ Alumna registrada localmente — reintentando sincronizar...','info');
  }
}
async function retirarAlumna(id){
  if(!confirm2('¿Retirar esta alumna? Se moverá al archivo.')) return;
  const alumna=DB.alumnos.find(x=>String(x.id)===String(id));
  const yaEnArchivo=(DB.alumnosRetirados||[]).find(x=>String(x.id)===String(id));
  if(!alumna&&!yaEnArchivo) return;
  const ahora=Date.now();
  const hoy=dateStr(getHoyReal());

  if(!DB.alumnosRetirados) DB.alumnosRetirados=[];
  if(yaEnArchivo){
    // Ya estaba en el archivo (quedó duplicada): NO se crea otra copia
    yaEnArchivo.fechaRetiro=yaEnArchivo.fechaRetiro||hoy;
    yaEnArchivo._movTs=ahora;
  } else {
    DB.alumnosRetirados.push({...alumna,fechaRetiro:hoy,_movTs:ahora});
  }
  // Quitar TODAS sus copias de las activas (antes se quitaba solo la primera)
  DB.alumnos=DB.alumnos.filter(x=>String(x.id)!==String(id));

  // Sellos de tiempo: sin esto la sincronización con Firebase la devolvía a activas
  tsSeccion('alumnos');
  tsSeccion('alumnosRetirados');

  renderAlumnos();
  const ok=await saveAll();
  toast(ok?'🚪 Alumna retirada y guardada en Firebase'
          :'⚠️ Alumna retirada localmente — reintentando sincronizar...', ok?'ok':'info');
}
function verHistorialPagos(id){
  const a=DB.alumnos.find(x=>x.id===id)||DB.alumnosRetirados.find(x=>x.id===id);
  if(!a) return;
  document.getElementById('modal-hist-title').textContent=`Pagos — ${a.nombre}`;
  // Meses marcados y también los cubiertos con abonos, que no dejan registro en DB.pagos
  const conAbono=[...new Set(ecListarAbonos(id).map(x=>x.fecha.substring(0,4)))]
    .flatMap(y=>ecCalcularEstado(id,y).meses.filter(m=>m.aplicaciones.length).map(m=>m.mk));
  const mks=[...new Set(Object.keys(DB.pagos[id]||{}).concat(conAbono))].sort().reverse();
  let html='';
  if(!mks.length){ html='<p style="color:var(--muted);text-align:center">Sin registros de pago</p>'; }
  else {
    html=mks.map(mk=>{
      const e=estadoMes(a,mk), b=badgeMes(e);
      return`<div class="hist-item">
        <div><div style="font-weight:600">${mesLabel(mk)}</div><div style="font-size:11px;color:var(--muted)">${e.beca?'½ Beca aplicada':''} ${a.familiar?'· Familiar':''}</div></div>
        <div style="text-align:right">
          <div style="font-weight:700">${formatCOP(e.valor)}</div>
          <span class="badge ${b.clase}">${b.texto}</span>
          ${e.fechaPago?`<div style="font-size:10px;color:var(--muted)">${e.fechaPago}</div>`:''}
        </div>
      </div>`;
    }).join('');
  }
  document.getElementById('modal-hist-body').innerHTML=html;
  document.getElementById('modal-hist-pie').innerHTML='';
  abrirModal('modal-hist-pagos');
}
