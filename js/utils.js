/* ═══════════════════════════════════════════════════════════
   utils.js
   Helpers: fechas, formato, modales, reloj, toast
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ===================== HELPERS =====================
function mesKey(date){
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
}
function mesLabel(mk){
  if(!mk) return '—';
  const [y,m]=mk.split('-');
  const meses=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  return meses[parseInt(m)-1]+' '+y;
}
// Suma delta meses a un string "YYYY-MM" y devuelve otro "YYYY-MM"
function sumarMes(mk,delta){
  let [y,m]=mk.split('-').map(Number);
  m+=delta;
  while(m>12){m-=12;y++;}
  while(m<1){m+=12;y--;}
  return y+'-'+String(m).padStart(2,'0');
}
function getMesHoy(){
  return mesKey(getHoyReal());
}
function getHoyReal(){
  return new Date(fechaActual.getTime()+(Date.now()-_clockBase));
}
function alumnaActivaEnMes(alumna,mk){
  if(!mk||mk<'2024-04') return false;
  let fi=alumna.fechaIngreso||'';
  if(!fi||fi==='undefined'||fi==='null'){
    // Sin fecha conocida: usar mes actual local como fallback
    const n=new Date();
    fi=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
  } else {
    fi=fi.trim().substring(0,7);
  }
  if(fi>mk) return false;                         // aún no había ingresado
  // Si tiene fecha de retiro, solo cuenta hasta el mes de retiro (inclusive)
  if(alumna.fechaRetiro){
    const fr=String(alumna.fechaRetiro).trim().substring(0,7);
    if(fr && mk>fr) return false;                 // el mes es posterior al retiro
  }
  return true;
}
// Tarifa vigente en el mes mk ('YYYY-MM'): la última de TARIFAS cuyo `desde` ya llegó.
function tarifaDeMes(mk){
  const orden=[...TARIFAS].sort((x,y)=>x.desde<y.desde?-1:x.desde>y.desde?1:0);
  let t=orden[0];
  orden.forEach(x=>{ if(x.desde<=mk) t=x; });
  return t;
}
function calcMensualidad(alumna,mk){
  const mes=parseInt(mk.split('-')[1]);
  const esMedio=mes===1||mes===12;
  const t=tarifaDeMes(mk);
  if(alumna.familiar) return esMedio?t.medioFamiliar:t.familiar;
  return esMedio?t.medio:t.base;
}
// Lo que vale el mes para esa alumna, con la media beca si la tiene.
// Única regla de beca del panel: los abonos y saldos salen de estadoMes().
function valorMensualidad(alumna,mk){
  const base=calcMensualidad(alumna,mk), beca=!!getPago(alumna.id,mk).beca;
  return { base, beca, valor: beca?Math.floor(base/2):base };
}
function getAlumnasMes(mk){
  // Activas + retiradas que estuvieron activas en ese mes (hasta su fecha de retiro).
  // Así los meses viejos conservan su lista real, y los meses posteriores al retiro no las muestran.
  const activas = DB.alumnos.filter(a=>alumnaActivaEnMes(a,mk));
  const retiradasEseMes = (DB.alumnosRetirados||[]).filter(a=>alumnaActivaEnMes(a,mk));
  return activas.concat(retiradasEseMes);
}
// Incluye activas Y retiradas — para registros históricos como presentaciones
function todosLosAlumnos(){ return [...(DB.alumnos||[]),...(DB.alumnosRetirados||[])]; }

// Busca una alumna por id en activas O retiradas (para historial que no se pierde)
function alumnaPorId(id){
  return (DB.alumnos||[]).find(a=>String(a.id)===String(id))
      || (DB.alumnosRetirados||[]).find(a=>String(a.id)===String(id))
      || (DB.alumnosHistoricas||[]).find(a=>String(a.id)===String(id))
      || null;
}
// Nombre de una alumna por id, con respaldo a un nombre guardado como texto
function nombreAlumnaId(id, nombreGuardado){
  const a = alumnaPorId(id);
  if(a) return a.nombre + (a.fechaRetiro?' (retirada)':'');
  return nombreGuardado || 'Alumna eliminada';
}

function formatCOP(n){ return '$'+n.toLocaleString('es-CO'); }
function iniciales(n){ return n.split(' ').slice(0,2).map(p=>p[0]).join('').toUpperCase(); }
// ── Categorías (configuradas en state.js → CATEGORIAS) ──
function catInfo(id){
  return CATEGORIAS.find(c=>c.id===id) || {id:id||'', nombre:id||'Sin categoría', sub:'', color:'#8a92a6', dias:[], activa:false};
}
function catNombre(id){ return catInfo(id).nombre; }
function catColor(id){ return catInfo(id).color; }
function catRgba(id,a){
  const h=catColor(id).replace('#','');
  return 'rgba('+parseInt(h.substr(0,2),16)+','+parseInt(h.substr(2,2),16)+','+parseInt(h.substr(4,2),16)+','+a+')';
}
// Categorías a mostrar para una lista de alumnas: las activas, más cualquier
// otra (dormida o antigua) que todavía tenga alguna alumna, para no perderla de vista.
function catsEnUso(lista){
  const enUso=new Set((lista||[]).map(a=>a&&a.categoria).filter(Boolean));
  const ids=CATEGORIAS.filter(c=>c.activa||enUso.has(c.id)).map(c=>c.id);
  enUso.forEach(x=>{ if(!ids.includes(x)) ids.push(x); });
  return ids;
}
// <option> de categorías. actual: la que tiene la alumna (si está dormida, igual aparece).
function catOptions(actual, opts){
  opts=opts||{};
  let lista=CATEGORIAS.filter(c=>c.activa || opts.todas || c.id===actual);
  if(actual && !lista.some(c=>c.id===actual)) lista=lista.concat([catInfo(actual)]);
  return (opts.vacia?'<option value="">'+esc(opts.vacia)+'</option>':'')
    + lista.map(c=>'<option value="'+esc(c.id)+'"'+(c.id===actual?' selected':'')+'>'
      +esc(c.nombre+(c.sub?' ('+c.sub+')':'')+(c.activa?'':' · dormida'))+'</option>').join('');
}
// Llena todos los <select data-cats="…"> del panel con las categorías.
// data-cats="vacia:Texto" agrega una primera opción vacía (para filtros).
function llenarSelectsCategorias(){
  document.querySelectorAll('select[data-cats]').forEach(sel=>{
    const v=sel.value, cfg=sel.getAttribute('data-cats')||'';
    const vacia=cfg.indexOf('vacia:')===0?cfg.slice(6):'';
    sel.innerHTML=catOptions(v,{vacia:vacia, todas:sel.hasAttribute('data-cats-todas')});
    if(v) sel.value=v;
  });
}
function catBadge(c){
  return `<span class="badge" style="background:${catRgba(c,.1)};color:${catColor(c)}">${esc(catNombre(c))}</span>`;
}
function getPago(id,mk){ return (DB.pagos[id]&&DB.pagos[id][mk])||{pagado:false,beca:false,fechaPago:null}; }
function setPago(id,mk,data){
  if(!DB.pagos[id]) DB.pagos[id]={};
  DB.pagos[id][mk]=data;
}
function getDiasSemana(ofs){
  const d=getHoyReal();
  const day=d.getDay();
  const lunes=new Date(d);
  lunes.setDate(d.getDate()-(day===0?6:day-1));
  lunes.setDate(lunes.getDate()+ofs*7);
  const dias=[];
  for(let i=0;i<7;i++){
    const dd=new Date(lunes);
    dd.setDate(lunes.getDate()+i);
    dias.push(dd);
  }
  return dias;
}
function semKey(ofs){
  const dias=getDiasSemana(ofs);
  return dateStr(dias[0])+'_'+dateStr(dias[6]);
}
// Fecha LOCAL (Colombia) en formato YYYY-MM-DD.
// Antes usaba toISOString(), que es UTC: después de las 7 p. m. guardaba
// pagos y asistencias con la fecha de MAÑANA.
function dateStr(d){
  const p = n => String(n).padStart(2,'0');
  return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
}
// Copia de la base SIN fotos (activas y retiradas): es lo que se sube a
// Firestore y se guarda en los snapshots. Antes solo se quitaban las de
// alumnas activas; al retirar una alumna su foto viajaba a la nube y
// engordaba el documento, que tiene un límite de 1 MB.
function _sinFotos(db, extra){
  return {
    ...db,
    alumnos: (db.alumnos||[]).map(a=>({...a, foto:null})),
    alumnosRetirados: (db.alumnosRetirados||[]).map(a=>(a && a.foto) ? {...a, foto:null} : a),
    ...(extra||{})
  };
}
// Peso real (KB) de lo que se sube a Firestore. Límite del documento: 1024 KB.
function pesoDBKB(){
  try{ return Math.round(new TextEncoder().encode(JSON.stringify(_sinFotos(DB))).length/1024); }
  catch(e){ return -1; }
}
// Escapa texto para insertarlo en HTML (contenido y atributos).
// Úsalo UNA sola vez, justo donde se interpola. Los datos del formulario
// público de preinscripción NUNCA deben pintarse sin pasar por aquí.
function esc(v){
  return String(v ?? '').replace(/[&<>"']/g, c => (
    {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]
  ));
}
function toast(msg,type='ok'){
  const el=document.createElement('div');
  el.className=`toast ${type}`;
  // Sin innerHTML: el mensaje puede traer nombres escritos por terceros
  const ico=document.createElement('span');
  ico.textContent=type==='ok'?'✅':type==='err'?'❌':'ℹ️';
  el.appendChild(ico);
  el.appendChild(document.createTextNode(' '+msg));
  document.getElementById('toast-container').appendChild(el);
  setTimeout(()=>{el.style.animation='slideOut .3s ease forwards';setTimeout(()=>el.remove(),300)},3000);
}
function confirm2(msg){ return confirm(msg); }
// Copia al portapapeles cuando navigator.clipboard no está disponible.
// Estaba definida dos veces (asistencias.js y rifas.js) y la de rifas pisaba
// a la otra en silencio; ahora hay una sola, compartida.
function _copiarFallback(texto, msgOk){
  try{
    var ta=document.createElement('textarea');
    ta.value=texto; ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    document.execCommand('copy'); document.body.removeChild(ta);
    toast(msgOk||'📋 Copiado');
  }catch(e){ toast('No se pudo copiar automáticamente','err'); }
}

// ===================== FECHA/RELOJ =====================
async function sincronizarFecha(){
  try{
    const r=await fetch('https://worldtimeapi.org/api/timezone/America/Bogota');
    if(!r.ok) throw new Error('worldtime error');
    const j=await r.json();
    fechaActual=new Date(j.datetime);
    _clockBase=Date.now();
    console.log('Fecha sincronizada con WorldTime:', fechaActual.toISOString());
  }catch(e){
    fechaActual=new Date();
    _clockBase=Date.now();
    console.warn('WorldTime no disponible, usando fecha local:', fechaActual.toISOString());
  }
}
function startClock(){
  setInterval(()=>{
    const now=getHoyReal();
    const el=document.getElementById('clock');
    if(el) el.textContent=now.toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  },1000);
}

// ===================== MODAL HELPERS =====================
function abrirModal(id){ document.getElementById(id).classList.add('show'); }
function cerrarModal(id){ document.getElementById(id).classList.remove('show'); }
// Cerrar modal al click fuera
document.querySelectorAll('.modal-overlay').forEach(m=>{
  m.addEventListener('click',e=>{ if(e.target===m) m.classList.remove('show'); });
});
