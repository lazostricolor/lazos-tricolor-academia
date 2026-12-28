/* ═══════════════════════════════════════════════════════════
   ficha.js
   Ficha de inscripción ÚNICA: la usan el formulario público
   (inscripcion.html) y el panel (admin.html). Si se agrega o
   quita un campo, se hace aquí y ambos quedan iguales.
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// Campo del formulario  ↔  campo en la alumna (DB.alumnos)
// La categoría NO está: la asigna la academia en el panel.
const FICHA_CAMPOS = [
  ['nombre_estudiante',  'nombre'],
  ['fecha_nacimiento',   'nacimiento'],
  ['genero',             'genero'],        // 'F' | 'M'
  ['experiencia',        'experiencia'],   // 'Sí' | 'No'
  ['conocio',            'conocio'],
  ['acudiente',          'repNombre'],
  ['parentesco',         'parentesco'],
  ['telefono',           'telefono'],
  ['correo',             'correo'],
  ['direccion',          'direccion'],
  ['barrio',             'barrio'],
  ['pantalon',           'pantalon'],
  ['camiseta',           'camiseta'],
  ['calzado',            'calzado'],
  ['peso',               'peso'],
  ['estatura',           'estatura'],
  ['emergencia_nombre',  'emergenciaNombre'],
  ['emergencia_telefono','emergenciaTel'],
  ['motivo',             'motivo'],
  ['comentarios',        'comentarios'],
];

// Salud (opcional y confidencial). [clave, pregunta, tipo]
// tipo: 'sn' = Sí/No · 'texto' · 'regimen'. Las claves *_cual se piden si la respuesta es Sí.
const FICHA_SALUD = [
  ['eps',              '¿Tiene EPS?',                                   'sn'],
  ['eps_cual',         '¿Cuál EPS?',                                    'texto'],
  ['regimen',          'Régimen',                                       'regimen'],
  ['alergia',          '¿Es alérgico(a) a algún medicamento?',          'sn'],
  ['alergia_cual',     '¿A cuál?',                                      'texto'],
  ['fractura',         '¿Ha sufrido alguna fractura?',                  'sn'],
  ['fractura_cual',    '¿Cuál?',                                        'texto'],
  ['operado',          '¿Ha sido operado(a) de algo?',                  'sn'],
  ['operado_cual',     '¿De qué?',                                      'texto'],
];
const FICHA_SALUD_MENTAL = [
  ['medicamento',      '¿Toma o ha tomado algún medicamento en el último año?', 'sn'],
  ['medicamento_cual', '¿Cuál?',                                                'texto'],
  ['psicologo',        '¿Ha asistido en el último año a psicólogo o psiquiatra?','sn'],
  ['acompanar',        '¿Hay algo que debamos saber para acompañarlo(a) mejor?', 'texto'],
];
// Encuesta para los papás (opcional). Respuestas: 'Sí' | 'No' | 'Depende'
const FICHA_ENCUESTA = [
  ['presentaciones', 'Presentaciones en Soacha y Bogotá'],
  ['festivales',     'Encuentros y festivales de danza'],
  ['viajes',         'Viajes a otras ciudades'],
  ['mas5h',          'Desplazamientos de más de 5 horas'],
  ['noche',          'Viajes con noche fuera de casa'],
  ['intercambios',   'Intercambios culturales con otras agrupaciones'],
  ['alto_impacto',   'Actividades físicas de alto impacto'],
];
// La pregunta abierta de la encuesta se guarda en encuesta.condicion

// ── Firestore REST: valor JS ↔ valor de Firestore ──
function fsEnc(v){
  if(v===null||v===undefined) return {nullValue:null};
  if(typeof v==='boolean') return {booleanValue:v};
  if(typeof v==='number') return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};
  if(Array.isArray(v)) return {arrayValue:{values:v.map(fsEnc)}};
  if(typeof v==='object'){
    const fields={}; Object.keys(v).forEach(k=>{ fields[k]=fsEnc(v[k]); });
    return {mapValue:{fields}};
  }
  return {stringValue:String(v)};
}
function fsDec(v){
  if(!v) return null;
  if('stringValue' in v) return v.stringValue;
  if('booleanValue' in v) return v.booleanValue;
  if('integerValue' in v) return Number(v.integerValue);
  if('doubleValue' in v) return Number(v.doubleValue);
  if('timestampValue' in v) return v.timestampValue;
  if('nullValue' in v) return null;
  if('mapValue' in v){ const o={}; const f=v.mapValue.fields||{}; Object.keys(f).forEach(k=>{ o[k]=fsDec(f[k]); }); return o; }
  if('arrayValue' in v) return (v.arrayValue.values||[]).map(fsDec);
  return null;
}
function fsDoc(fields){ const o={}; Object.keys(fields||{}).forEach(k=>{ o[k]=fsDec(fields[k]); }); return o; }

// Texto que viene del formulario público: sin < > y con largo máximo
function fichaLimpio(x, max){
  return String(x==null?'':x).replace(/[<>]/g,'').trim().slice(0, max||300);
}
function _fichaLimpiarMapa(m, claves){
  if(!m||typeof m!=='object') return null;
  const o={}; let alguno=false;
  claves.forEach(k=>{ if(m[k]!=null&&m[k]!==''){ o[k]=fichaLimpio(m[k]); alguno=true; } });
  return alguno?o:null;
}

// Respuesta del formulario → campos de la alumna (solo lo que llegó con valor).
// Nunca toca: id, categoría, foto, fecha de inscripción, descuento, pagos.
function fichaDesdeRespuesta(r){
  r=r||{};
  const out={};
  FICHA_CAMPOS.forEach(([f,a])=>{
    if(r[f]!=null && String(r[f]).trim()!=='') out[a]=fichaLimpio(r[f], f==='nombre_estudiante'?80:300);
  });
  const claveSalud=FICHA_SALUD.concat(FICHA_SALUD_MENTAL).map(x=>x[0]);
  const salud=_fichaLimpiarMapa(r.salud, claveSalud);
  if(salud) out.salud=salud;
  const enc=_fichaLimpiarMapa(r.encuesta, FICHA_ENCUESTA.map(x=>x[0]).concat(['condicion']));
  if(enc) out.encuesta=enc;
  if(r.autorizaciones&&typeof r.autorizaciones==='object'){
    const z=r.autorizaciones;
    out.autorizaciones={datos:z.datos===true, veraz:z.veraz===true, salud:z.salud===true, fecha:fichaLimpio(z.fecha,10)};
  }
  return out;
}

// Alumna → datos para precargar el formulario de reinscripción.
// No se precarga salud ni encuesta (datos sensibles: los vuelve a llenar la familia).
function fichaPrefill(a){
  const o={};
  FICHA_CAMPOS.forEach(([f,k])=>{ if(a&&a[k]!=null&&a[k]!=='') o[f]=String(a[k]); });
  return o;
}
