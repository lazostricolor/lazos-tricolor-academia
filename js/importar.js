/* ═══════════════════════════════════════════════════════════
   importar.js
   Revisa un respaldo y calcula qué cambiaría al importarlo.
   Funciones puras: no tocan DB, pantalla ni localStorage
   (tests/importar.test.js). La pantalla está en respaldo.js.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */
if (typeof module !== 'undefined' && module.exports) Object.assign(globalThis, require('./merge.js'));

const _IMP_LISTAS = ['alumnos','alumnosRetirados','profesores','profesoresRetirados','gastos','gastosV',
  'otrosIngresos','recaudos','rifas','presentaciones','planificador','vestuarios','usosVestuario'];
const _IMP_MAPAS = ['pagos','asistencias','clases','extraDias','diasCancelados'];
const _IMP_NOMBRES = { alumnos:'Alumnas activas', alumnosRetirados:'Alumnas en archivo', profesores:'Profesores',
  profesoresRetirados:'Profesores retirados', pagos:'Mensualidades', asistencias:'Asistencias', clases:'Clases de profesores',
  gastos:'Gastos (antiguos de Finanzas)', gastosV:'Gastos', otrosIngresos:'Otros ingresos', recaudos:'Recaudos', rifas:'Rifas',
  presentaciones:'Presentaciones', planificador:'Planificador', vestuarios:'Vestuario', usosVestuario:'Préstamos de vestuario',
  extraDias:'Días extra', diasCancelados:'Días cancelados', alumnosHistoricas:'Alumnas históricas' };

const _esObjeto = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Devuelve { errores, avisos }. Con errores no se importa nada.
function validarImportacion(j){
  const errores = [], avisos = [];
  if(!_esObjeto(j)) return { errores:['El archivo no es un respaldo del panel.'], avisos };
  if(!Array.isArray(j.alumnos)) return { errores:['El archivo no trae la lista de alumnas: no es un respaldo del panel.'], avisos };
  if(!j.alumnos.length && !(Array.isArray(j.alumnosRetirados) && j.alumnosRetirados.length))
    errores.push('El respaldo está vacío: no trae ninguna alumna.');

  _IMP_LISTAS.forEach(s=>{
    if(j[s]===undefined || j[s]===null) return;
    const n = _IMP_NOMBRES[s];
    if(!Array.isArray(j[s])){ errores.push(n+': el formato no es válido.'); return; }
    if(j[s].some(it=>!_esObjeto(it))){ errores.push(n+': hay registros dañados.'); return; }
    if(s==='alumnos' || s==='alumnosRetirados'){
      const malas = j[s].filter(a=>a.id===undefined || a.id===null || a.id==='' || typeof a.nombre!=='string' || !a.nombre.trim()).length;
      if(malas) errores.push(n+': '+malas+' sin nombre o sin identificador.');
    }
    const ids = j[s].filter(it=>it.id!==undefined).map(it=>String(it.id));
    const repetidos = ids.length - new Set(ids).size;
    if(repetidos) avisos.push(n+': '+repetidos+' registro(s) repetido(s) en el archivo; se deja uno de cada uno.');
  });
  _IMP_MAPAS.forEach(s=>{
    if(j[s]===undefined || j[s]===null) return;
    if(!_esObjeto(j[s])){ errores.push(_IMP_NOMBRES[s]+': el formato no es válido.'); return; }
    if((s==='pagos' || s==='asistencias') && Object.keys(j[s]).some(id=>!_esObjeto(j[s][id])))
      errores.push(_IMP_NOMBRES[s]+': hay registros dañados.');
  });
  if(_esObjeto(j.pagos) && Object.keys(j.pagos).some(id=>_esObjeto(j.pagos[id]) &&
    Object.keys(j.pagos[id]).some(mk=>!/^\d{4}-\d{2}$/.test(mk) || !_esObjeto(j.pagos[id][mk]))))
    errores.push('Mensualidades: hay meses o pagos con formato no válido.');

  const faltan = _IMP_LISTAS.concat(_IMP_MAPAS).filter(s=>j[s]===undefined || j[s]===null);
  if(faltan.length) avisos.push('El archivo no trae '+faltan.map(s=>_IMP_NOMBRES[s]).join(', ')+': esas secciones quedan como están hoy.');
  return { errores, avisos };
}

