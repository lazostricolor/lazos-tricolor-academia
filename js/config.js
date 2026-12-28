/* ═══════════════════════════════════════════════════════════
   config.js
   Configuración: exportar, importar, reparar
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ===================== CONFIG =====================
// Firestore guarda TODA la academia en un solo documento con límite de 1 MB.
// Esta barra avisa con tiempo, antes de que los guardados empiecen a fallar.
function _filaPesoDB(){
  const kb = pesoDBKB();
  if(kb < 0) return '';
  const pct = Math.min(100, Math.round(kb/1024*100));
  const color = kb > 800 ? 'var(--danger)' : kb >= 600 ? 'var(--warning)' : 'var(--success)';
  const nota = kb > 800
    ? '⚠️ Muy cerca del límite: hay que dividir los datos antes de seguir (pide ayuda).'
    : kb >= 600 ? 'Va creciendo: conviene revisar qué ocupa más espacio.' : 'Sin problema.';
  return `
        <div style="padding:0 16px 16px;font-size:13px">
          <div style="display:flex;justify-content:space-between;margin-bottom:6px">
            <strong style="color:var(--text)">⚖️ Peso de la base en la nube</strong>
            <span style="color:${color};font-weight:700">${kb} KB / 1024 KB (${pct}%)</span>
          </div>
          <div style="height:8px;background:var(--border);border-radius:4px;overflow:hidden">
            <div style="width:${pct}%;height:100%;background:${color}"></div>
          </div>
          <div style="margin-top:6px;color:var(--muted)">${nota}</div>
        </div>`;
}
function renderConfig(){
  document.getElementById('config-content').innerHTML=`
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:700px">
      <div class="table-card">
        <div class="table-card-header"><h3>💾 Exportar Datos</h3></div>
        <div style="padding:16px;display:flex;flex-direction:column;gap:10px">
          <button class="btn btn-primary" onclick="exportarJSON()">⬇️ Exportar JSON</button>
          <button class="btn btn-ghost" onclick="exportarCSV()">📄 Exportar CSV Alumnas</button>
        </div>
      </div>
      <div class="table-card">
        <div class="table-card-header"><h3>📥 Importar / Sincronizar</h3></div>
        <div style="padding:16px;display:flex;flex-direction:column;gap:10px">
          <input type="file" accept=".json" id="import-file" onchange="importarJSON(this)" style="font-size:12px">
          <button class="btn btn-ghost" onclick="_fbCargar().then(()=>{loadDB();renderSection(activeSection);toast('Sincronizado desde Firebase ✓')})">🔄 Descargar desde Firebase</button>
          <button class="btn btn-ghost" onclick="repararYResubir()">🔧 Reparar fechas y resubir</button>
        </div>
      </div>
      <div class="table-card" style="grid-column:1/-1">
        <div class="table-card-header"><h3>🗂️ Respaldos en la nube</h3></div>
        <div style="padding:16px;font-size:13px">
          <p style="margin:0 0 10px;color:var(--muted)">Se guarda una copia sola cada día que abres el panel. Se conservan las últimas ${RESPALDOS_DIARIOS} diarias y las últimas ${RESPALDOS_PREVIOS} hechas antes de importar. No incluyen las fotos (se guardan aparte, abajo), sudaderas, rumba, encuestas ni coreografías.</p>
          <div id="respaldos-lista" style="max-height:320px;overflow:auto">Cargando...</div>
        </div>
      </div>
      <div class="table-card" style="grid-column:1/-1">
        <div class="table-card-header"><h3>📷 Fotos de las alumnas</h3></div>
        <div id="fotos-nube" style="padding:16px;font-size:13px;color:var(--muted)"></div>
      </div>
      <div class="table-card" style="grid-column:1/-1">
        <div class="table-card-header"><h3>ℹ️ Información del Sistema</h3></div>
        <div style="padding:16px;font-size:13px;color:var(--muted);display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div>🎓 <strong style="color:var(--text)">Alumnas activas:</strong> ${DB.alumnos.length}</div>
          <div>🗃️ <strong style="color:var(--text)">Alumnas en archivo:</strong> ${DB.alumnosRetirados.length}</div>
          <div>👨‍🏫 <strong style="color:var(--text)">Profesores:</strong> ${DB.profesores.length}</div>
          <div>🎭 <strong style="color:var(--text)">Presentaciones:</strong> ${DB.presentaciones.length}</div>
          <div>📅 <strong style="color:var(--text)">Fundación:</strong> 27 de abril de 2024</div>
          <div>📍 <strong style="color:var(--text)">Sede:</strong> Soacha, Cundinamarca 🇨🇴🇻🇪</div>
          <div>💻 <strong style="color:var(--text)">Versión:</strong> 2.0 — GitHub Pages</div>
        </div>
        ${_filaPesoDB()}
      </div>
    </div>
  `;
  renderRespaldos();
  renderFotosNube();
}
function repararYResubir(){
  repararFechasIngreso();
  let reparadas=0;
  DB.alumnos.forEach(a=>{ if(a.fechaIngreso) reparadas++; });
  tsSeccion('alumnos');
  saveAll();
  toast(`✅ ${reparadas} alumnas con fecha válida — datos subidos a Firebase`,'ok');
  renderSection(activeSection);
}
async function subirFirebase(){
  await saveAll();
  toast('Subido a Firebase ✓');
}
function _descargarJSON(texto, nombre){
  const url=URL.createObjectURL(new Blob([texto],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url; a.download=nombre;
  a.click(); URL.revokeObjectURL(url);
}
function exportarJSON(){
  const sinFotos=_sinFotos(DB);
  _descargarJSON(JSON.stringify(sinFotos,null,2), 'lazos-tricolor-backup-'+dateStr(getHoyReal())+'.json');
  toast('JSON exportado ✓');
}
function exportarCSV(){
  const cols=['id','nombre','nacimiento','categoria','fechaIngreso','barrio','telefono','correo','repNombre','familiar'];
  const rows=DB.alumnos.map(a=>cols.map(c=>'"'+(a[c]||'')+'"').join(','));
  const csv=[cols.join(','),...rows].join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url; a.download='alumnas-'+dateStr(getHoyReal())+'.csv';
  a.click(); URL.revokeObjectURL(url);
  toast('CSV exportado ✓');
}
