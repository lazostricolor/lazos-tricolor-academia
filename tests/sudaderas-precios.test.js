// Los precios de la sudadera viven en dos sitios: sudaderas.js (lo que ve el papá)
// y firestore.rules (lo que la base acepta). Si no coinciden, nadie puede elegir talla.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const leer = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('los precios de firestore.rules son los mismos de TALLAS en sudaderas.js', () => {
  const tallas = vm.runInNewContext(leer('sudaderas.js') + '\n;JSON.stringify(Sudaderas.TALLAS)');
  const esperado = Object.fromEntries(Object.entries(JSON.parse(tallas)).map(([t, p]) => [t, p.total]));
  const bloque = leer('firestore.rules').match(/function preciosSudadera\(\)\s*\{\s*return \{([\s\S]*?)\}/)[1];
  const reglas = Object.fromEntries([...bloque.matchAll(/'([^']+)':\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
  assert.deepEqual(reglas, esperado);
});

test('esc() neutraliza HTML y comillas', () => {
  const s = vm.runInNewContext(leer('sudaderas.js') + '\n;Sudaderas.esc(\'"><img src=x onerror=1>\')');
  assert.equal(/[<>"]/.test(s), false);
});
