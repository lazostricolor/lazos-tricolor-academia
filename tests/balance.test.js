// Balance único (js/balance.js): qué suma cada fuente y en qué mes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const js = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function panel(db, { sud, rumba } = {}) {
  const ctx = vm.createContext({
    console, Date, window: {}, localStorage: { getItem: () => null, setItem() {} },
    document: { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) }
  });
  for (const f of ['state.js', 'utils.js', 'merge.js', 'estado-cuenta.js', 'profesores.js', 'gastos.js', 'ingresos.js', 'recaudos.js', 'rumba-dash.js'])
    vm.runInContext(js('js/' + f), ctx, { filename: f });
  vm.runInContext(js('sudaderas.js') + js('sudaderas-admin.js') + js('js/balance.js'), ctx);
  vm.runInContext(`getMesHoy=()=>"2026-12";Object.assign(DB,${JSON.stringify(db)});
    BALANCE.sud=${JSON.stringify(sud || null)};RUMBA_DASH.datos=${JSON.stringify(rumba || null)};BALANCE.leidoEn=1`, ctx);
  return e => JSON.parse(vm.runInContext('JSON.stringify(' + e + ')', ctx));
}
const valor = (lista, nombre) => lista.find(x => x.nombre === nombre).valor;

test('rifas: cuenta cada número pagado en el mes de su pago', () => {
  const b = panel({ rifas: [{ id: '1', valorNum: 5000, nums: {
    1: { numeros: ['01', '02', '03'], pagados: { '01': '2026-12-03', '02': '2026-11-30' } },
    ext_1: { numeros: ['10', '11'], pagado: 'pagado', fechaPago: '2026-12-09' },   // formato viejo
    2: { numeros: ['20'], pagado: 'pagado' }                                         // pagado sin fecha
  } }] });
  assert.equal(valor(b("balanceMes('2026-12')").ingresos, 'Rifas'), 15000);
  assert.equal(valor(b("balanceMes('2026-11')").ingresos, 'Rifas'), 5000);
  assert.match(b("balanceMes('2026-12')").avisos.join(), /5\.000 de rifas no suman/);
});

test('recaudos: por fecha del aporte; la boletería es de los organizadores y no suma', () => {
  const b = panel({ recaudos: [
    { id: '1', modo: 'aporte', aportes: { 1: { monto: 15000, fecha: '2026-12-05' }, 2: { monto: 20000, fecha: '2026-11-29' }, 3: { monto: 0, fecha: '' } } },
    { id: '2', modo: 'boleteria', valorBoleta: 10000, aportes: { 1: { monto: 30000, cantidad: 3, fecha: '2026-12-06' } } }
  ] })("balanceMes('2026-12')");
  assert.equal(valor(b.ingresos, 'Recaudos'), 15000);
  assert.match(b.avisos.join(), /30\.000 de boletería/);
});

test('honorarios: valor de cada profesor, 50.000 si no tiene, y los retirados cuentan', () => {
  const b = panel({
    profesores: [{ id: 1, valorClase: 40000 }, { id: 2 }], profesoresRetirados: [{ id: 3, valorClase: 60000 }, { id: 1, valorClase: 1 }],
    clases: { 1: { '2026-12-07_2026-12-13': 3 }, 2: { '2026-12-07_2026-12-13': 1 }, 3: { '2026-12-14_2026-12-20': 2, '2026-11-02_2026-11-08': 1 } }
  });
  assert.equal(b("honorariosMes('2026-12')"), 120000 + 50000 + 120000);
  assert.equal(b("honorariosMes('2026-11')"), 60000);
});

test('rumba: todo lo pagado menos el honorario semanal, sin pagos anulados al leer', () => {
  const b = panel({}, { sud: { ingresos: { '2026-12': 30000 }, gastos: { '2026-12': 10000, '': 793399 } }, rumba: {
    alumnas: [], asistencias: [], pagos: [{ fecha: '2020-12-02', monto: 12000, metodo: 'efectivo' }, { fecha: '2020-12-09', monto: 40000, metodo: 'transferencia' }] } });
  const m = b("balanceMes('2020-12')");
  assert.equal(valor(m.ingresos, 'Rumba'), 52000);
  assert.equal(valor(m.gastos, 'Honorarios de rumba'), 400000);          // lunes 7, 14, 21 y 28
  assert.equal(m.ganancia, m.totalIngresos - m.totalGastos);
  assert.deepEqual(m.faltan, []);
  assert.match(m.avisos.join(), /793\.399 de costos de sudaderas/);
});

test('si falta una fuente, el balance lo dice en vez de darse por completo', () => {
  assert.equal(panel({})("textoFaltan(balanceMes('2026-12'))"), 'Sin sumar sudaderas ni rumba: no se pudo leer');
});

test('avisa de posibles dobles anotaciones sin descontarlas', () => {
  const b = panel({
    profesores: [{ id: 1, nombre: 'Prueba Inventada Uno', valorClase: 1 }],
    otrosIngresos: [{ id: '1', mes: '2026-12', concepto: 'RIFA diciembre', monto: 50000 }, { id: '2', mes: '2026-12', concepto: 'Donación tarifa', monto: 7000 }],
    gastosV: [{ id: '3', mes: '2026-12', concepto: 'Pago Prueba Inventada', monto: 90000 }, { id: '4', mes: '2026-12', concepto: 'Agua', nota: 'honorários', monto: 1000 },
      { id: '5', mes: '2026-12', concepto: 'Regalo para Prueba', monto: 2000 }]
  });
  const m = b("balanceMes('2026-12')"), dobles = b("avisosDobles('2026-12')");
  assert.equal(valor(m.ingresos, 'Otros ingresos'), 57000);
  assert.equal(valor(m.gastos, 'Gastos registrados'), 93000);
  assert.equal(dobles.length, 2);
  assert.match(dobles[0], /RIFA diciembre/);
  assert.doesNotMatch(dobles[0], /tarifa/);
  assert.match(dobles[1], /Pago Prueba Inventada.*Agua/);
  assert.doesNotMatch(dobles[1], /Regalo/);
  assert.deepEqual(b("avisosDobles('2026-11')"), []);
});

test('las telas entran en noviembre de 2026 y se avisa que la fecha es aproximada', () => {
  const b = panel({}, { sud: { ingresos: {}, gastos: { '2026-11': 793399 } } });
  assert.deepEqual(b("Sudaderas.COSTOS.TELAS.map(t=>t.fecha)"), ['2026-11-01', '2026-11-01']);
  assert.match(b("balanceMes('2026-11')").avisos.join(), /793\.399 de telas.*aproximada/);
  assert.doesNotMatch(b("balanceMes('2026-12')").avisos.join(), /aproximada/);
});
