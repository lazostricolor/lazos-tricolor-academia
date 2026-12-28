// Los abonos del estado de cuenta deben verse igual en Mensualidades, Dashboard,
// Finanzas, Alumnas y el recibo: todas leen estadoMes() (js/estado-cuenta.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const js = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');

// Hoy es noviembre de 2026; la alumna ingresó en agosto (mensualidad 70.000)
function preparar(alumna, pagos) {
  const ctx = vm.createContext({
    console, Date, window: {},
    document: { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) }
  });
  for (const f of ['state.js', 'utils.js', 'estado-cuenta.js']) vm.runInContext(js(f), ctx, { filename: f });
  vm.runInContext('getMesHoy=()=>"2026-11";DB.alumnos=[' + JSON.stringify({ id: 1, nombre: 'Prueba', fechaIngreso: '2026-08-01', ...alumna }) +
    '];DB.pagos=' + JSON.stringify({ 1: pagos || {} }), ctx);
  return mk => JSON.parse(vm.runInContext('JSON.stringify(estadoMes(DB.alumnos[0],' + JSON.stringify(mk) + '))', ctx));
}
const abonos = (...m) => ({ abonos: Object.fromEntries(m.map((x, i) => ['ab' + i, { fecha: '2026-09-1' + i, monto: x }])) });

test('sin abonos, un mes se comporta como siempre', () => {
  const e = preparar({}, { '2026-08': { pagado: true, fechaPago: '2026-08-03' }, '2026-09': { pagado: true, beca: true } });
  assert.deepEqual([e('2026-08').pagado, e('2026-08').abonado, e('2026-08').saldo, e('2026-08').fechaPago], [true, 70000, 0, '2026-08-03']);
  assert.equal(e('2026-09').abonado, 35000);
  assert.deepEqual([e('2026-10').pagado, e('2026-10').abonado, e('2026-10').saldo], [false, 0, 70000]);
});

test('un mes cubierto con abonos queda pagado y el siguiente muestra lo que falta', () => {
  const e = preparar(abonos(50000, 50000));
  assert.deepEqual([e('2026-08').pagado, e('2026-08').manual, e('2026-08').saldo, e('2026-08').fechaPago], [true, false, 0, '2026-09-11']);
  assert.deepEqual([e('2026-09').pagado, e('2026-09').abonado, e('2026-09').saldo], [false, 30000, 40000]);
  assert.equal(e('2026-10').abonado, 0);
});

test('lo repartido entre los meses nunca supera lo abonado', () => {
  const e = preparar(abonos(100000), { '2026-09': { pagado: true } });
  const deAbonos = ['2026-08', '2026-10', '2026-11'].reduce((s, mk) => s + e(mk).abonado, 0);
  assert.equal(deAbonos, 100000);
});

test('un mes futuro no se cubre con abonos de este año', () => {
  assert.equal(preparar(abonos(900000))('2026-12').abonado, 0);
});