// Contenido comparable: sin sellos de sincronización ni fotos, claves en orden
function _firmaContenido(v){
  const limpio = x => {
    if(Array.isArray(x)) return x.map(limpio);
    if(!_esObjeto(x)) return x;
    const o = {};
    Object.keys(x).sort().forEach(k=>{
      if(k==='_editTs' || k==='_movTs' || k==='_pagTs' || k==='foto') return;
      o[k] = limpio(x[k]);
    });
    return o;
  };
  return JSON.stringify(limpio(v));
}

// Lo de adentro (abonos, aportes, números…): lo que cambia se sella con la hora
// de la importación y lo que no viene en el archivo deja su lápida.
function _importarAnidados(db, seccion, item, previo, ahora){
  _ANIDADOS.forEach(def=>{
    if(def.secciones.indexOf(seccion)<0) return;
    const entradas = it => {
      const val = it && it[def.campo];
      if(!val) return [];
      if(!def.clave) return Object.keys(val).map(k=>[k, val[k]]);
      return (def.campos ? conIds(val, def.campos) : val).map(e=>[e && def.clave(e), e]);
    };
    const antes = {};
    entradas(previo).forEach(([k,e])=>{ if(k!==undefined) antes[String(k)] = e; });
    const quedan = new Set();
    const nuevas = entradas(item).map(([k,e])=>{
      if(k===undefined || !_esObjeto(e)) return [k, e];
      k = String(k); quedan.add(k);
      if(antes[k] && _firmaContenido(antes[k])===_firmaContenido(e)) return [k, antes[k]];
      const sellada = Object.assign({}, e, { _editTs: ahora });
      if(def.campo==='nums'){                      // el pago de cada número lleva su propia hora
        sellada._pagTs = {};
        (e.numeros||[]).forEach(n=>{ sellada._pagTs[claveNum(n)] = ahora; });
      }
      return [k, sellada];
    });
    Object.keys(antes).forEach(k=>{
      if(!quedan.has(k)) marcarBorradoEn(db, ambitoAnidado(def.secciones[0], item.id, def.campo), k, ahora);
    });
    if(!item[def.campo]) return;
    if(def.clave) item[def.campo] = nuevas.map(p=>p[1]);
    else { item[def.campo] = {}; nuevas.forEach(([k,e])=>{ item[def.campo][k] = e; }); }
  });
}

