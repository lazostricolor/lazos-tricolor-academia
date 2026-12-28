/* ═══════════════════════════════════════════════════════════
   finanzas.js
   Finanzas: ingresos, gastos, balance y totales
   Academia de Danzas Lazos Tricolor — Soacha, Cundinamarca
═══════════════════════════════════════════════════════════ */

// ===================== FINANZAS =====================
function renderFinanzas(){
  const mk=mesSec.fin;
  document.getElementById('fin-mes-label').textContent=mesLabel(mk);
  const activas=getAlumnasMes(mk);
  const bal=balanceMes(mk), gastosMes=gastosDelMes(mk), faltan=textoFaltan(bal);
  // Honorarios semana actual
  const sk=semKey(0);
  let honorSemana=0;
  DB.profesores.forEach(p=>{ honorSemana+=clasesSemana(p.id,sk)*_valorClaseProf(p); });
  const filas=l=>l.filter(x=>x.valor).map(x=>`<tr><td>${esc(x.nombre)}</td><td style="text-align:right;white-space:nowrap">${formatCOP(x.valor)}</td></tr>`).join('')
    ||'<tr><td colspan="2" style="color:var(--muted)">Nada registrado este mes</td></tr>';
  const total=(t,v)=>`<tr style="font-weight:700;background:var(--card2)"><td>${t}</td><td style="text-align:right;white-space:nowrap">${formatCOP(v)}</td></tr>`;

  document.getElementById('fin-content').innerHTML=`
    <div class="fin-summary">
      <div class="fin-card pos"><div class="label">Ingresos</div><div class="val">${formatCOP(bal.totalIngresos)}</div></div>
      <div class="fin-card neg"><div class="label">Gastos</div><div class="val">${formatCOP(bal.totalGastos)}</div></div>
      <div class="fin-card ${bal.ganancia>=0?'pos':'neg'}"><div class="label">Ganancia del mes</div><div class="val">${formatCOP(bal.ganancia)}</div>${faltan?`<div style="font-size:11px;color:var(--warning);margin-top:4px">${esc(faltan)}</div>`:''}</div>
      <div class="fin-card col"><div class="label">Honor. Semana Actual</div><div class="val">${formatCOP(honorSemana)}</div></div>
    </div>

    <div class="fin-dos" style="margin-bottom:16px">
      <div class="table-card">
        <div class="table-card-header"><h3>De dónde entró</h3></div>
        <table><tbody>${filas(bal.ingresos)}${total('Total ingresos',bal.totalIngresos)}</tbody></table>
      </div>
      <div class="table-card">
        <div class="table-card-header"><h3>En qué se fue</h3></div>
        <table><tbody>${filas(bal.gastos)}${total('Total gastos',bal.totalGastos)}</tbody></table>
      </div>
    </div>
    ${bal.avisos.length?`<ul style="margin:0 0 16px;padding-left:18px;font-size:12px;color:var(--muted)">${bal.avisos.map(a=>`<li>${esc(a)}</li>`).join('')}</ul>`:''}

    <div class="fin-dos">
      <div class="table-card">
        <div class="table-card-header"><h3>💳 Mensualidades del Mes</h3></div>
        <table>
          <thead><tr><th>Alumna</th><th>Valor</th><th>Estado</th></tr></thead>
          <tbody>${activas.map(a=>{
            const e=estadoMes(a,mk), b=badgeMes(e,true);
            return`<tr><td style="font-size:12px">${esc(a.nombre)}</td><td style="font-size:12px">${e.abonado&&!e.pagado?formatCOP(e.abonado)+' de ':''}${formatCOP(e.valor)}</td><td><span class="badge ${b.clase}" style="font-size:10px">${b.texto}</span></td></tr>`;
          }).join('')}
          </tbody>
        </table>
      </div>

      <div class="table-card">
        <div class="table-card-header"><h3>📉 Gastos registrados</h3><button class="btn btn-primary btn-sm" onclick="abrirModalGastoV(null,'${mk}')">➕ Nuevo gasto</button></div>
        <table>
          <thead><tr><th>Concepto</th><th>Monto</th><th></th></tr></thead>
          <tbody>${gastosMes.map(g=>`
            <tr><td style="font-size:12px">${esc(g.concepto)}</td><td style="font-size:12px">${formatCOP(Number(g.monto))}</td>
            <td><button class="btn btn-ghost btn-sm btn-icon" title="Editar" data-id="${esc(g.id)}" onclick="abrirModalGastoV(this.dataset.id)">✏️</button></td></tr>
          `).join('')||'<tr><td colspan="3" style="text-align:center;color:var(--muted);font-size:12px;padding:12px">Sin gastos registrados</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
  renderFinanzasChart(mk);
  refrescarAlCargarBalance('finanzas');
}

// ── Gráfico Finanzas — inyectado después de render ──
function renderFinanzasChart(mk){
  setTimeout(()=>{
    const old=document.getElementById('ch-fin-wrap');
    if(old){const c=old.querySelector('canvas');if(c&&c._ch){c._ch.destroy();c._ch=null;}old.remove();}
    const mesesF=[],ingF=[],gastF=[],balF=[];
    for(let i=5;i>=0;i--){
      const key=sumarMes(mk,-i);
      mesesF.push(mesLabel(key).substring(0,3));
      const b=balanceMes(key);
      ingF.push(Math.round(b.totalIngresos/1000)); gastF.push(Math.round(b.totalGastos/1000)); balF.push(Math.round(b.ganancia/1000));
    }
    const fc=document.getElementById('fin-content');
    if(!fc) return;
    const wrap=document.createElement('div');
    wrap.id='ch-fin-wrap'; wrap.className='chart-card'; wrap.style.marginTop='16px';
    wrap.innerHTML='<h4>📈 Evolución financiera — últimos 6 meses (miles $)</h4><canvas id="ch-fin-line" style="max-height:220px"></canvas>';
    fc.appendChild(wrap);
    const el=document.getElementById('ch-fin-line');
    if(el) el._ch=new Chart(el,{type:'line',
      data:{labels:mesesF,datasets:[
        {label:'Ingresos',data:ingF,borderColor:'rgba(26,160,83,1)',backgroundColor:'rgba(26,160,83,.1)',tension:.3,fill:true,pointRadius:4,borderWidth:2},
        {label:'Gastos',data:gastF,borderColor:'rgba(176,16,32,1)',backgroundColor:'rgba(176,16,32,.08)',tension:.3,fill:true,pointRadius:4,borderWidth:2},
        {label:'Ganancia',data:balF,borderColor:'rgba(58,87,232,1)',backgroundColor:'transparent',tension:.3,borderDash:[5,3],pointRadius:4,borderWidth:2}
      ]},
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{labels:{color:'#8a92a6',font:{size:11},boxWidth:10,padding:10}}},
        scales:{x:{ticks:{color:'#8a92a6',font:{size:9}},grid:{color:'rgba(0,0,0,.06)'}},
          y:{ticks:{color:'#8a92a6',font:{size:9}},grid:{color:'rgba(0,0,0,.06)'},beginAtZero:true}}}
    });
  },120);
}

