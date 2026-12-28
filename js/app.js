/* ═══════════════════════════════════════════════════════════
   app.js
   Arranque, init, polling y eventos del ciclo de vida
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ===================== INIT =====================
async function init(){
  try{
    // 1. Fecha real de Colombia — timeout 3s para no bloquear
    await Promise.race([sincronizarFecha(), new Promise(r=>setTimeout(r,3000))]);
    startClock();
    llenarSelectsCategorias();   // selects de categoría desde CATEGORIAS (state.js)

    // 2. Mes activo de cada sección = hoy real
    const hoy=getMesHoy();
    Object.keys(mesSec).forEach(s=>{ mesSec[s]=hoy; });
    const labelMap={dash:'dash-mes-label',alumnos:'alumnos-mes-label',pagos:'pagos-mes-label',asist:'asist-mes-label',fin:'fin-mes-label',gastos:'gastos-mes-label',ingresos:'ingresos-mes-label'};
    Object.keys(labelMap).forEach(s=>{
      const el=document.getElementById(labelMap[s]);
      if(el) el.textContent=mesLabel(mesSec[s]);
    });

    // 3. Cargar datos locales primero (el más reciente entre los snapshots)
    await Promise.race([cargarFotosEquipo(), new Promise(r=>setTimeout(r,1500))]);
    loadDB();
    renderDashboard();

    // 4. Sincronizar con Firebase — la versión más reciente gana
    const fbOk = await _fbCargar();
    if(fbOk){
      repararFechasIngreso();
      renderDashboard();
      // Fichas que las familias enviaron por el enlace de reinscripción
      setTimeout(()=>sincronizarReinscripciones(true), 1500);
    }

    iniciarFotos();       // sube y baja las fotos (fotos.js)
    iniciarRespaldos();   // copia diaria en la nube (respaldo.js)

    // 5. Si había guardados pendientes de sesión anterior, reintentarlos
    if(hayGuardadoPendiente()){
      console.log('🔄 Guardado pendiente detectado al arrancar — sincronizando...');
      toast('🔄 Sincronizando datos pendientes...','info');
      setTimeout(()=>reintentarPendienteAhora('arranque'), 3000);
    }

    // 6. Autosave cada 2 minutos — SOLO si hay algo sin subir. Antes subía el
    //    documento completo aunque nadie hubiera tocado nada, y en cada equipo
    //    abierto: era la principal forma de pisar cambios de otro dispositivo.
    setInterval(()=>{ if(hayCambiosSinSubir()) saveAll(); }, 2*60*1000);

    // 5. Polling a Firebase cada 30s — detecta cambios desde OTROS dispositivos
    setInterval(async () => {
      // Pausar si hay guardado en curso
      if(_guardandoAhora){ return; }
      // Pausar si guardamos hace menos de 90 segundos — dar tiempo a Firebase de propagar
      if(_ultimoGuardado && (Date.now()-_ultimoGuardado) < 90000){ return; }
      try {
        // Consulta liviana: solo el updateTime del documento (unos cientos de
        // bytes). Si la nube no cambió desde la última vez, no hay nada que bajar.
        if(_fbUpdateTime){
          const rv = await fetch(`${FB_URL}?key=${FB_KEY}&mask.fieldPaths=v`, { headers: await fbHeaders() });
          if (!rv.ok) return;
          const jv = await rv.json();
          if (jv.updateTime === _fbUpdateTime) return;
        }
        // La nube cambió: leer y fusionar SIEMPRE. Comparar solo `_version` dejaba
        // por fuera cambios de otro equipo que habían subido con la misma versión.
        const localV = _localVersion || 0;
        const fbVersion = await _fbLeerYFusionar('🌐 Actualizado desde otro dispositivo');
        if(fbVersion === null) return;
        setSyncStatus('ok');
        // Local tenía cambios que Firebase no tiene — subir
        if(localV > fbVersion && await _fbSave(DB)) desencolarGuardado();
      } catch(e) { console.warn('Poll error:', e.message); }
    }, 15000); // 15s — sincronización más rápida entre dispositivos

  }catch(err){
    console.error('Error en init():', err);
    toast('Error al iniciar: '+err.message, 'err');
  }
}


// ===================== EVENTOS MOBILE Y CICLO DE VIDA =====================

// Cuando la app vuelve al frente (tab visible de nuevo)
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'visible'){
    // Si llevamos más de 2 min sin ver Firebase, cargar cambios de otros dispositivos
    if(!_guardandoAhora && (Date.now() - _ultimoGuardado) > 120000){
      _fbCargar().then(function(ok){
        if(ok){ repararFechasIngreso(); renderSection(activeSection); }
      });
    }
  } else {
    // App va a background — guardar local de inmediato
    if(_localVersion > 0) snapLocal();
    console.log('🌑 App en background — snapshot local guardado');
  }
});

// Antes de cerrar o navegar fuera — guardar todo
window.addEventListener('pagehide', function(){
  if(_sesionCerrada) return;
  if(_localVersion > 0){
    snapLocal();
    // Intento final con keepalive=true (el único que funciona en pagehide)
    if(hayGuardadoPendiente()){
      const sinFotos = _sinFotos(DB, {_version: _localVersion});
      const payload = JSON.stringify({fields:{data:{stringValue:JSON.stringify(sinFotos)}}});
      // keepalive no acepta más de 64 KB: por encima, el intento fallaría seguro.
      // Lo pendiente queda en el snapshot local y se sube al volver a abrir.
      if(new TextEncoder().encode(payload).length >= 60000){
        console.warn('pagehide: paquete de más de 60 KB, se sube al volver a abrir');
        return;
      }
      // Con la versión conocida: si otro equipo escribió entretanto, Firestore
      // rechaza este intento en vez de pisarlo (se fusiona al reabrir).
      let url = `${FB_URL}?key=${FB_KEY}&updateMask.fieldPaths=data&mask.fieldPaths=v`;
      if(_fbUpdateTime && !_sinPrecondicion) url += '&currentDocument.updateTime='+encodeURIComponent(_fbUpdateTime);
      fetch(url, {
        method:'PATCH', headers: fbHeadersSync({'Content-Type':'application/json'}),
        body: payload, keepalive: true
      }).catch(()=>{});
    }
  }
});

// También beforeunload como respaldo
window.addEventListener('beforeunload', function(){
  if(_localVersion > 0) snapLocal();
});

// Arrancar — Firebase Auth recuerda la sesión; init() corre una sola vez
localStorage.removeItem('_session'); // sesión del login anterior (solo correo), ya no se usa
let _iniciado = false;
fbAuth.onAuthStateChanged(async u => {
  if(esAdmin(u)){
    document.getElementById('login-screen').style.display='none';
    document.getElementById('app').style.visibility='visible';
    if(!_iniciado){ _iniciado = true; init(); }
    return;
  }
  if(u){
    // Entró con otra cuenta de Google: no tiene permiso
    try{ await fbAuth.signOut(); }catch(_){}
    mostrarLoginError('La cuenta '+(u.email||'')+' no está autorizada.');
  }
  if(_sesionCerrada) return;           // esta pestaña está saliendo: _salir() recarga
  if(_iniciado && !u){
    // La sesión se cerró en otra pestaña. Solo se guarda copia si a esta le faltaba subir algo.
    if(hayCambiosSinSubir()){ snapLocal(); encolarGuardado(); }
    _sesionCerrada = true;
    location.reload();
    return;
  }
  document.getElementById('login-screen').style.display='flex';
  document.getElementById('app').style.visibility='hidden';
});
