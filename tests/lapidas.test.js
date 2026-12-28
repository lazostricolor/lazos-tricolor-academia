// Dos equipos sin sincronizar: lo borrado no vuelve y lo registrado no se pierde.
// Cada caso se prueba en los dos sentidos: da igual quién sincronice primero.
const { test } = require('node:test');
const assert = require('node:assert/strict');
console.log = () => {};
console.warn = () => {};
const { mergeDB, marcarBorradoEn, restaurarBorrados, ambitoAnidado, conIds } = require('../js/merge.js');

const copia = o => JSON.parse(JSON.stringify(o));
const T = 1790000000000;   // hora base
// Fusiona A con B y B con A, y revisa el resultado de ambos
function enAmbos(a, b, revisar) {
  revisar(mergeDB(copia(a), copia(b)), 'A lee la nube de B');
  revisar(mergeDB(copia(b), copia(a)), 'B lee la nube de A');
}

for (const s of ['gastos', 'gastosV', 'otrosIngresos', 'planificador', 'presentaciones', 'recaudos', 'rifas',
  'vestuarios', 'usosVestuario', 'alumnosRetirados', 'profesores', 'profesoresRetirados']) {
  test(`${s}: lo eliminado en un equipo no revive al sincronizar con otro`, () => {
    const a = { [s]: [{ id: 'x' }, { id: 'y' }], ['_ts_' + s]: T };
    const b = copia(a);
    a[s] = a[s].filter(i => i.id !== 'x');
    a['_ts_' + s] = T + 10;
    marcarBorradoEn(a, s, 'x', T + 10);
    enAmbos(a, b, (r, q) => assert.deepEqual(r[s].map(i => i.id), ['y'], q));
    // aunque el otro equipo haya tocado la misma sección después
    b[s].push({ id: 'z' }); b['_ts_' + s] = T + 20;
    enAmbos(a, b, (r, q) => assert.deepEqual(r[s].map(i => i.id).sort(), ['y', 'z'], q));
  });
}

test('eliminar el último registro también se propaga (la lista vacía ya no se "rescata")', () => {
  const a = { gastosV: [], _ts_gastosV: T + 10 };
  marcarBorradoEn(a, 'gastosV', 'x', T + 10);
  enAmbos(a, { gastosV: [{ id: 'x' }], _ts_gastosV: T }, r => assert.equal(r.gastosV.length, 0));
});

test('editar después de que otro lo borró: se conserva la edición', () => {
  const a = { gastosV: [], _ts_gastosV: T + 10 };
  marcarBorradoEn(a, 'gastosV', 'x', T + 10);
  enAmbos(a, { gastosV: [{ id: 'x', _editTs: T + 20 }], _ts_gastosV: T + 20 }, r => assert.equal(r.gastosV.length, 1));
});

test('importar un respaldo recupera lo borrado y sobrevive a la lápida de la nube', () => {
  const nube = { gastosV: [], _ts_gastosV: T + 10, recaudos: [{ id: 'r', aportes: {} }], _ts_recaudos: T };
  marcarBorradoEn(nube, 'gastosV', 'x', T + 10);
  marcarBorradoEn(nube, ambitoAnidado('recaudos', 'r', 'aportes'), '7', T + 10);
  const local = copia(nube);
  local.gastosV = [{ id: 'x' }]; local._ts_gastosV = T + 20;
  local.recaudos = [{ id: 'r', aportes: { 7: { monto: 5 } } }]; local._ts_recaudos = T + 20;
  restaurarBorrados(local, T + 20);
  enAmbos(local, nube, r => {
    assert.equal(r.gastosV.length, 1);
    assert.equal(r.recaudos[0].aportes[7].monto, 5);
  });
});

test('las lápidas de más de un año se limpian', () => {
  const db = {};
  marcarBorradoEn(db, 'rifas', 'vieja', T);
  marcarBorradoEn(db, 'gastosV', 'nueva', T + 366 * 864e5);
  assert.deepEqual(Object.keys(db._borrados), ['gastosV']);
});

