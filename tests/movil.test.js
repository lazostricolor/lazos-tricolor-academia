const test = require('node:test');
const assert = require('node:assert');
const { etiquetasDeFila } = require('../js/movil.js');

test('cada celda recibe el título de su columna', () => {
  assert.deepStrictEqual(etiquetasDeFila(['Alumna','Valor','Estado'], [1,1,1]), ['Alumna','Valor','Estado']);
});
test('una celda que ocupa varias columnas no corre los títulos siguientes', () => {
  assert.deepStrictEqual(etiquetasDeFila(['Alumna','Talla','Total','Pagado','Saldo','Estado','Acciones'], [1,1,3,1,1]),
    ['Alumna','Talla','','Estado','Acciones']);
});
