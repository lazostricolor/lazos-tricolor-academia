/* ═══════════════════════════════════════════════════════════
   auth.js
   Login con Google (Firebase Authentication) y token de sesión
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca

   Solo la cuenta ADMIN_EMAIL entra. Cada petición a Firestore lleva
   el token de esa sesión; las reglas de Firestore rechazan el resto.
═══════════════════════════════════════════════════════════ */

// ===================== AUTH =====================
firebase.initializeApp(FB_CONFIG);
const fbAuth = firebase.auth();

// Último token conocido — lo usa fbHeadersSync() en pagehide, donde no se puede esperar.
// onIdTokenChanged también mantiene el token renovado en segundo plano.
let _fbToken = '';
fbAuth.onIdTokenChanged(u => {
  if(!u){ _fbToken = ''; return; }
  u.getIdToken().then(t => { _fbToken = t; }).catch(()=>{});
});

function esAdmin(u){
  return !!u && u.emailVerified && (u.email||'').toLowerCase() === ADMIN_EMAIL;
}

// Encabezados para fetch a Firestore: token fresco (el SDK lo renueva si expiró)
async function fbHeaders(extra){
  const h = Object.assign({}, extra||{});
  const u = fbAuth.currentUser;
  if(u){
    try{ _fbToken = await u.getIdToken(); }catch(e){ console.warn('Token no disponible:', e.message); }
  }
  if(_fbToken) h.Authorization = 'Bearer ' + _fbToken;
  return h;
}
// Versión síncrona para cuando no se puede esperar (pagehide)
function fbHeadersSync(extra){
  const h = Object.assign({}, extra||{});
  if(_fbToken) h.Authorization = 'Bearer ' + _fbToken;
  return h;
}

function mostrarLoginError(msg){
  const el = document.getElementById('login-error');
  el.textContent = msg;
  el.style.display = 'block';
}

async function doLogin(){
  document.getElementById('login-error').style.display = 'none';
  try{
    const prov = new firebase.auth.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: 'select_account', login_hint: ADMIN_EMAIL });
    await fbAuth.signInWithPopup(prov);
    // onAuthStateChanged (app.js) se encarga de abrir el panel
  }catch(e){
    if(e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    mostrarLoginError(e.code === 'auth/unauthorized-domain'
      ? 'Dominio no autorizado. Agrégalo en Firebase → Authentication → Configuración → Dominios autorizados.'
      : 'No se pudo entrar con Google. Intenta de nuevo.');
  }
}

// ── Cerrar sesión ──
// La copia local (con datos de salud) se borra solo cuando se comprobó que la
// nube tiene todo. Si no se puede comprobar, decide la persona.
let _cerrandoSesion = false;

function _pantallaSalida(html){
  let el = document.getElementById('pantalla-salida');
  if(!el){
    el = document.createElement('div');
    el.id = 'pantalla-salida'; el.className = 'modal-overlay show';
    el.setAttribute('role','alertdialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','Cerrar sesión');
    document.body.appendChild(el);
  }
  el.innerHTML = '<div class="modal" style="max-width:440px"><div class="modal-body">'+html+'</div></div>';
  document.getElementById('app').inert = true;   // nada se edita mientras se comprueba
  const b = el.querySelector('button'); if(b) b.focus();
}
function cancelarSalida(){
  const el = document.getElementById('pantalla-salida'); if(el) el.remove();
  document.getElementById('app').inert = false;
  _cerrandoSesion = false;
}

async function doLogout(){
  if(_cerrandoSesion) return;
  _cerrandoSesion = true;
  _pantallaSalida('<p role="status"><strong>Comprobando que todo esté en la nube...</strong></p><p style="font-size:13px;color:var(--muted)">No cierres esta ventana.</p>');
  let ok = false;
  try{ ok = await confirmarTodoSubido() && await sincronizarFotos(); }catch(e){ console.warn('Cierre de sesión:', e.message); }
  if(ok) return _salir(true);
  _pantallaSalida(`<p><strong>No se pudo comprobar que todos los datos y las fotos estén en la nube.</strong></p>
    <p style="font-size:13px;color:var(--muted)">Puede ser falta de internet. Si sales ahora, los datos quedan guardados en este equipo y se suben cuando vuelvas a entrar aquí. No lo hagas en un computador prestado.</p>
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px">
      <button class="btn btn-primary" onclick="cancelarSalida();doLogout()">Reintentar</button>
      <button class="btn btn-ghost" onclick="cancelarSalida()">Seguir en el panel</button>
      <button class="btn btn-danger" onclick="_salir(false)">Salir y dejar los datos en este equipo</button>
    </div>`);
}

async function _salir(borrar){
  // Si algo cambió justo después de comprobar, no se borra: se vuelve a comprobar
  if(borrar && (hayCambiosSinSubir() || hayFotosPendientes())){ cancelarSalida(); return doLogout(); }
  if(!borrar){ snapLocal(); encolarGuardado(); }
  _sesionCerrada = true;
  if(borrar && _bc){ try{ _bc.postMessage({ type:'SESION_CERRADA', firma:_firmaSubida }); }catch(_){} }
  try{ await fbAuth.signOut(); }
  catch(e){
    _sesionCerrada = false; cancelarSalida();
    toast('No se pudo cerrar la sesión. Intenta de nuevo.','err');
    return;
  }
  if(borrar){ borrarCopiaLocal(); await borrarFotosEquipo(); }
  location.reload();
}