test('gastos de Finanzas sin id: dos equipos registran uno cada uno y quedan los dos', () => {
  const viejos = [{ mes: '2026-12', concepto: 'Arriendo', monto: 1 }, { mes: '2026-12', concepto: 'Agua', monto: 2 }];
  const a = { gastos: [...viejos, { id: 'g_1', concepto: 'Luz', monto: 3 }], _ts_gastos: T + 1 };
  const b = { gastos: [...viejos, { id: 'g_2', concepto: 'Gas', monto: 4 }], _ts_gastos: T + 2 };
  enAmbos(a, b, r => assert.deepEqual(r.gastos.map(g => g.concepto).sort(), ['Agua', 'Arriendo', 'Gas', 'Luz']));
});

test('dos gastos viejos idénticos siguen siendo dos, y borrar uno deja uno', () => {
  const g = { mes: '2026-12', concepto: 'Bus', monto: 5 };
  const b = { gastos: [g, g], _ts_gastos: T };
  const a = { gastos: conIds([g, g], ['concepto', 'monto', 'mes']), _ts_gastos: T };
  enAmbos(a, b, r => assert.equal(r.gastos.length, 2));
  const [borrado] = a.gastos.splice(0, 1);
  a._ts_gastos = T + 1;
  marcarBorradoEn(a, 'gastos', borrado.id, T + 1);
  enAmbos(a, b, r => assert.equal(r.gastos.length, 1));
});

test('aportes de alumnas distintas al mismo recaudo: se conservan los dos', () => {
  const cero = { monto: 0, pagado: false };
  const rec = ap => ({ recaudos: [{ id: 'r', nombre: 'Viaje', _editTs: 1, aportes: ap }] });
  const a = { ...rec({ 1: { monto: 10, _editTs: T + 1 }, 2: cero }), _ts_recaudos: T + 1 };
  const b = { ...rec({ 1: cero, 2: { monto: 20, _editTs: T + 2 } }), _ts_recaudos: T + 2 };
  enAmbos(a, b, r => {
    assert.equal(r.recaudos[0].aportes[1].monto, 10);
    assert.equal(r.recaudos[0].aportes[2].monto, 20);
  });
});

test('abonos de mensualidad: dos simultáneos quedan; el eliminado no vuelve, ni si la alumna se archivó', () => {
  const al = ab => ({ id: 5, nombre: 'Prueba', _editTs: T, abonos: ab });
  const viejo = { monto: 1, _editTs: T - 5 };
  const a = { alumnos: [al({ n1: { monto: 2, _editTs: T + 1 } })], alumnosRetirados: [], _ts_alumnos: T + 1 };
  marcarBorradoEn(a, ambitoAnidado('alumnos', 5, 'abonos'), 'v', T + 1);
  const b = { alumnos: [al({ v: viejo, n2: { monto: 3, _editTs: T + 2 } })], alumnosRetirados: [], _ts_alumnos: T + 2 };
  enAmbos(a, b, r => assert.deepEqual(Object.keys(r.alumnos[0].abonos).sort(), ['n1', 'n2']));
  const c = { alumnos: [], alumnosRetirados: [{ ...b.alumnos[0], _movTs: T + 3 }], _ts_alumnos: T + 3, _ts_alumnosRetirados: T + 3 };
  enAmbos(a, c, r => {
    assert.equal(r.alumnos.length, 0);
    assert.deepEqual(Object.keys(r.alumnosRetirados[0].abonos).sort(), ['n1', 'n2']);
  });
});

test('rifas: pagos simultáneos de números distintos, asignaciones nuevas y personas quitadas', () => {
  const rifa = nums => ({ rifas: [{ id: 'f', nums }] });
  const a = { ...rifa({
    1: { numeros: ['07', '08'], pagados: { '07': '2026-12-01' }, _pagTs: { 7: T + 1 } },
    3: { numeros: ['30'], pagados: {}, _editTs: T + 1 }
  }), _ts_rifas: T + 1 };
  marcarBorradoEn(a, ambitoAnidado('rifas', 'f', 'nums'), '2', T + 1);
  const b = { ...rifa({
    1: { numeros: ['07', '08'], pagados: { '08': '2026-12-02' }, _pagTs: { 8: T + 2 } },
    2: { numeros: ['20'], pagados: {} },
    ext_4: { numeros: ['40'], pagados: {}, _editTs: T + 2 }
  }), _ts_rifas: T + 2 };
  enAmbos(a, b, r => {
    const n = r.rifas[0].nums;
    assert.deepEqual(Object.keys(n).sort(), ['1', '3', 'ext_4']);
    assert.deepEqual(n[1].pagados, { '07': '2026-12-01', '08': '2026-12-02' });
  });
});

