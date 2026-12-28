// Fotos: ninguna se pierde ni se pisa sin saber cuál es la más reciente.
const { test } = require('node:test');
const assert = require('node:assert/strict');
globalThis.FB_URL = 'https://x/academias/a/datos/principal';
const { huellaFoto, decidirFoto, alumnaEliminada } = require('../js/fotos.js');

test('la huella distingue fotos que cambian en un solo carácter', () => {
  const f = 'data:image/jpeg;base64,' + 'A'.repeat(50000), vistas = new Set([huellaFoto(f)]);
  for (let i = 30; i < 50000; i += 500) vistas.add(huellaFoto(f.slice(0, i) + 'B' + f.slice(i + 1)));
  assert.equal(vistas.size, 101);
  assert.equal(huellaFoto(f), huellaFoto(f.slice()));
});

test('una foto vieja de fecha desconocida nunca reemplaza a la de la nube', () => {
  assert.equal(decidirFoto({ h: 'a', ts: 0 }, undefined), 'subir');
  assert.equal(decidirFoto({ h: 'a', ts: 0 }, { h: 'a', ts: 5 }), 'ya-esta');
  assert.equal(decidirFoto({ h: 'a', ts: 0 }, { h: 'b', ts: 0 }), 'guardar-aparte');
  assert.equal(decidirFoto({ h: 'a', ts: 4 }, { h: 'b', ts: 5 }), 'guardar-aparte');
  assert.equal(decidirFoto({ h: 'a', ts: 6 }, { h: 'b', ts: 5 }), 'reemplazar');
});

test('la foto en la nube solo se borra si la alumna se quitó del archivo, no por una importación', () => {
  const quitada = { alumnos: [], alumnosRetirados: [], alumnosHistoricas: [{ id: 1 }], _borrados: { alumnosRetirados: { 1: 5 } } };
  assert.equal(alumnaEliminada(quitada, '1'), true);
  assert.equal(alumnaEliminada({ ...quitada, alumnosHistoricas: [] }, 1), false);
  assert.equal(alumnaEliminada({ ...quitada, alumnos: [{ id: 1 }] }, 1), false);
  assert.equal(alumnaEliminada({ ...quitada, _borrados: { alumnosRetirados: { 1: -9 } } }, 1), false);
  assert.equal(alumnaEliminada({}, 1), false);
});
