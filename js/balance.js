/* ═══════════════════════════════════════════════════════════
   balance.js
   Balance mensual ÚNICO de la academia: qué entró, qué salió y qué quedó.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   Dashboard y Finanzas leen balanceMes(). No sumes ingresos ni gastos en otro
   lado: antes cada pantalla lo hacía por su cuenta y las cifras no coincidían.

   SOLO LECTURA: no escribe en DB ni en Firestore.

   DE QUÉ MES ES CADA PESO
     Mensualidades   el mes que cubre el pago (estadoMes)
     Rifas, recaudos, sudaderas, rumba, otros ingresos y gastos: la fecha del pago
     Honorarios      la semana en que se dictaron las clases, a valor de cada profesor
     Rumba           todo lo pagado menos el honorario semanal. Da igual quién tenga
                     el efectivo: el cruce de cada semana solo lo reparte
   Lo que no tiene fecha no se le inventa un mes: sale como aviso.
   La boletería de los recaudos es dinero de los organizadores: tampoco suma.
═══════════════════════════════════════════════════════════ */

// ── Rifas y recaudos (están en DB) ──
// { total, sinFecha } de lo recibido en el mes
function rifasMes(mk){
  let total = 0, sinFecha = 0;
  (DB.rifas||[]).forEach(r=>{
    const valor = Number(r.valorNum)||0;
    Object.values(r.nums||{}).forEach(asig=>{
      const pagados = _numsPagados(asig);
      (asig.numeros||[]).forEach(n=>{
        const fecha = pagados[String(n)];
        if(fecha===undefined) return;
        if(!fecha) sinFecha += valor;
        else if(fecha.substring(0,7)===mk) total += valor;
      });
    });
  });
  return { total, sinFecha };
}
function recaudosMes(mk){
  let total = 0, sinFecha = 0, boletas = 0;
  (DB.recaudos||[]).forEach(r=>Object.values(r.aportes||{}).forEach(ap=>{
    const monto = Number(ap && ap.monto)||0;
    if(!monto) return;
    const delMes = (ap.fecha||'').substring(0,7)===mk;
    if(_esBoleteria(r)){ if(delMes) boletas += monto; }
    else if(!ap.fecha) sinFecha += monto;
    else if(delMes) total += monto;
  }));
  return { total, sinFecha, boletas };
}

// ── Honorarios: clases de cada semana × valor por clase del profesor ──
// Incluye a los retirados: lo que dictaron no desaparece del mes en que lo dictaron.
function honorariosMes(mk){
  const vistos = new Set();
  let total = 0;
  (DB.profesores||[]).concat(DB.profesoresRetirados||[]).forEach(p=>{
    if(vistos.has(String(p.id))) return;
    vistos.add(String(p.id));
    // sk = "lunes_domingo": la semana cuenta en el mes de su lunes
    Object.entries(DB.clases[p.id]||{}).forEach(([sk, clases])=>{
      if(sk.substring(0,7)===mk) total += Number(clases||0)*_valorClaseProf(p);
    });
  });
  return total;
}

// ── Sudaderas y rumba (están en otras colecciones) ──
const BALANCE = { vigenciaMs:60000, sud:null, errSud:'', leidoEn:0, cargando:null };
const _SUD_CACHE = '_sud_resumen';   // se borra al cerrar sesión (borrarCopiaLocal)

const _mesDeMs = ms => ms ? dateStr(new Date(Number(ms))).substring(0,7) : '';
// [{fecha, monto}] → { 'YYYY-MM': suma, '': lo que no tiene fecha }
function _porMes(lista){
  const r = {};
  lista.forEach(([mes, monto])=>{ if(monto) r[mes] = (r[mes]||0) + monto; });
  return r;
}

// Cada registro de sudadera trae las fotos de los comprobantes (pesan mucho). Se
// pregunta solo qué registros cambiaron y se bajan esos; del resto se guardan sumas.
async function _leerSudaderas(){
  let cache = {};
  try{ cache = JSON.parse(localStorage.getItem(_SUD_CACHE)||'{}') || {}; }catch(e){}
  const lista = await leerColeccion('sudaderas', 'actualizadoEn');
  const nueva = {}, faltan = [];
  lista.forEach(d=>{
    const c = cache[d.id];
    if(c && c.u===d._updateTime) nueva[d.id] = c; else faltan.push(d.id);
  });
  const bajar = async id=>{
    const r = await fetch(`${FB_BASE}/sudaderas/${id}?key=${FB_KEY}`, { headers: await fbHeaders() });
    if(r.status===404) return;                       // la borraron mientras se leía
    if(!r.ok) throw new Error('HTTP '+r.status);
    const j = await r.json(), reg = fsDoc(j.fields);
    nueva[id] = { u:j.updateTime, m:_porMes(Object.values(reg.abonos||{})
      .filter(a=>a.estado==='aprobado').map(a=>[_mesDeMs(a.fecha), Number(a.monto)||0])) };
  };
  while(faltan.length) await Promise.all(faltan.splice(0,5).map(bajar));
  if(!_sesionCerrada) try{ localStorage.setItem(_SUD_CACHE, JSON.stringify(nueva)); }catch(e){}

  // Centro de costos de sudaderas: lo que de verdad se pagó (costurera, microgastos, telas)
  const costos = (await leerColeccion(Sudaderas.COSTOS.DOC.split('/')[0]))
    .find(d=>d.id===Sudaderas.COSTOS.DOC.split('/')[1]) || {};
  const ingresos = {};
  Object.values(nueva).forEach(r=>Object.keys(r.m).forEach(m=>{ ingresos[m] = (ingresos[m]||0)+r.m[m]; }));
  const gastos = _porMes([].concat(
    Object.values(costos.microgastos||{}).map(x=>[_mesDeMs(x.fecha), Number(x.valor)||0]),
    Object.values(costos.abonosCosturera||{}).map(x=>[_mesDeMs(x.fecha), Number(x.monto)||0]),
    Sudaderas.COSTOS.TELAS.map(x=>[(x.fecha||'').substring(0,7), Number(x.valor)||0])));
  return { ingresos, gastos };
}

