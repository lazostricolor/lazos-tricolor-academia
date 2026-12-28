const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { MENU_PANEL, seccionesDelMenu } = require('../js/menu.js');
const leer = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('cada opción del menú abre una sección o página que existe', () => {
  const admin = leer('admin.html');
  for(const o of MENU_PANEL.flatMap(g => g.opciones)){
    if(o.sec) assert.ok(admin.includes('id="sec-' + o.sec + '"'), 'falta la sección ' + o.sec);
    else assert.ok(fs.existsSync(path.join(__dirname, '..', o.url)), 'falta la página ' + o.url);
  }
});
test('todas las secciones de admin.html están en el menú', () => {
  const enAdmin = [...leer('admin.html').matchAll(/id="sec-([a-z]+)" class="section/g)].map(m => m[1]);
  assert.ok(enAdmin.length > 10);
  assert.deepStrictEqual(enAdmin.sort(), seccionesDelMenu().sort());
});
test('rumba usa la misma cuenta del panel', () => {
  const panel = leer('js/state.js').match(/ADMIN_EMAIL = '([^']+)'/)[1];
  assert.strictEqual(leer('rumba.html').match(/cuentaPanel: '([^']+)'/)[1], panel);
});
