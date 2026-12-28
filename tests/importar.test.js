// Importar un respaldo: se valida, se resume y el resultado sobrevive a la sincronización.
const { test } = require('node:test');
const assert = require('node:assert/strict');
console.log = () => {};
console.warn = () => {};
const { mergeDB } = require('../js/merge.js');
const { validarImportacion, prepararImportacion } = require('../js/importar.js');

const copia = o => JSON.parse(JSON.stringify(o));
const T = 1790000000000;
const base = () => ({
  alumnos: [{ id: 1, nombre: 'Ana', _editTs: T, abonos: { a1: { monto: 10, _editTs: T }, a2: { monto: 20, _editTs: T } } }, { id: 2, nombre: 'Bea' }],
  alumnosRetirados: [{ id: 3, nombre: 'Cata', fechaRetiro: '2026-01-01', _movTs: T }],
  profesores: [{ id: 9, nombre: 'Profe', pagos: [{ id: 'p1', monto: 5 }] }], profesoresRetirados: [],
  pagos: { 1: { '2026-10': { pagado: true, fechaPago: '2026-10-01', _editTs: T } } },
  asistencias: { 1: { '2026-10-01': 'P' } }, clases: { s1: [1] },
  gastos: [{ concepto: 'Arriendo', monto: 1, mes: '2026-10' }], gastosV: [{ id: 'g', concepto: 'Agua', monto: 3 }],
  otrosIngresos: [], recaudos: [{ id: 'r', nombre: 'Bus', aportes: { 1: { monto: 5, _editTs: T } } }],
  rifas: [{ id: 'f', nombre: 'Rifa', nums: { 1: { numeros: [7], pagados: { 7: '2026-10-01' }, _pagTs: { 7: T }, _editTs: T } } }],
  presentaciones: [], planificador: [], usosVestuario: [],
  vestuarios: [{ id: 'v', nombre: 'Falda', conjuntos: [{ cod: 'A1', estado: 'buena' }] }],
  extraDias: {}, diasCancelados: {}, nextId: 10, reciboSeq: 50,
  ...Object.fromEntries(['alumnos', 'alumnosRetirados', 'profesores', 'pagos', 'asistencias', 'clases', 'gastos', 'gastosV',
    'recaudos', 'rifas', 'vestuarios'].map(s => ['_ts_' + s, T]))
});
// Todo lo que puede pasar después del respaldo
function despues() {
  const d = base(), t = T + 1000;
  Object.assign(d.alumnos[0], { nombre: 'Ana María', _editTs: t });
  d.alumnos[0].abonos.a1 = { monto: 99, _editTs: t };
  d.alumnos[0].abonos.a3 = { monto: 30, _editTs: t };
  d.alumnosRetirados.push({ ...d.alumnos.pop(), _movTs: t });                       // Bea se retiró
  d.alumnos.push({ id: 3, nombre: 'Cata', _movTs: t }, { id: 4, nombre: 'Nueva', _editTs: t });
  d.alumnosRetirados = d.alumnosRetirados.filter(a => a.id !== 3);                  // Cata volvió
  d.pagos[1]['2026-10'] = { pagado: false, fechaPago: null, _editTs: t };
  d.pagos[1]['2026-11'] = { pagado: true, fechaPago: '2026-11-01', _editTs: t };
  d.asistencias[1]['2026-10-08'] = 'A';
  d.gastosV = []; d._borrados = { gastosV: { g: t } };
  d.gastos.push({ id: 'g_1', concepto: 'Luz', monto: 2, mes: '2026-11', _editTs: t });
  d.recaudos[0].aportes[1] = { monto: 1, _editTs: t }; d.recaudos[0].aportes[4] = { monto: 8, _editTs: t };
  d.rifas[0].nums[1] = { numeros: [7, 8], pagados: {}, _pagTs: { 7: t, 8: t }, _editTs: t };
  d.profesores[0].pagos.push({ id: 'p2', monto: 6 });
  d.vestuarios[0].conjuntos.push({ cod: 'B2', estado: 'buena' });
  d.clases.s2 = [2]; d.reciboSeq = 60;
  Object.keys(d).filter(k => k.startsWith('_ts_')).forEach(k => { d[k] = t; });
  return d;
}
function esIgualAlRespaldo(r, q) {
  const por = (l, id) => l.find(x => x.id === id);
  assert.deepEqual(r.alumnos.map(a => a.id).sort(), [1, 2], q);
  assert.deepEqual(r.alumnosRetirados.map(a => a.id), [3], q);
  assert.equal(por(r.alumnos, 1).nombre, 'Ana', q);
  assert.deepEqual(Object.entries(por(r.alumnos, 1).abonos).map(([k, a]) => [k, a.monto]).sort(), [['a1', 10], ['a2', 20]], q);
  assert.equal(r.pagos[1]['2026-10'].pagado, true, q);
  assert.equal(r.pagos[1]['2026-11'].pagado, false, q);
  assert.equal(r.asistencias[1]['2026-10-01'], 'P', q);
  assert.equal(r.asistencias[1]['2026-10-08'], '', q);
  assert.deepEqual(r.gastosV.map(g => g.id), ['g'], q);
  assert.deepEqual(r.gastos.map(g => g.concepto), ['Arriendo'], q);
  assert.deepEqual(Object.entries(r.recaudos[0].aportes).map(([k, a]) => [k, a.monto]), [['1', 5]], q);
  assert.deepEqual(r.rifas[0].nums[1].numeros, [7], q);
  assert.deepEqual(r.rifas[0].nums[1].pagados, { 7: '2026-10-01' }, q);
  assert.deepEqual(r.profesores[0].pagos.map(p => p.id), ['p1'], q);
  assert.deepEqual(r.vestuarios[0].conjuntos.map(c => c.cod), ['A1'], q);
  assert.deepEqual(r.clases, { s1: [1] }, q);
  assert.equal(r.reciboSeq, 60, 'el consecutivo de recibos no retrocede');
}

