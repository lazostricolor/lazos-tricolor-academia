/* ═══════════════════════════════════════════════════════════
   merge.js
   ⚠️ NÚCLEO CRÍTICO — fusión de la base local con la de Firebase
   Movido sin cambios desde firebase.js para poder probarlo con
   `npm test` (tests/merge.test.js). Funciones puras: no tocan DB,
   pantalla ni localStorage.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ── Merge por timestamp — el más reciente gana sección a sección ──
// Fusiona dos arrays de objetos por su campo `id`, sin perder items ni revivir borrados.
// - Cada id que exista en cualquiera de los dos queda en el resultado.
// - Si un id está en ambos, se combinan sus campos; si los items llevan _editTs,
//   gana el más reciente (para ediciones); si no, prioriza el array `prioritario`.
// - Items SIN id (raros) se conservan del array prioritario, o del más largo si no se indica.
// Nota sobre borrados: esta función solo une. Lo eliminado se quita al final de
// mergeDB con las lápidas (DB._borrados), más abajo.
function _fusionarArrayPorId(prioritario, secundario, priorEsBase){
  prioritario = Array.isArray(prioritario) ? prioritario : [];
  secundario  = Array.isArray(secundario)  ? secundario  : [];
  // Si los items no tienen id, no podemos fusionar con seguridad → el más largo
  const tienenId = a => a.length===0 || a[0] && a[0].id!==undefined;
  if(!tienenId(prioritario) || !tienenId(secundario)){
    return prioritario.length >= secundario.length ? prioritario : secundario;
  }
  const porId = {};
  const orden = [];
  // Primero el secundario (base), luego el prioritario lo sobrescribe/combina
  secundario.forEach(it=>{ if(it && it.id!==undefined){ porId[it.id]=it; orden.push(it.id); } });
  prioritario.forEach(it=>{
    if(!it || it.id===undefined) return;
    const prev = porId[it.id];
    if(!prev){ porId[it.id]=it; orden.push(it.id); return; }
    // Ambos tienen este id: combinar por recencia si hay _editTs, si no priorizar
    const pt = it._editTs||0, st = prev._editTs||0;
    if(pt||st){
      porId[it.id] = pt>=st ? it : prev;
    } else {
      porId[it.id] = priorEsBase ? it : Object.assign({}, prev, it);
    }
  });
  return orden.map(id=>porId[id]).concat(prioritario.filter(it=>it && it.id===undefined));
}

// ── Coherencia entre alumnas activas y archivadas ──────────────────────────
// Una alumna NO puede estar en las dos listas: la fusión por id une los dos
// arrays y, sin esto, una alumna retirada revivía como activa en cada
// sincronización (y volvía a aparecer al final de la lista de Alumnas).
// Gana el último movimiento real: `_movTs` lo graban retirarAlumna() y
// reactivarAlumna(). Si ninguna de las dos copias lo trae (datos viejos),
// manda el archivo — que es lo que el usuario pidió explícitamente.
function _movTsAl(a){ return (a && a._movTs) || 0; }

function coherenciaAlumnas(db){
  if(!db || !Array.isArray(db.alumnos) || !Array.isArray(db.alumnosRetirados)) return false;
  let cambio=false;

  // 1) Sin repetidas dentro del archivo (conservando la fecha de retiro más antigua)
  const porId={}; const retiradas=[];
  db.alumnosRetirados.forEach(a=>{
    if(!a || a.id===undefined){ retiradas.push(a); return; }
    const k=String(a.id), prev=porId[k];
    if(!prev){ porId[k]=a; retiradas.push(a); return; }
    cambio=true;                                  // copia repetida → se descarta
    const frViejo = (prev.fechaRetiro && a.fechaRetiro)
      ? (prev.fechaRetiro < a.fechaRetiro ? prev.fechaRetiro : a.fechaRetiro)
      : (prev.fechaRetiro || a.fechaRetiro);
    if(_movTsAl(a) > _movTsAl(prev)) Object.assign(prev, a);
    prev.fechaRetiro = frViejo;
  });
  if(cambio) db.alumnosRetirados = retiradas;

  // 2) Nadie a la vez activa y archivada
  const activas=[]; const vuelvenAActivas=new Set();
  db.alumnos.forEach(a=>{
    if(!a || a.id===undefined){ activas.push(a); return; }
    const ret = porId[String(a.id)];
    if(!ret){ activas.push(a); return; }
    cambio = true;
    if(_movTsAl(a) > _movTsAl(ret)){               // la reactivación es más reciente
      activas.push(a);
      vuelvenAActivas.add(String(a.id));
    }                                              // si no, manda el retiro: se descarta de activas
  });
  db.alumnos = activas;
  if(vuelvenAActivas.size){
    db.alumnosRetirados = db.alumnosRetirados.filter(a=>!(a && a.id!==undefined && vuelvenAActivas.has(String(a.id))));
  }
  if(cambio) console.log('🧹 Coherencia alumnas: activas='+db.alumnos.length+' · archivo='+db.alumnosRetirados.length);
  return cambio;
}

// Avisos de cobro: { mes: { alumnaId: ts } }, negativo = se quitó la marca.
// Alumna por alumna manda el movimiento más reciente (mayor valor absoluto).
function _fusionarAvisos(local, remoto){
  const r = {};
  [remoto, local].forEach(lado=>{
    Object.keys(lado||{}).forEach(mk=>{
      if(!r[mk]) r[mk] = {};
      Object.keys(lado[mk]||{}).forEach(id=>{
        if(Math.abs(lado[mk][id]) > Math.abs(r[mk][id]||0)) r[mk][id] = lado[mk][id];
      });
    });
  });
  return r;
}

// ── Pagos y asistencias: fusión entrada por entrada ─────────────────────────
// Son objetos (no arrays), y antes el lado con _ts_ más nuevo los reemplazaba
// ENTEROS: si dos equipos marcaban pagos casi a la vez, el último en guardar
// borraba el pago que había marcado el otro. Ahora se combinan alumna por
// alumna y mes por mes.
// ganaLocal: true/false = qué lado tiene la sección más reciente; null = empate.
function _fusionarPagos(local, remoto, ganaLocal){
  local = local || {}; remoto = remoto || {};
  const r = {};
  new Set([...Object.keys(remoto), ...Object.keys(local)]).forEach(id=>{
    const Lm = local[id] || {}, Rm = remoto[id] || {};
    const o = {};
    new Set([...Object.keys(Rm), ...Object.keys(Lm)]).forEach(mk=>{
      const L = Lm[mk], R = Rm[mk];
      if(R === undefined){ o[mk] = L; return; }          // solo lo tiene local
      if(L === undefined){ o[mk] = R; return; }          // solo lo tiene remoto
      const lt = L && L._editTs || 0, rt = R && R._editTs || 0;
      if(lt || rt){                                      // gana la edición más reciente
        o[mk] = lt > rt ? L : rt > lt ? R : (ganaLocal === false ? R : L);
      } else if(ganaLocal === null){                     // pagos viejos sin sello, empate:
        o[mk] = (L && L.pagado && !(R && R.pagado)) ? L : R;   // gana "pagado"
      } else {
        o[mk] = ganaLocal ? L : R;
      }
    });
    r[id] = o;
  });
  return r;
}
// Asistencias: alumna → { fecha: 'P' | 'A' | '' }. Sin sello por celda: se unen
// las celdas de los dos lados y, si ambos tocaron la misma, gana el lado con la
// sección más reciente (en empate, el remoto, como antes).
function _fusionarAsistencias(local, remoto, ganaLocal){
  local = local || {}; remoto = remoto || {};
  const r = {};
  new Set([...Object.keys(remoto), ...Object.keys(local)]).forEach(id=>{
    r[id] = ganaLocal === true
      ? Object.assign({}, remoto[id] || {}, local[id] || {})
      : Object.assign({}, local[id] || {}, remoto[id] || {});
  });
  return r;
}

// ── Lápidas: borrados que se propagan ───────────────────────────────────────
// La fusión une lo que hay en los dos equipos, así que "no está" no significa
// "lo borraron": un gasto eliminado aquí volvía en cuanto sincronizaba un equipo
// que todavía lo tenía. Cada borrado deja su hora en
//     DB._borrados = { [ámbito]: { [id]: ts } }
// Ámbito = sección ('gastosV') o lista anidada ('rifas/<id>/nums').
// ts negativo = se restauró después (al importar un respaldo). Entre dos
// equipos manda el movimiento más reciente, o sea el de mayor valor absoluto.
// Una edición posterior al borrado (_editTs/_movTs mayor) conserva el registro.
const _LAPIDA_MAX_MS = 365*24*60*60*1000;

function marcarBorradoEn(db, ambito, id, ahora){
  ahora = ahora || Date.now();
  if(!db._borrados) db._borrados = {};
  // Las de más de un año ya las conocen todos los equipos: se limpian
  Object.keys(db._borrados).forEach(a=>{
    Object.keys(db._borrados[a]).forEach(k=>{
      if(ahora - Math.abs(db._borrados[a][k]) > _LAPIDA_MAX_MS) delete db._borrados[a][k];
    });
    if(!Object.keys(db._borrados[a]).length) delete db._borrados[a];
  });
  if(!db._borrados[ambito]) db._borrados[ambito] = {};
  db._borrados[ambito][String(id)] = ahora;
}

function _fusionarBorrados(local, remoto){
  const r = {};
  [remoto, local].forEach(b=>{
    Object.keys(b||{}).forEach(a=>{
      if(!r[a]) r[a] = {};
      Object.keys(b[a]||{}).forEach(k=>{
        if(Math.abs(b[a][k]) > Math.abs(r[a][k]||0)) r[a][k] = b[a][k];
      });
    });
  });
  return r;
}

function _estaBorrado(borrados, ambito, id, item){
  const t = borrados && borrados[ambito] && borrados[ambito][String(id)] || 0;
  return t > 0 && t >= Math.max(item && item._editTs || 0, item && item._movTs || 0);
}

// ── Ids para registros viejos que nacieron sin id ───────────────────────────
// Sin id no se puede fusionar y ganaba "la lista más larga", perdiendo lo del
// otro equipo. El id sale del contenido para que los dos equipos lleguen al mismo.
const _SIN_ID_VIEJOS = {
  gastos:         ['concepto','monto','mes'],
  presentaciones: ['titulo','fecha','hora']
};
const _CAMPOS_PAGO_PROF = ['fecha','monto','clases','nota'];

function conIds(arr, campos){
  if(!Array.isArray(arr) || !arr.some(it=>it && it.id===undefined && it[campos[0]]!==undefined)) return arr;
  const veces = {};
  return arr.map(it=>{
    if(!it || it.id!==undefined || it[campos[0]]===undefined) return it;
    const texto = campos.map(c=>String(it[c]===undefined ? '' : it[c])).join('|');
    let h = 5381;
    for(let i=0;i<texto.length;i++) h = ((h*33) ^ texto.charCodeAt(i)) >>> 0;
    const base = 'h'+h.toString(36)+texto.length;
    veces[base] = (veces[base]||0) + 1;
    return Object.assign({}, it, { id: base+'_'+veces[base] });
  });
}

// ── Lo que vive DENTRO de un registro ───────────────────────────────────────
// Al elegir la versión más reciente de un recaudo, una rifa o una alumna, se
// elegía también su contenido completo: si dos equipos registraban aportes
// distintos del mismo recaudo, uno se perdía. Aquí se fusiona entrada por entrada.
const _ANIDADOS = [
  { secciones:['alumnos','alumnosRetirados'],       campo:'abonos' },
  { secciones:['recaudos'],                         campo:'aportes' },
  { secciones:['rifas'],                            campo:'nums', fusion:_fusionarAsignacionRifa },
  { secciones:['vestuarios'],                       campo:'conjuntos', clave:it=>it.cod===undefined ? undefined : String(it.cod).toUpperCase() },
  { secciones:['profesores','profesoresRetirados'], campo:'pagos', clave:it=>it.id, campos:_CAMPOS_PAGO_PROF }
];
// Las listas pueden pasar de activas a retiradas: el ámbito usa siempre la primera
function ambitoAnidado(seccion, id, campo){ return seccion+'/'+id+'/'+campo; }

// Números pagados de una asignación: { 'numStr': 'YYYY-MM-DD' }.
// Dato viejo: asig.pagado==='pagado' significa que todos lo están.
function _numsPagados(asig){
  if(asig.pagados) return asig.pagados;
  const out = {};
  if(asig.pagado==='pagado'){
    (asig.numeros||[]).forEach(n=>{ out[String(n)] = asig.fechaPago||''; });
  }
  return out;
}
// '07' y '7' son el mismo número aunque cambie el ancho con que se escribe
function claveNum(n){ const v = parseInt(n,10); return isNaN(v) ? String(n) : String(v); }

// La lista de números sale de la edición más reciente; el pago, de cada número
// por separado (_pagTs), para que dos cobros simultáneos no se pisen.
function _fusionarAsignacionRifa(gana, otra){
  const mapa = x => { const p=_numsPagados(x), r={}; Object.keys(p).forEach(k=>{ r[claveNum(k)]=p[k]; }); return r; };
  const pg = mapa(gana), po = mapa(otra), tg = gana._pagTs||{}, to = otra._pagTs||{};
  const pagados = {}, pagTs = {};
  (gana.numeros||[]).forEach(n=>{
    const k = claveNum(n), delOtro = (to[k]||0) > (tg[k]||0);
    const fecha = (delOtro ? po : pg)[k], ts = Math.max(tg[k]||0, to[k]||0);
    if(fecha!==undefined) pagados[String(n)] = fecha;
    if(ts) pagTs[k] = ts;
  });
  const r = Object.assign({}, gana, { pagados });
  delete r.pagado; delete r.fechaPago; delete r._pagTs;
  if(Object.keys(pagTs).length) r._pagTs = pagTs;
  return r;
}

function _fusionarAnidados(base, local, remoto){
  _ANIDADOS.forEach(({secciones, campo, clave, campos, fusion})=>{
    // Todas las copias de cada registro, de la menos a la más prioritaria
    // (a igual hora de sección manda la local, como en _fusionarArrayPorId).
    const copias = {};
    [[remoto,0],[local,1]].forEach(([db,lado])=>secciones.forEach(s=>{
      if(!Array.isArray(db[s])) return;
      db[s].forEach(it=>{
        if(!it || it.id===undefined || !it[campo]) return;
        const ts = db['_ts_'+s]||0;
        (copias[it.id] = copias[it.id]||[]).push({ ts, lado, val: it[campo] });
      });
    }));
    secciones.forEach(s=>{
      if(!Array.isArray(base[s])) return;
      base[s] = base[s].map(it=>{
        const cs = it && copias[it.id];
        if(!cs) return it;
        const ambito = ambitoAnidado(secciones[0], it.id, campo);
        const entradas = {}, orden = [], sueltas = [];
        const pares = c => clave
          ? (campos ? conIds(c.val, campos) : c.val).map(e=>[e && clave(e), e])
          : Object.keys(c.val).map(k=>[k, c.val[k]]);
        // El orden visible sale de la nube, para que todos los equipos coincidan
        const porPrioridad = cs.slice().sort((a,b)=>a.ts-b.ts || a.lado-b.lado);
        cs.forEach(c=>pares(c).forEach(([k])=>{ if(k!==undefined && orden.indexOf(String(k))<0) orden.push(String(k)); }));
        porPrioridad.forEach((c,i)=>pares(c).forEach(([k,e])=>{
          if(!e || k===undefined){ if(e && i===porPrioridad.length-1) sueltas.push(e); return; }
          k = String(k);
          const prev = entradas[k];
          if(!prev){ entradas[k] = e; return; }
          const nueva = (e._editTs||0) >= (prev._editTs||0);
          entradas[k] = fusion ? (nueva ? fusion(e, prev) : fusion(prev, e)) : (nueva ? e : prev);
        }));
        const vivas = orden.filter(k=>entradas[k] && !_estaBorrado(base._borrados, ambito, k, entradas[k]));
        let val;
        if(clave) val = vivas.map(k=>entradas[k]).concat(sueltas);
        else { val = {}; vivas.forEach(k=>{ val[k] = entradas[k]; }); }
        return Object.assign({}, it, { [campo]: val });
      });
    });
  });
}

// Importar un respaldo devuelve a propósito lo que se había borrado: se anota la
// restauración para que la lápida de la nube no lo vuelva a quitar.
function restaurarBorrados(db, ahora){
  ahora = ahora || Date.now();
  Object.keys(db._borrados||{}).forEach(ambito=>{
    const [s, id, campo] = ambito.split('/');
    let ids;
    if(campo===undefined) ids = (db[s]||[]).map(it=>it && it.id);
    else {
      const def = _ANIDADOS.find(d=>d.secciones[0]===s && d.campo===campo);
      if(!def) return;
      ids = [];
      def.secciones.forEach(sec=>(db[sec]||[]).forEach(it=>{
        if(!it || String(it.id)!==id || !it[campo]) return;
        ids = ids.concat(def.clave ? it[campo].map(def.clave) : Object.keys(it[campo]));
      }));
    }
    const presentes = new Set(ids.map(String));
    Object.keys(db._borrados[ambito]).forEach(k=>{
      if(presentes.has(k)) db._borrados[ambito][k] = -ahora;
    });
  });
}

function mergeDB(local, remoto){
  // Registros viejos sin id: mismo id en los dos lados antes de comparar
  [local, remoto] = [local, remoto].map(db=>{
    const c = Object.assign({}, db);
    Object.keys(_SIN_ID_VIEJOS).forEach(s=>{ if(c[s]) c[s] = conIds(c[s], _SIN_ID_VIEJOS[s]); });
    return c;
  });
  // Defaults seguros — garantiza que ninguna clave queda undefined
  const defaults = {
    alumnos:[],alumnosRetirados:[],profesores:[],profesoresRetirados:[],
    pagos:{},asistencias:{},clases:{},gastos:[],gastosV:[],otrosIngresos:[],recaudos:[],extraDias:{},diasCancelados:{},
    presentaciones:[],planificador:[],rifas:[],vestuarios:[],usosVestuario:[],nextId:1
  };

  // Base: defaults + remoto, pero NUNCA reemplazar un array local con undefined/null
  const base = {...defaults};
  Object.keys(defaults).forEach(k=>{
    if(remoto[k] !== undefined && remoto[k] !== null) base[k] = remoto[k];
    // Si remoto no tiene la clave, queda el default (protege gastosV, planificador, etc.)
  });
  // Copiar _ts_* y _version del remoto
  Object.keys(remoto).forEach(k=>{ if(k.startsWith('_')) base[k]=remoto[k]; });

  const secciones=['alumnos','alumnosRetirados','profesores','profesoresRetirados',
    'pagos','asistencias','clases','gastos','extraDias','diasCancelados','presentaciones','planificador','gastosV','otrosIngresos','recaudos','rifas','vestuarios','usosVestuario'];

  secciones.forEach(s=>{
    // SIN fallback a _version: una sección sin timestamp propio NUNCA debe
    // ganar por tener _version global alto (causó pérdida de rifas 2026-07-11)
    const tsL = local['_ts_'+s]  || 0;
    const tsR = remoto['_ts_'+s] || 0;
    const localVal  = local[s]  ?? defaults[s];
    const remotoVal = remoto[s] ?? defaults[s]; // nunca undefined

    // Protección especial: si remoto no tiene timestamp propio para esta sección
    // y local tiene datos, local gana siempre
    const remotoTieneTs = !!remoto['_ts_'+s];
    const localTieneDatos = Array.isArray(localVal) ? localVal.length > 0
      : (localVal && Object.keys(localVal).length > 0);

    if(!remotoTieneTs && localTieneDatos){
      // Remoto nunca tuvo este campo con timestamp propio — conservar local
      base[s] = localVal;
      base['_ts_'+s] = tsL;
      const sz = Array.isArray(localVal) ? localVal.length+' items' : Object.keys(localVal).length+' keys';
      console.log('🛡️ '+s+': remoto sin timestamp propio — conservando local ('+sz+')');
      return;
    }

    if(s==='pagos' || s==='asistencias'){
      const ganaLocal = tsL > tsR ? true : tsR > tsL ? false : null;
      base[s] = s==='pagos'
        ? _fusionarPagos(localVal, remotoVal, ganaLocal)
        : _fusionarAsistencias(localVal, remotoVal, ganaLocal);
      base['_ts_'+s] = Math.max(tsL, tsR);
      return;
    }

    if(tsL > tsR){
      // Local más reciente — gana, PERO si son arrays fusionamos por id para no
      // perder items que el otro dispositivo agregó y este local no alcanzó a ver.
      if(Array.isArray(localVal) && Array.isArray(remotoVal)){
        base[s] = _fusionarArrayPorId(localVal, remotoVal, true); // local prioritario
      } else {
        base[s] = localVal;
      }
      base['_ts_'+s] = tsL;
      console.log('📌 '+s+': local gana ts='+new Date(tsL).toLocaleTimeString());
    } else if(tsR > tsL){
      // Remoto más reciente — PERO nunca aceptar un array vacío que borre datos locales
      const remotoVacio = Array.isArray(remotoVal) && remotoVal.length===0;
      const localConDatos = Array.isArray(localVal) && localVal.length>0;
      if(remotoVacio && localConDatos){
        base[s] = localVal;
        base['_ts_'+s] = Date.now(); // marcar local como más nuevo para resubir
        console.warn('🛡️ '+s+': remoto vacío intentó borrar '+localVal.length+' items locales — BLOQUEADO, conservando local');
      } else if(Array.isArray(localVal) && Array.isArray(remotoVal)){
        // Remoto gana, pero fusionamos por id para no perder items que solo tiene local
        base[s] = _fusionarArrayPorId(remotoVal, localVal, true); // remoto prioritario
        console.log('☁️ '+s+': remoto gana ts (fusionado por id)');
      } else {
        console.log('☁️ '+s+': remoto gana ts='+new Date(tsR).toLocaleTimeString());
      }
    } else {
      // Mismo timestamp — fusión segura sin perder datos
      // (pagos y asistencias ya se resolvieron arriba, entrada por entrada)
      if(Array.isArray(localVal)&&Array.isArray(remotoVal)){
        // Arrays de objetos con id → fusionar por id (no "el más largo", que revive borrados
        // o pierde ediciones). Cada id conserva la versión de quien lo tenga; si ambos, se
        // combinan sus campos. Los items sin id caen al respaldo "más largo".
        base[s] = _fusionarArrayPorId(localVal, remotoVal);
      } else if(Array.isArray(localVal) && !Array.isArray(remotoVal)){
        base[s] = localVal;
        console.log('🛡️ '+s+': remoto no tiene este campo, conservando local ('+localVal.length+' items)');
      } else if(s==='extraDias' || s==='clases' || s==='diasCancelados'){
        // Objetos indexados: fusionar mes a mes / semana a semana
        const merged = Object.assign({}, remotoVal||{});
        Object.keys(localVal||{}).forEach(k=>{
          if(!merged[k]) merged[k] = localVal[k];
          else if(Array.isArray(localVal[k]) && Array.isArray(merged[k])){
            // Para arrays dentro del objeto, usar el más largo
            if(localVal[k].length > merged[k].length) merged[k] = localVal[k];
          }
        });
        base[s] = merged;
      }
    }
  });

  base.nextId=Math.max(local.nextId||1,remoto.nextId||1);
  base.reciboSeq=Math.max(local.reciboSeq||0,remoto.reciboSeq||0);  // consecutivo de recibos
  if(local.avisosCobro || remoto.avisosCobro){
    base.avisosCobro=_fusionarAvisos(local.avisosCobro, remoto.avisosCobro);
    base._ts_avisosCobro=Math.max(local._ts_avisosCobro||0,remoto._ts_avisosCobro||0);
  }

  // Claves que no están en la lista de secciones (p. ej. alumnosHistoricas):
  // conservarlas siempre — antes la fusión las borraba en silencio.
  Object.keys(local||{}).concat(Object.keys(remoto||{})).forEach(k=>{
    if(k.startsWith('_') || base[k]!==undefined) return;
    const lv=local?.[k], rv=remoto?.[k];
    if(Array.isArray(lv) && Array.isArray(rv)) base[k]=_fusionarArrayPorId(lv,rv);
    else base[k] = (lv!==undefined && lv!==null) ? lv : rv;
  });

  // Lo eliminado en cualquiera de los dos equipos no vuelve
  const borrados = _fusionarBorrados(local._borrados, remoto._borrados);
  if(Object.keys(borrados).length) base._borrados = borrados;
  secciones.forEach(s=>{
    if(borrados[s] && Array.isArray(base[s])) base[s] = base[s].filter(it=>!(it && _estaBorrado(borrados, s, it.id, it)));
  });

  // Una alumna archivada nunca debe revivir como activa por efecto de la fusión
  coherenciaAlumnas(base);
  _fusionarAnidados(base, local, remoto);
  return base;
}

// En el navegador todo queda global (script clásico); en Node se exporta para los tests.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { mergeDB, _fusionarArrayPorId, coherenciaAlumnas, _movTsAl, _fusionarPagos, _fusionarAsistencias,
    marcarBorradoEn, restaurarBorrados, conIds, ambitoAnidado, claveNum, _ANIDADOS, _SIN_ID_VIEJOS };
}