test('rifas: desmarcar un pago gana si es lo más reciente; el dato viejo pagado="pagado" no se pierde', () => {
  const a = { rifas: [{ id: 'f', nums: { 1: { numeros: ['5'], pagados: {}, _pagTs: { 5: T + 9 } }, 2: { numeros: ['6'], pagado: 'pagado', fechaPago: '2026-01-01' } } }], _ts_rifas: T };
  const b = { rifas: [{ id: 'f', nums: { 1: { numeros: ['5'], pagados: { 5: 'x' }, _pagTs: { 5: T } }, 2: { numeros: ['6'], pagado: 'pagado', fechaPago: '2026-01-01' } } }], _ts_rifas: T + 5 };
  enAmbos(a, b, r => {
    assert.deepEqual(r.rifas[0].nums[1].pagados, {});
    assert.deepEqual(r.rifas[0].nums[2].pagados, { 6: '2026-01-01' });
  });
});

test('pagos a un profesor y conjuntos de vestuario: también se fusionan uno por uno', () => {
  const v = { fecha: '2026-11-01', monto: 100, clases: 2, nota: '' };
  const a = { profesores: [{ id: 1, pagos: [v, { id: 'p1', monto: 1, _editTs: T + 1 }] }], _ts_profesores: T + 1,
    vestuarios: [{ id: 'v', conjuntos: [{ cod: 'C-1', estado: 'dano', _editTs: T + 1 }, { cod: 'C-2' }] }], _ts_vestuarios: T + 1 };
  const b = { profesores: [{ id: 1, pagos: [v, { id: 'p2', monto: 2, _editTs: T + 2 }] }], _ts_profesores: T + 2,
    vestuarios: [{ id: 'v', conjuntos: [{ cod: 'C-1', estado: 'buena' }, { cod: 'C-2' }, { cod: 'C-3', _editTs: T + 2 }] }], _ts_vestuarios: T + 2 };
  enAmbos(a, b, r => {
    assert.deepEqual(r.profesores[0].pagos.map(p => p.monto).sort((x, y) => x - y), [1, 2, 100]);
    assert.deepEqual(r.vestuarios[0].conjuntos.map(c => c.cod).sort(), ['C-1', 'C-2', 'C-3']);
    assert.equal(r.vestuarios[0].conjuntos.find(c => c.cod === 'C-1').estado, 'dano');
  });
});

test('una vez sincronizados, volver a fusionar no cambia nada (no hay subidas en bucle)', () => {
  const a = { recaudos: [{ id: 'r', aportes: { 1: { monto: 1, _editTs: 5 } } }], _ts_recaudos: T + 1,
    profesores: [{ id: 1, pagos: [{ fecha: 'a', monto: 1 }, { id: 'q', _editTs: 3 }] }], _ts_profesores: T, gastos: [{ concepto: 'x', monto: 1 }], _ts_gastos: T };
  const b = { recaudos: [{ id: 'r', aportes: { 2: { monto: 2, _editTs: 6 } } }], _ts_recaudos: T + 2,
    profesores: [{ id: 1, pagos: [{ id: 'w', _editTs: 4 }, { fecha: 'a', monto: 1 }] }], _ts_profesores: T + 3, gastos: [{ concepto: 'x', monto: 1 }], _ts_gastos: T };
  const nube = mergeDB(copia(a), copia(b));
  const enB = mergeDB(copia(b), copia(nube));
  assert.deepEqual(enB, nube);
  assert.deepEqual(mergeDB(copia(enB), copia(nube)), nube);
});
