# Academia de Danzas Lazos Tricolor — Panel Administrativo

Aplicación web modular. Firebase Firestore (REST) + Chart.js + GitHub Pages.

## Dirección

Publicado con GitHub Pages en **https://app.academialazostricolor.com** (archivo `CNAME`).

- `/` (`index.html`) solo redirige: al **panel** (con su sección si el enlace la trae:
  `#pagos`, `#alumnos`…). Solo los enlaces de una coreografía (`#c=…`) van a Coreografías.
- `/admin.html` → panel administrativo · `/coreografias.html` · `/ensayo.html` · `/metronomo.html`

Configuración (una sola vez):
1. DNS del dominio: registro **CNAME** `app` → `lazostricolor.github.io`.
2. GitHub → Settings → Pages → Custom domain `app.academialazostricolor.com` + **Enforce HTTPS**.
3. Firebase → Authentication → Configuración → Dominios autorizados: agregar
   `app.academialazostricolor.com` (si no, falla el login con Google y con celular).

## Estructura

```
index.html          Entrada del sitio: redirige al panel (o a Coreografías con #c=)
admin.html          Panel: login, sidebar, secciones y modales
styles.css          Todos los estilos (menos el menú)
menu.css            Aspecto del menú izquierdo (admin, sudaderas y rumba)
rumba.html          Rumba. La administración la ve dentro del panel; el profesor, sola
js/
  state.js          Constantes (precios, categorías, URLs) y el objeto DB
  utils.js          Fechas, formato COP, toast, helpers de modales, reloj
  movil.js          Tablas como tarjetas en el celular (lo demás está en styles.css, sección CELULAR)
  auth.js           Login con Google (Firebase Auth) y token para Firestore
  merge.js          ⚠️ NÚCLEO CRÍTICO — mergeDB y fusión por id (probado con npm test)
  firebase.js       ⚠️ NÚCLEO CRÍTICO — sync, guardado con control de versión, snapshots
  menu.js           Opciones del menú izquierdo: se cambian aquí y salen en admin.html, panel-sudaderas.html y rumba.html
  navegacion.js     Cambio de sección y navegación de meses
  dashboard.js      Dashboard
  alumnos.js        Alumnas
  pagos.js          Mensualidades
  cobros.js         Lista de cobro por WhatsApp y marca de «avisada»
  asistencias.js    Asistencias y ranking
  profesores.js     Profesores y honorarios
  balance.js        Balance mensual único: ingresos, gastos y ganancia (Dashboard y Finanzas)
  finanzas.js       Finanzas
  presentaciones.js Presentaciones
  gastos.js         Registro único de gastos (lee también los viejos de Finanzas)
  ingresos.js       Otros ingresos
  recaudos.js       Recaudos para actividades
  rifas.js          Rifas
  planificador.js   Calendario
  preinscripciones.js
  archivo.js        Retirados
  importar.js       Valida un respaldo y calcula qué cambiaría (probado con npm test)
  respaldo.js       Copias fechadas en la nube y pantalla de importar
  fotos.js          Fotos de las alumnas: subida, copia local y versiones distintas
  config.js         Exportar y pantalla de Configuración
  app.js            init(), polling y arranque — SIEMPRE el último
```

## Cómo cargar

Scripts clásicos (no módulos ES). Todas las funciones son globales, por eso los
`onclick="..."` del HTML funcionan. **El orden de los `<script>` en admin.html importa**:
`state` → `utils` → `merge` → `auth` → `firebase` → módulos → `app`. No lo cambies.

Para probar en local: `python3 -m http.server 8000` y abrir `http://localhost:8000/admin.html`.

## Pruebas

- `npm test` — tests de `mergeDB` (Node 18+, sin instalar nada). Si uno falla,
  no cambies el test: revisa qué cambió en `js/merge.js`.
- `npm run revisar` — sintaxis de todo `js/` y funciones definidas dos veces.
- GitHub corre las dos cosas en cada PR y en cada cambio a `main` (pestaña
  **Actions**). Si sale en rojo, no fusiones.

