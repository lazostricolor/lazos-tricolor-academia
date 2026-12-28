// Registro único de gastos (js/gastos.js): los viejos de Finanzas (DB.gastos) y los
// de Gastos (DB.gastosV) se ven juntos, sin perder ni duplicar ninguno.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const js = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');

function panel(db) {
  const campos = {}, avisos = [];
  const ctx = vm.createContext({
    console, Date, window: {}, confirm: () => true,
    document: { querySelectorAll: () => [], getElementById: id => (campos[id] = campos[id] || { value: '', classList: { add() {}, remove() {} } }), createElement: () => ({}) }
  });
  for (const f of ['state.js', 'utils.js', 'merge.js', 'gastos.js']) vm.runInContext(js(f), ctx, { filename: f });
  Object.assign(ctx, { tsSeccion() {}, saveAll() {}, guardarConAviso() {}, renderSection() {}, renderGastosV() {} });
  vm.runInContext('toast=m=>_avisos.push(m);marcarBorrado=(a,i)=>marcarBorradoEn(DB,a,i);Object.assign(DB,' + JSON.stringify(db) + ')', Object.assign(ctx, { _avisos: avisos }));
  return {
    avisos, ver: e => JSON.parse(vm.runInContext('JSON.stringify(' + e + ')', ctx)), correr: e => vm.runInContext(e, ctx),
    llenar: v => Object.keys(v).forEach(k => { ctx.document.getElementById('gv-' + k).value = v[k]; })
  };
}
const base = () => ({
  gastos: [{ mes: '2026-12', concepto: 'Arriendo', monto: 300000 }, { id: 'g_1', mes: '2026-12', concepto: 'Luz', monto: 80000 }],
  gastosV: [{ id: '100', concepto: 'Pago luz', fecha: '2026-12-10', monto: 80000, cat: 'Servicios', mes: '2026-12' }, { id: '101', concepto: 'Agua', fecha: '2026-11-10', monto: 5, cat: 'Servicios', mes: '2026-11' }]
});

test('el mes suma los gastos de las dos listas', () => {
  const p = panel(base());
  assert.equal(p.ver("gastosDelMes('2026-12')").length, 3);
  assert.equal(p.ver("totalGastosRegistrados('2026-12')"), 460000);
});

test('editar un gasto viejo lo cambia donde está, sin copiarlo a la otra lista', () => {
  const p = panel(base());
  p.correr("abrirModalGastoV('g_1')");
  p.llenar({ concepto: 'Luz diciembre', fecha: '2026-12-09', monto: '81000', cat: 'Servicios' });
  p.correr('guardarGastoV()');
  const db = p.ver('DB');
  assert.equal(db.gastosV.length, 2);
  assert.deepEqual([db.gastos.length, db.gastos[1].id, db.gastos[1].monto, db.gastos[1].cat], [2, 'g_1', 81000, 'Servicios']);
});

test('un gasto nuevo va a la lista única y eliminar uno viejo deja su lápida', () => {
  const p = panel(base());
  p.correr("abrirModalGastoV(null,'2026-12')");
  p.llenar({ concepto: 'Escoba', fecha: '2026-12-11', monto: '9000', cat: 'Limpieza' });
  p.correr("guardarGastoV();eliminarGastoV('g_1')");
  const db = p.ver('DB');
  assert.deepEqual([db.gastos.length, db.gastosV.length], [1, 3]);
  assert.ok(db._borrados.gastos.g_1 > 0);
});

test('señala el mismo valor anotado en las dos listas, sin tocar nada', () => {
  const p = panel(base());
  p.correr("gastosDelMes('2026-12')");
  assert.deepEqual(p.ver("[..._posiblesRepetidos('2026-12')]").sort(), ['100', 'g_1']);
  assert.equal(p.ver('DB').gastosV.length, 2);
});