// Calcula la base que quedaría al reemplazar `actual` por `archivo`, sin tocar ninguna.
// Todo lo que cambia queda sellado con la hora de la importación (y lo que se quita,
// con lápida): sin eso, el siguiente equipo que sincronice desharía la importación.
// Devuelve { db, resumen:[{ seccion, nombre, agrega:[], cambia:[], quita:[] }] }.
function prepararImportacion(actual, archivo, ahora){
  ahora = ahora || Date.now();
  archivo = JSON.parse(JSON.stringify(archivo));
  coherenciaAlumnas(archivo);
  const db = Object.assign({}, actual, { _borrados: JSON.parse(JSON.stringify(actual._borrados||{})) });
  const resumen = [];
  const cerrar = (s, d) => {
    if(!d.agrega.length && !d.cambia.length && !d.quita.length) return;
    db['_ts_'+s] = Math.max(ahora, (actual['_ts_'+s]||0)+1);
    resumen.push(Object.assign({ seccion:s, nombre:_IMP_NOMBRES[s] }, d));
  };
  const nuevoDetalle = () => ({ agrega:[], cambia:[], quita:[] });
  const trae = s => archivo[s]!==undefined && archivo[s]!==null;
  const lista = (d, s) => _SIN_ID_VIEJOS[s] ? conIds(d[s]||[], _SIN_ID_VIEJOS[s]) : (d[s]||[]);
  const titulo = it => String(it.nombre || it.titulo || it.concepto || it.descripcion || '(sin nombre)');

  // Una alumna o un profesor puede haber cambiado de lista: sus datos previos se buscan en las dos
  const hermana = { alumnos:'alumnosRetirados', alumnosRetirados:'alumnos',
    profesores:'profesoresRetirados', profesoresRetirados:'profesores' };

  _IMP_LISTAS.forEach(s=>{
    if(!trae(s)) return;
    const d = nuevoDetalle(), antes = lista(actual, s), porId = {}, quedan = new Set();
    antes.forEach(it=>{ if(it && it.id!==undefined) porId[String(it.id)] = it; });
    db[s] = _fusionarArrayPorId(lista(archivo, s), []).map(it=>{
      if(it.id===undefined) return it;
      const k = String(it.id), prev = porId[k];
      quedan.add(k);
      if(prev && _firmaContenido(prev)===_firmaContenido(it)) return prev;
      const enOtra = hermana[s] && (actual[hermana[s]]||[]).find(x=>x && String(x.id)===k);
      const base = prev || enOtra;
      const r = Object.assign({}, it, { _editTs: ahora });
      if(!prev && (s==='alumnos' || s==='alumnosRetirados')) r._movTs = ahora;
      if(!r.foto && base && base.foto) r.foto = base.foto;     // las fotos no vienen en el respaldo
      _importarAnidados(db, s, r, base, ahora);
      (prev ? d.cambia : d.agrega).push(titulo(it));
      return r;
    });
    antes.forEach(it=>{
      if(!it || it.id===undefined || quedan.has(String(it.id))) return;
      marcarBorradoEn(db, s, it.id, ahora);
      d.quita.push(titulo(it));
    });
    cerrar(s, d);
  });

  // Mensualidades y asistencias se fusionan celda por celda y no tienen lápida: lo que
  // no viene en el archivo queda como el propio panel lo deja al desmarcarlo.
  const nombres = {};
  [actual, archivo].forEach(x=>['alumnosRetirados','alumnos'].forEach(s=>(x[s]||[]).forEach(a=>{ if(a) nombres[String(a.id)] = a.nombre; })));
  const quien = id => nombres[String(id)] || 'Alumna eliminada';
  const sinPago = { pagado:false, beca:false, fechaPago:null };
  const celdas = (s, vacia, normal, sellar) => {
    if(!trae(s)) return;
    const d = nuevoDetalle(), A = actual[s]||{}, B = archivo[s], r = {}, nula = _firmaContenido(normal(undefined));
    new Set([...Object.keys(A), ...Object.keys(B)]).forEach(id=>{
      const a = A[id]||{}, b = B[id]||{}, o = {};
      new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k=>{
        const fa = _firmaContenido(normal(a[k])), fb = _firmaContenido(normal(b[k]));
        if(fa===fb){ o[k] = a[k]!==undefined ? a[k] : b[k]; return; }
        o[k] = sellar(b[k]===undefined ? vacia : b[k]);
        (fa===nula ? d.agrega : fb===nula ? d.quita : d.cambia).push(quien(id)+' · '+k);
      });
      r[id] = o;
    });
    db[s] = r;
    cerrar(s, d);
  };
  celdas('pagos', sinPago, p=>Object.assign({}, sinPago, p), p=>Object.assign({}, p, { _editTs: ahora }));
  celdas('asistencias', '', c=>c||'', c=>c);

  ['clases','extraDias','diasCancelados'].forEach(s=>{
    if(!trae(s)) return;
    const d = nuevoDetalle(), A = actual[s]||{}, B = archivo[s];
    new Set([...Object.keys(A), ...Object.keys(B)]).forEach(k=>{
      if(B[k]===undefined) d.quita.push(k);
      else if(A[k]===undefined) d.agrega.push(k);
      else if(_firmaContenido(A[k])!==_firmaContenido(B[k])) d.cambia.push(k);
    });
    db[s] = B;
    cerrar(s, d);
  });

  // Historial de alumnas eliminadas: solo se suma, nunca se quita
  if(Array.isArray(archivo.alumnosHistoricas)){
    const hay = new Set((actual.alumnosHistoricas||[]).map(a=>a && String(a.id)));
    const mas = archivo.alumnosHistoricas.filter(a=>a && a.id!==undefined && !hay.has(String(a.id)));
    db.alumnosHistoricas = (actual.alumnosHistoricas||[]).concat(mas);
    cerrar('alumnosHistoricas', Object.assign(nuevoDetalle(), { agrega: mas.map(titulo) }));
  }

  // Consecutivos: nunca retroceden, para no repetir números de recibo
  db.nextId = Math.max(actual.nextId||1, Number(archivo.nextId)||1);
  db.reciboSeq = Math.max(actual.reciboSeq||0, Number(archivo.reciboSeq)||0);

  restaurarBorrados(db, ahora);
  coherenciaAlumnas(db);
  return { db, resumen };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { validarImportacion, prepararImportacion };
