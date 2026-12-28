/* ============================================================
   SUDADERAS — Control de pago de uniformes (3 cuotas)
   Módulo autónomo. NO toca el documento principal.
   Los datos viven en una colección aparte: "sudaderas".

   Respeta las reglas de mantenimiento del proyecto:
   (1) nombres únicos, agrupados en el objeto Sudaderas (sin duplicar funciones)
   (2) al editar, se actualizan SOLO los campos que cambian
   (3) se marca sello de tiempo (actualizadoEn) en cada guardado
   (4) "guardado" solo se muestra cuando la nube confirma
   ============================================================ */

const Sudaderas = {

  // --- Configúralo UNA vez (solo si usas la Opción A, Cloudinary) ---
  CLOUDINARY_CLOUD:  'TU_CLOUD_NAME',        // <- tu "Cloud name" de Cloudinary
  CLOUDINARY_PRESET: 'sudaderas_unsigned',   // <- nombre del "upload preset" (Unsigned)

  // Tabla talla -> total y cuota (total ÷ 3). Puedes moverla a state.js.
  TALLAS: {
    '6':  { total: 118650, cuota: 39550 },
    '8':  { total: 122850, cuota: 40950 },
    '10': { total: 127050, cuota: 42350 },
    '12': { total: 131250, cuota: 43750 },
    '14': { total: 135450, cuota: 45150 },
    '16': { total: 139650, cuota: 46550 },
    'S':  { total: 143850, cuota: 47950 },
    'M':  { total: 148050, cuota: 49350 },
    'L':  { total: 152250, cuota: 50750 },
    'XL': { total: 156450, cuota: 52150 },
  },

  FECHAS_CUOTAS: ['2026-08-15', '2026-09-15', '2026-10-15'],

  // Documento donde vive la base principal de la academia (SOLO LECTURA para sudaderas).
  // La base entera está en el campo "data" como un JSON de texto.
  DOC_ACADEMIA: 'academias/lazos-tricolor/datos/principal',

  /* Comprime la foto EN EL NAVEGADOR antes de subirla.
     Hace tres cosas para bajar el peso de forma significativa:
       1) reduce las dimensiones (lado máximo),
       2) baja la calidad EN PASOS hasta llegar a un tamaño objetivo (maxKB),
       3) corrige la orientación (fotos de celular que suben giradas).
     Devuelve un objeto con el blob ya comprimido y un reporte de tamaños.

     Opciones (todas con valor por defecto):
       maxLado        lado máximo en píxeles          (def. 1280)
       maxKB          tamaño objetivo en KB            (def. 150)
       calidadInicial calidad de arranque 0–1          (def. 0.8)
       calidadMinima  piso para no dejarla ilegible    (def. 0.4)
       formato        'image/jpeg' o 'image/webp'      (def. jpeg)
  */
  async comprimirImagen(file, opciones = {}) {
    const {
      maxLado = 1280,
      maxKB = 150,
      calidadInicial = 0.8,
      calidadMinima = 0.4,
      formato = 'image/jpeg'
    } = opciones;

    if (!file || !file.type || !file.type.startsWith('image/')) {
      throw new Error('El archivo no es una imagen');
    }

    // 1) Cargar respetando la orientación EXIF del celular.
    const fuente = await this._cargarImagen(file);
    const anchoOrig  = fuente.width;
    const altoOrig   = fuente.height;

    // 2) Redimensionar manteniendo la proporción (nunca agranda).
    const escala = Math.min(1, maxLado / Math.max(anchoOrig, altoOrig));
    const ancho  = Math.max(1, Math.round(anchoOrig * escala));
    const alto   = Math.max(1, Math.round(altoOrig  * escala));

    const canvas = document.createElement('canvas');
    canvas.width = ancho;  canvas.height = alto;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';               // fondo blanco por si viene PNG transparente
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(fuente, 0, 0, ancho, alto);
    if (fuente.close) fuente.close();        // liberar el bitmap si aplica

    // 3) Bajar la calidad en pasos hasta cumplir el tamaño objetivo.
    const objetivoBytes = maxKB * 1024;
    let calidad = calidadInicial;
    let blob = await this._canvasABlob(canvas, formato, calidad);
    while (blob.size > objetivoBytes && calidad > calidadMinima) {
      calidad = Math.max(calidadMinima, Math.round((calidad - 0.1) * 100) / 100);
      blob = await this._canvasABlob(canvas, formato, calidad);
    }

    return {
      blob,
      tamanoOriginalKB: Math.round(file.size / 1024),
      tamanoFinalKB:    Math.round(blob.size / 1024),
      ancho, alto, calidad,
      // % que se logró reducir respecto al original (útil para mostrar al papá)
      reduccionPct: file.size ? Math.round((1 - blob.size / file.size) * 100) : 0
    };
  },

  /* Carga la imagen respetando su orientación EXIF.
     createImageBitmap con 'from-image' evita que las fotos de celular
     salgan giradas; si el navegador no lo soporta, cae al método clásico. */
  async _cargarImagen(file) {
    if ('createImageBitmap' in window) {
      try {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch (_) { /* fallback abajo */ }
    }
    return await new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload  = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Imagen inválida')); };
      img.src = url;
    });
  },

  _canvasABlob(canvas, tipo, calidad) {
    return new Promise((res, rej) =>
      canvas.toBlob(b => b ? res(b) : rej(new Error('No se pudo comprimir')), tipo, calidad)
    );
  },

  /* OPCIÓN A (recomendada): sube la foto a Cloudinary (gratis, sin tarjeta)
     y devuelve una URL que guardas en Firestore. */
  async subirSoporteCloudinary(file) {
    const { blob } = await this.comprimirImagen(file);   // objetivo ~150 KB
    const fd = new FormData();
    fd.append('file', blob);
    fd.append('upload_preset', this.CLOUDINARY_PRESET);
    const url = `https://api.cloudinary.com/v1_1/${this.CLOUDINARY_CLOUD}/image/upload`;
    const resp = await fetch(url, { method: 'POST', body: fd });
    if (!resp.ok) throw new Error('Falló la subida del soporte');
    const data = await resp.json();
    return data.secure_url;   // <- esto es lo que se guarda en el registro
  },

  /* OPCIÓN B (sin ningún servicio nuevo): guarda la foto como texto
     dentro del propio registro de Firestore. Va MUY comprimida porque
     un documento no puede pasar de ~1 MB. */
  async soporteComoBase64(file) {
    // Más agresivo: debe caber holgado dentro del documento de Firestore (~1 MB).
    const { blob } = await this.comprimirImagen(file, { maxLado: 1000, maxKB: 120 });
    if (blob.size > 700 * 1024) {
      throw new Error('La foto es muy pesada. Pide una imagen más liviana.');
    }
    return await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload  = () => res(r.result);   // "data:image/jpeg;base64,...."
      r.onerror = () => rej(new Error('No se pudo procesar la imagen'));
      r.readAsDataURL(blob);
    });
  },

  /* Crea el registro de una alumna (o de un PARTICULAR: colaborador/amigo).
     El ID es una clave aleatoria imposible de adivinar: es lo que va en el
     enlace/QR personalizado. 'talla' puede ir null (queda pendiente y la elige
     por su enlace). Si 'particular' es true, no está enlazado a ninguna alumna. */
  async crearRegistro(alumnaId, nombre, talla = null, particular = false) {
    const db  = firebase.firestore();
    const ref = db.collection('sudaderas').doc();   // <- ID aleatorio automático
    const doc = {
      alumnaId: alumnaId ?? null, nombre,
      particular: !!particular,
      talla: null, total: 0, abonos: {},
      entregada: false,
      creadoEn: Date.now(),
      actualizadoEn: Date.now()
    };
    if (talla) {
      const precio = this.TALLAS[talla];
      if (!precio) throw new Error('Talla no válida');
      doc.talla = talla; doc.total = precio.total;
    }
    await ref.set(doc);
    return ref.id;   // guárdalo: es la clave del enlace ...?id=<ref.id>
  },

  /* Asigna la talla a un registro pendiente y fija su total.
     No toca los abonos ya hechos. */
  async asignarTalla(registroId, talla) {
    const precio = this.TALLAS[talla];
    if (!precio) throw new Error('Talla no válida');
    const db = firebase.firestore();
    await db.collection('sudaderas').doc(registroId).update({
      talla, total: precio.total, actualizadoEn: Date.now()
    });
  },

  /* --- LADO DEL PAPÁ (página del QR) --- */

  /* Trae UN registro por su clave. Lo usa la página del papá. */
  async obtenerRegistro(registroId) {
    const db  = firebase.firestore();
    const doc = await db.collection('sudaderas').doc(registroId).get();
    return doc.exists ? { id: doc.id, ...doc.data() } : null;
  },

  /* El papá hace un ABONO del monto que quiera (soporte incluido).
     Queda 'por_verificar': no cuenta hasta que tú lo apruebes.
     Se guarda como un ítem dentro del mapa 'abonos' (solo agrega, no reescribe). */
  async agregarAbono(registroId, monto, soporte) {
    const m = Math.round(Number(monto) || 0);
    if (m <= 0) throw new Error('El monto debe ser mayor a cero');
    // El soporte es OPCIONAL: si no viene, se guarda null (Firestore no acepta undefined).
    const sop = soporte ?? null;
    // El id del abono y `actualizadoEn` llevan EL MISMO número: así firestore.rules sabe
    // cuál abono se está agregando y puede exigir que entre 'por_verificar'.
    const ahora = Date.now();
    const abonoId = 'ab' + ahora;
    const db  = firebase.firestore();
    await db.collection('sudaderas').doc(registroId).update({
      ['abonos.' + abonoId]: { monto: m, soporte: sop, estado: 'por_verificar', fecha: ahora },
      actualizadoEn: ahora
    });
    return abonoId;
  },

  /* El papá anula SU propio abono, siempre que aún no lo hayas aprobado.
     (Si ya está aprobado, no se puede: debe hablar con la academia.) */
  async anularAbono(registroId, abonoId) {
    const db  = firebase.firestore();
    const ref = db.collection('sudaderas').doc(registroId);
    const snap = await ref.get();
    const ab = snap.exists ? (snap.data().abonos || {})[abonoId] : null;
    if (!ab) return;
    if (ab.estado === 'aprobado') throw new Error('Ese pago ya fue aprobado. Contacta a la academia.');
    await ref.update({
      ['abonos.' + abonoId]: firebase.firestore.FieldValue.delete(),
      // El número del abono que se quita: firestore.rules lo usa para comprobar que
      // sea ese, y que no esté aprobado.
      actualizadoEn: Number(abonoId.slice(2))
    });
  },

  /* --- LADO TUYO (panel, con sesión) --- */

  /* Trae TODOS los registros para el panel. */
  async listarRegistros() {
    const db   = firebase.firestore();
    const snap = await db.collection('sudaderas').orderBy('nombre').get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  },

  /* Lee las alumnas ACTIVAS desde la base principal (solo lectura).
     No trae fotos ni datos pesados: solo id, nombre y categoría.
     Ignora a las retiradas (esas viven en alumnosRetirados). */
  async listarAlumnasActivas() {
    const db   = firebase.firestore();
    const snap = await db.doc(this.DOC_ACADEMIA).get();
    if (!snap.exists) return [];
    let base = {};
    try { base = JSON.parse(snap.data().data || '{}'); } catch (_) { return []; }
    return (base.alumnos || [])
      .filter(a => a && a.id != null && a.nombre)
      .map(a => ({ id: a.id, nombre: a.nombre, categoria: a.categoria || '' }))
      .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  },

  /* Apruebas un abono tras ver el soporte -> cuenta al saldo pagado. */
  async aprobarAbono(registroId, abonoId) {
    const db = firebase.firestore();
    await db.collection('sudaderas').doc(registroId).update({
      ['abonos.' + abonoId + '.estado']:     'aprobado',
      ['abonos.' + abonoId + '.aprobadoEn']: Date.now(),
      actualizadoEn: Date.now()
    });
  },

  /* --- REGISTRO MANUAL POR EL ADMIN ---
     Para cuando un papá envía el soporte por fuera (WhatsApp) y te saltas el flujo del QR.
     Tú eliges la talla y subes la imagen que te llegó. El abono queda YA APROBADO
     (no "por_verificar"), porque tú mismo lo estás validando.
     - Si el registro no tiene talla, se la asigna (y fija el total).
     - El soporte puede ser un File (se comprime a base64) o venir ya como base64/URL. */
  async abonoManual(registroId, { talla, monto, soporte } = {}) {
    const db  = firebase.firestore();
    const ref = db.collection('sudaderas').doc(registroId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error('Registro no encontrado');
    const reg = snap.data();

    // 1) Talla: si mandas una, la fija (y el total). Si no, respeta la que ya tenga.
    const update = { actualizadoEn: Date.now() };
    if (talla) {
      const precio = this.TALLAS[talla];
      if (!precio) throw new Error('Talla no válida');
      update.talla = talla;
      update.total = precio.total;
    } else if (!reg.talla) {
      throw new Error('Este registro no tiene talla; debes elegir una');
    }

    // 2) Soporte: si es un File, comprimir a base64; si ya es texto (base64/URL), usar tal cual.
    let soporteFinal = null;
    if (soporte) {
      if (typeof soporte === 'string') {
        soporteFinal = soporte;
      } else if (soporte instanceof Blob || (soporte && soporte.name)) {
        soporteFinal = await this.soporteComoBase64(soporte);
      }
    }

    // 3) Abono ya APROBADO, marcado como cargado manualmente por el admin.
    const m = Math.round(Number(monto) || 0);
    if (m <= 0) throw new Error('El monto debe ser mayor a cero');
    const abonoId = 'ab' + Date.now() + Math.floor(Math.random() * 1000);
    update['abonos.' + abonoId] = {
      monto: m,
      soporte: soporteFinal,
      estado: 'aprobado',
      manual: true,              // marca de que lo cargaste tú por fuera del QR
      fecha: Date.now(),
      aprobadoEn: Date.now()
    };

    await ref.update(update);
    return abonoId;
  },

  /* Rechazas un abono (soporte que no sirve): se elimina y el papá puede subir otro. */
  async rechazarAbono(registroId, abonoId) {
    const db = firebase.firestore();
    await db.collection('sudaderas').doc(registroId).update({
      ['abonos.' + abonoId]: firebase.firestore.FieldValue.delete(),
      actualizadoEn: Date.now()
    });
  },

  /* Marca la sudadera como entregada (primera quincena de noviembre). */
  async marcarEntregada(registroId, entregada = true) {
    const db = firebase.firestore();
    await db.collection('sudaderas').doc(registroId).update({
      entregada, actualizadoEn: Date.now()
    });
  },

  /* Elimina por completo un registro (útil para las alumnas de prueba). */
  async eliminarRegistro(registroId) {
    const db = firebase.firestore();
    await db.collection('sudaderas').doc(registroId).delete();
  },

  /* --- HELPERS --- */

  /* Escapa texto antes de ponerlo en HTML. Lo usan el panel y la página del papá. */
  esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  /* Enlace personalizado del papá, relativo a donde estén alojadas las páginas.
     No hay que escribir ningún dominio: se arma solo según dónde lo abras. */
  enlacePapa(registroId) {
    return new URL('sudaderas.html?id=' + encodeURIComponent(registroId), window.location.href).href;
  },

  /* Formato de dinero colombiano: 127050 -> "$127.050". */
  formatoDinero(n) {
    return '$' + Number(n || 0).toLocaleString('es-CO');
  },

  /* Suma de abonos en un estado dado ('aprobado' | 'por_verificar'). */
  sumaAbonos(registro, estado) {
    return Object.values(registro.abonos || {})
      .filter(a => a && a.estado === estado)
      .reduce((s, a) => s + (Number(a.monto) || 0), 0);
  },

  pagado(registro)     { return this.sumaAbonos(registro, 'aprobado'); },
  enRevision(registro) { return this.sumaAbonos(registro, 'por_verificar'); },
  saldo(registro)      { return Math.max(0, (Number(registro.total) || 0) - this.pagado(registro)); },

  /* Abonos como lista ordenada por fecha, cada uno con su id. */
  listaAbonos(registro) {
    return Object.entries(registro.abonos || {})
      .map(([id, a]) => ({ id, ...a }))
      .sort((x, y) => (x.fecha || 0) - (y.fecha || 0));
  },

  /* Conteo de sudaderas por talla, para saber cuántas mandar a confeccionar.
     Recorre todos los registros y agrupa por talla (ignora los que aún no la tienen).
     Devuelve { porTalla: {talla: {total, entregadas, pagadas, pendientes}}, orden, sinTalla, totalGeneral }
     en el orden de la tabla TALLAS. */
  conteoPorTalla(registros) {
    const orden = Object.keys(this.TALLAS);
    const porTalla = {};
    orden.forEach(t => { porTalla[t] = { total: 0, entregadas: 0, pagadas: 0, pendientes: 0 }; });
    let sinTalla = 0, totalGeneral = 0;
    (registros || []).forEach(r => {
      if (!r.talla || !porTalla[r.talla]) { if (!r.talla) sinTalla++; return; }
      const c = porTalla[r.talla];
      c.total++; totalGeneral++;
      if (r.entregada) c.entregadas++;
      if (this.saldo(r) <= 0) c.pagadas++; else c.pendientes++;
    });
    return { porTalla, orden, sinTalla, totalGeneral };
  },

  /* Estado general del registro para mostrar de un vistazo. */
  estadoGeneral(registro) {
    if (!registro.talla) return 'sin_talla';
    const saldo = this.saldo(registro);
    if (saldo <= 0)                    return 'pagado';
    if (this.enRevision(registro) > 0) return 'en_revision';
    if (this.pagado(registro) > 0)     return 'parcial';
    return 'pendiente';
  }

};
