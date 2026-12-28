// Lista de cobro por WhatsApp (js/cobros.js) y fusión de los avisos entre equipos.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
console.log = () => {};
const { mergeDB } = require('../js/merge.js');
const js = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');

// Hoy es noviembre de 2026; mensualidad 70.000
function cobros(mk, alumnos, pagos = {}, avisosCobro) {
  const ctx = vm.createContext({
    console, Date, window: {},
    document: { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) }
  });
  for (const f of ['state.js', 'utils.js', 'estado-cuenta.js', 'reinscripcion.js', 'cobros.js']) vm.runInContext(js(f), ctx, { filename: f });
  vm.runInContext('getMesHoy=()=>"2026-11";Object.assign(DB,' + JSON.stringify({ alumnos, pagos, avisosCobro }) + ')', ctx);
  return JSON.parse(vm.runInContext(`JSON.stringify(cobrosDelMes("${mk}").map(c=>({id:c.a.id,saldo:c.saldo,num:c.num,avisada:c.avisada,msg:_mensajeCobro(c,"${mk}")})))`, ctx));
}
const al = (id, extra) => ({ id, nombre: 'Prueba ' + id, fechaIngreso: '2026-11-01', telefono: '300 000 000' + id, ...extra });

test('la lista trae solo a quien debe, con beca y abonos descontados', () => {
  const r = cobros('2026-11', [
    al(1), al(2), al(3),
    al(4, { abonos: { x: { fecha: '2026-11-05', monto: 30000 } } }),
    al(5, { abonos: { x: { fecha: '2026-11-05', monto: 70000 } } }),
    al(6, { telefono: '' })
  ], { 2: { '2026-11': { pagado: true } }, 3: { '2026-11': { beca: true } } });
  assert.deepEqual(r.map(c => [c.id, c.saldo, c.num]), [
    [1, 70000, '573000000001'], [3, 35000, '573000000003'], [4, 40000, '573000000004'], [6, 70000, '']
  ]);
  assert.match(r[2].msg, /el saldo de tu mensualidad de \*Noviembre 2026\* por \*\$40[.,]000\*/);
  assert.doesNotMatch(r[0].msg, /saldo/);
});

test('un mes futuro se puede cobrar por adelantado', () => {
  assert.deepEqual(cobros('2027-02', [al(1)]).map(c => c.saldo), [70000]);
});

test('una marca quitada (negativa) cuenta como no avisada', () => {
  const r = cobros('2026-11', [al(1), al(2)], {}, { '2026-11': { 1: 500, 2: -600 } });
  assert.deepEqual(r.map(c => c.avisada), [500, 0]);
});

test('los avisos de dos equipos se suman y el movimiento más reciente manda', () => {
  const A = { avisosCobro: { '2026-11': { 1: 100, 2: 100, 3: -300 } }, _ts_avisosCobro: 300 };
  const B = { avisosCobro: { '2026-11': { 2: -200, 3: 100, 4: 400 }, '2026-10': { 1: 50 } }, _ts_avisosCobro: 400 };
  const esperado = { '2026-11': { 1: 100, 2: -200, 3: -300, 4: 400 }, '2026-10': { 1: 50 } };
  for (const r of [mergeDB(A, B), mergeDB(B, A)]) {
    assert.deepEqual(r.avisosCobro, esperado);
    assert.equal(r._ts_avisosCobro, 400);
  }
});

test('avisar en un equipo no borra el pago marcado en otro', () => {
  const pago = { pagado: true, fechaPago: '2026-11-03', _editTs: 100 };
  const r = mergeDB({ avisosCobro: { '2026-11': { 1: 900 } }, _ts_avisosCobro: 900, pagos: {} }, { pagos: { 1: { '2026-11': pago } }, _ts_pagos: 100 });
  assert.deepEqual(r.pagos[1]['2026-11'], pago);
  assert.equal(r.avisosCobro['2026-11'][1], 900);
});