## Reglas de oro

1. **Nunca definas una función dos veces.** Antes de añadir una, búscala en todo `js/`.
   Duplicar funciones ya destruyó datos en producción.

2. **Al editar un registro, nunca reconstruyas el objeto entero.** Usa `Object.assign`
   solo con los campos del formulario. Si incluyes `nums:{}` o `aportes:{}` en el objeto
   de edición, borras todos los datos asociados. Pasó con las rifas.

3. **En `mergeDB` (merge.js), una sección sin `_ts_` propio nunca debe ganar.**
   No reintroduzcas el fallback a `_version` global: causó la pérdida de una rifa completa.

4. **Toda escritura sigue el mismo patrón:**
   ```js
   tsSeccion('rifas');
   guardarConAviso('✅ Rifa guardada');   // o saveAll() si no hace falta avisar
   ```
   **Nunca llames `_fbSave()` directo**: sin `saveAll()` no cambia la versión y otro
   equipo abierto puede no enterarse del cambio.
   No muestres "guardado" antes de que Firebase confirme.
   **Sin `tsSeccion()` el cambio se puede perder**: cada guardado lleva la versión
   (`updateTime`) que este equipo conoce; si otro equipo escribió entretanto,
   se fusiona con `mergeDB` antes de reintentar, y ahí gana el `_ts_` más nuevo.
   El autosave de 2 minutos solo sube si `hayCambiosSinSubir()`.
   **Todo borrado llama `marcarBorrado(sección, id)`** (la "lápida"): sin ella, el
   registro vuelve en cuanto sincroniza un equipo que aún lo tenía. Dentro de un
   registro: `marcarBorrado(ambitoAnidado('rifas', rifa.id, 'nums'), clave)`.
   **Toda alta o edición sella `_editTs`** en lo que tocó (el aporte, no solo el recaudo).
   Ids numéricos nuevos: `nuevoIdNumerico()`, nunca `DB.nextId++`.

5. **Nada de `onclick` inline con IDs interpolados.** Usa `data-*` + delegación
   (`elemento.onclick = ...`, no `addEventListener`, que se acumula en cada render).

6. **Texto que escribió otra persona se pinta con `esc()`** (utils.js). Sobre todo
   lo que llega del formulario público de preinscripción. Las fechas de negocio se
   sacan con `dateStr()`, que ya es hora local de Colombia (nunca `toISOString()`).

7. **Exporta el JSON desde Configuración antes de cualquier cambio grande.**

## Seguridad

Solo entra la cuenta de Google `ADMIN_EMAIL`. Toda petición a Firestore lleva
`headers: await fbHeaders()` (o `fbHeadersSync()` en pagehide): **sin ese encabezado
la petición falla**, porque `firestore.rules` solo deja leer/escribir a esa cuenta.
Si cambias las reglas, pégalas en Firebase → Firestore Database → Reglas.

## Subir la mensualidad

En `js/state.js`, agrega una fila **nueva** al final de `TARIFAS` con el mes desde
el que aplica; no edites las filas existentes:

```js
const TARIFAS = [
  { desde:'2024-04', base:70000, familiar:50000, medio:35000, medioFamiliar:25000 },
  { desde:'2027-02', base:80000, familiar:60000, medio:40000, medioFamiliar:30000 },
];
```

Cada mes se cobra y se reporta con la tarifa vigente ese mes, así que los
reportes, recibos y deudas de meses anteriores no cambian. `npm test` lo verifica.

## Coreografías (`coreografias.html`)

App aparte (PC y celular, tono oscuro) para guardar y estudiar coreografías.
Código en `coreo/`: `datos.js` (sesión y Firebase), `audio.js` (reloj, metrónomo,
detección de tempo), `app.js` (escenario, línea de tiempo, paneles), `coreo.css`.

- **Coreógrafos** (`COREOGRAFOS` en `coreo/datos.js`): crean y editan todo.
- **Alumnas**: entran con Google o celular si están en *Alumnas autorizadas*
  (panel de la lista) y solo ven sus categorías. Pueden pedir que un circulito
  lleve su nombre; el coreógrafo aprueba. Una coreografía **sellada** ya no acepta cambios.