// Trae lo que falte. Devuelve una promesa si hay que esperar, o null si ya está.
function cargarFuentesBalance(){
  if(BALANCE.cargando) return BALANCE.cargando;
  if(Date.now()-BALANCE.leidoEn < BALANCE.vigenciaMs) return null;
  BALANCE.cargando = Promise.all([
    _leerSudaderas().then(d=>{ BALANCE.sud = d; BALANCE.errSud = ''; })
      .catch(e=>{ BALANCE.errSud = e.message; console.warn('Balance, sudaderas:', e.message); }),
    rumbaDashCargar()                                // guarda su propio error
  ]).finally(()=>{ BALANCE.leidoEn = Date.now(); BALANCE.cargando = null; });
  return BALANCE.cargando;
}
// Pinta otra vez la sección cuando lleguen sudaderas y rumba
function refrescarAlCargarBalance(seccion){
  const espera = cargarFuentesBalance();
  if(espera) espera.then(()=>{ if(activeSection===seccion) renderSection(seccion); });
}

// ── El balance ──
// ingresos/gastos: [{ nombre, valor }] · faltan: fuentes que no se pudieron sumar
// avisos: dinero registrado que no entra en la cuenta, y por qué
function balanceMes(mk){
  const suma = l => l.reduce((s,x)=>s+x.valor, 0);
  const rifas = rifasMes(mk), rec = recaudosMes(mk), sud = BALANCE.sud;
  const rumba = RUMBA_DASH.datos ? rumbaDashMes(mk) : null;
  const mensualidades = getAlumnasMes(mk).reduce((s,a)=>s+estadoMes(a,mk).abonado, 0);
  const ingresos = [
    { nombre:'Mensualidades',  valor:mensualidades },
    { nombre:'Otros ingresos', valor:totalOtrosIngresosMes(mk) },
    { nombre:'Rifas',          valor:rifas.total },
    { nombre:'Recaudos',       valor:rec.total },
    { nombre:'Sudaderas',      valor:sud ? sud.ingresos[mk]||0 : 0 },
    { nombre:'Rumba',          valor:rumba ? rumba.ingresos : 0 }
  ];
  const gastos = [
    { nombre:'Gastos registrados',      valor:totalGastosRegistrados(mk) },
    { nombre:'Honorarios de profesores', valor:honorariosMes(mk) },
    { nombre:'Costos de sudaderas',     valor:sud ? sud.gastos[mk]||0 : 0 },
    { nombre:'Honorarios de rumba',     valor:rumba ? rumba.honorarios : 0 }
  ];
  const avisos = [];
  if(rec.boletas)    avisos.push(`${formatCOP(rec.boletas)} de boletería no suman: son de los organizadores del evento.`);
  if(rifas.sinFecha) avisos.push(`${formatCOP(rifas.sinFecha)} de rifas no suman en ningún mes: los números pagados no tienen fecha.`);
  if(rec.sinFecha)   avisos.push(`${formatCOP(rec.sinFecha)} de recaudos no suman en ningún mes: los aportes no tienen fecha.`);
  if(sud && sud.ingresos['']) avisos.push(`${formatCOP(sud.ingresos[''])} pagados por sudaderas no suman en ningún mes: no tienen fecha.`);
  if(sud && sud.gastos[''])   avisos.push(`${formatCOP(sud.gastos[''])} de costos de sudaderas (telas) no suman en ningún mes: falta la fecha de compra.`);
  const faltan = [].concat(sud?[]:['sudaderas'], rumba?[]:['rumba']);
  const totalIngresos = suma(ingresos), totalGastos = suma(gastos);
  return { ingresos, gastos, avisos, faltan, mensualidades, totalIngresos, totalGastos,
    ganancia: totalIngresos-totalGastos, leyendo: faltan.length>0 && (!!BALANCE.cargando || !BALANCE.leidoEn) };
}
// Texto para cuando falta una fuente: nunca se muestra una cifra parcial como si fuera la final
function textoFaltan(b){
  if(!b.faltan.length) return '';
  return b.leyendo ? 'Sumando '+b.faltan.join(' y ')+'...' : 'Sin sumar '+b.faltan.join(' ni ')+': no se pudo leer';
}