test('la importación deja la base como el respaldo, también tras sincronizar con un equipo que no la vio', () => {
  const hoy = despues(), otro = copia(hoy);
  const { db } = prepararImportacion(hoy, base(), T + 5000);
  esIgualAlRespaldo(db, 'recién importado');
  esIgualAlRespaldo(mergeDB(copia(db), copia(otro)), 'quien importó lee al otro');
  esIgualAlRespaldo(mergeDB(copia(otro), copia(db)), 'el otro lee al que importó');
});

test('restaurar la copia previa deshace la importación en todos los equipos', () => {
  const hoy = despues();
  const uno = prepararImportacion(hoy, base(), T + 5000).db;
  const dos = prepararImportacion(uno, copia(hoy), T + 9000);
  for (const r of [dos.db, mergeDB(copia(uno), copia(dos.db)), mergeDB(copia(dos.db), copia(uno)), mergeDB(copia(hoy), copia(dos.db))])
    assert.deepEqual(prepararImportacion(r, copia(hoy), T + 9999).resumen, []);
});

test('no modifica ni la base actual ni el archivo', () => {
  const a = despues(), b = base(), a0 = copia(a), b0 = copia(b);
  prepararImportacion(a, b, T + 5000);
  assert.deepEqual(a, a0); assert.deepEqual(b, b0);
});

test('importar lo mismo que ya hay no cambia nada', () => {
  assert.deepEqual(prepararImportacion(base(), base(), T + 5000).resumen, []);
});

test('el resumen cuenta lo que se agrega, cambia y quita', () => {
  const { resumen } = prepararImportacion(despues(), base(), T + 5000);
  const s = n => resumen.find(r => r.seccion === n);
  assert.deepEqual([s('alumnos').agrega, s('alumnos').cambia, s('alumnos').quita], [['Bea'], ['Ana'], ['Cata', 'Nueva']]);
  assert.deepEqual([s('pagos').agrega.length, s('pagos').quita.length], [1, 1]);
  assert.deepEqual(s('gastosV').agrega, ['Agua']);
});

test('una sección que no viene en el archivo se conserva y se avisa', () => {
  const viejo = base(); delete viejo.rifas;
  const hoy = despues();
  assert.deepEqual(prepararImportacion(hoy, viejo, T + 5000).db.rifas, hoy.rifas);
  assert.match(validarImportacion(viejo).avisos.join(), /Rifas/);
});

test('la foto que solo está en este equipo no se pierde al importar', () => {
  const hoy = despues(); hoy.alumnos[0].foto = 'data:x';
  assert.equal(prepararImportacion(hoy, base(), T + 5000).db.alumnos.find(a => a.id === 1).foto, 'data:x');
});

test('se rechazan los archivos que no son un respaldo sano', () => {
  const mal = [null, [], 'x', {}, { alumnos: {} }, { alumnos: [] }, { ...base(), alumnos: [null] }, { ...base(), alumnos: [{ id: 1 }] },
    { ...base(), alumnos: [{ nombre: 'Sin id' }] }, { ...base(), pagos: [] }, { ...base(), pagos: { 1: { octubre: {} } } },
    { ...base(), pagos: { 1: { '2026-10': true } } }, { ...base(), rifas: 'x' }, { ...base(), asistencias: { 1: 'P' } }];
  mal.forEach((j, i) => assert.ok(validarImportacion(j).errores.length, 'caso ' + i));
  assert.deepEqual(validarImportacion(base()), { errores: [], avisos: [] });
});