- **Modo práctica**: “Probar en este equipo sin cuenta” guarda solo en ese navegador.
- **Metrónomo libre** (`metronomo.html`, un solo archivo, sin cuenta): BPM 30–260, compás
  2/4 · 3/4 · 4/4 · 6/8, acento de 1000 Hz en el 1 y 600 Hz en el resto, luces, tap tempo y
  barra espaciadora. El metrónomo del editor sigue a la canción (suena con ▶).
- **Ensayo / clase** (`ensayo.html` + `coreo/ensayo.js`, sin cuenta): solo la canción. Detecta
  tempo, compás (3 o 4, con aviso si es dudoso) y dónde cae el 1; conteo de ochos grande,
  velocidad 40–150 % sin cambiar el tono (`preservesPitch`), repetir ocho o tramo, metrónomo
  y subida gradual. Las canciones quedan en IndexedDB del equipo (base `ensayo`).

Firestore: `coreografias/{id}`, `coreografias/{id}/pista/*`, `autorizados/{mail:correo | tel:+57…}`,
`solicitudes/{id}`. La forma de onda y el tempo se calculan al subir la pista y se guardan en el documento.

**Plan gratis (sin Storage):** `STORAGE_ACTIVO = false` en `coreo/datos.js`.
- La música se guarda en Firestore en partes de 900 KB (`coreografias/{id}/pista/{archivo}_{n}`),
  máximo 20 MB por pista. El plan Spark da 1 GB de Firestore: alcanza para unas 150 canciones.
- El video va por **enlace de YouTube** («No listado») o un enlace directo .mp4, y se sincroniza
  con la API del reproductor de YouTube.
- Si algún día se pasa a Blaze: activar Storage, pegar `storage.rules`, poner `STORAGE_ACTIVO = true`
  (y revisar `storageBucket`). Las pistas ya guardadas en Firestore siguen funcionando.

Para activarla en Firebase (una sola vez):
1. Pegar `firestore.rules` (Firestore → Reglas) cada vez que cambie.
2. Dominio autorizado `app.academialazostricolor.com` (Authentication → Configuración). Hecho.
3. Ingreso por **celular**: Authentication → Método de acceso → Teléfono (puede pedir Blaze).
   Mientras tanto, las alumnas entran con Google.

## Datos

Documento único en Firestore:
`academias/lazos-tricolor/datos/principal`, campo `data` (JSON en string).

Respaldos locales: `localStorage._db` + 3 snapshots rotativos. Al cerrar sesión se borran,
pero solo después de leer la nube y comprobar que tiene todo (`confirmarTodoSubido`).

Respaldos en la nube: `academias/lazos-tricolor/respaldos/{id}`, con el mismo campo `data`.
Una copia por día al abrir el panel (`AAAA-MM-DD`, las últimas 30) y una antes de cada
importación (`previo-…`, las últimas 10). Nunca se sobrescriben. Solo cubren el documento principal.

**Importar reemplaza** la base por la del archivo. Lo que cambia se sella con la hora actual y lo
que se quita deja lápida; sin eso, otro equipo desharía la importación al sincronizar. Una
sección nueva en `DB` hay que agregarla a `_IMP_LISTAS` o `_IMP_MAPAS` (importar.js).

Fotos de las alumnas (activas **y retiradas**): cada una es un documento
`academias/lazos-tricolor/fotos/{id}`, nunca va en el documento principal ni en el JSON exportado.
`localStorage._fotos` guarda solo las que **aún no se confirmaron en la nube**: una foto sale de ahí
únicamente cuando la nube devuelve la misma. IndexedDB `lazos_fotos` es una copia de lo que ya está
en la nube y se puede borrar. Todo está en `js/fotos.js`.

El documento tiene un **límite de 1 MB** en Firestore. Configuración muestra el
peso actual; por encima de 800 KB el panel avisa al guardar.
