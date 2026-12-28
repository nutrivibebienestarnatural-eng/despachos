/* =========================================================================
   14g-dashboard — Dashboard de despachos en vivo (pantalla de inicio del admin).
   Se redibuja solo con cada cambio de pedidos. Usa el mismo "semáforo" que la planilla (plEstado).
   Cruza con Mercado Libre (3 cuentas) al abrir y cada 5 min, o con el botón.
   ========================================================================= */
let DASH_ML=null, DASH_ML_TS=0, DASH_ML_BUSY=false;
function dashSet(){ const hoy=hoyISO(); const todos=soloPedidos().filter(p=>["pendiente","preparado","asignado"].includes(p.estado));
  return { hoy, deHoy:todos.filter(p=>!(p.despacharEl&&p.despacharEl>hoy)), futuros:todos.filter(p=>p.despacharEl&&p.despacharEl>hoy) }; }
async function dashCruzar(forzar){
  if(DASH_ML_BUSY) return; if(!forzar && DASH_ML && Date.now()-DASH_ML_TS<5*60*1000) return;
  DASH_ML_BUSY=true; if(OPVIEW==="dashboard") vistaDashboard(true);
  try{ DASH_ML=await plTraerML(); DASH_ML_TS=Date.now(); }catch(e){ logErr("dashboard",e); }
  DASH_ML_BUSY=false; if(OPVIEW==="dashboard") vistaDashboard(true);
}
function dashKpi(n,txt,col,sub){ return `<div class="card" style="flex:1;min-width:130px;padding:12px 14px;border-left:5px solid ${col}"><div style="font-size:30px;font-weight:800;color:${col};line-height:1">${n}</div><div style="font-weight:700;margin-top:4px">${txt}</div>${sub?`<div class="muted" style="font-size:12px">${sub}</div>`:""}</div>`; }
function vistaDashboard(sinCruzar){
  const a=app(); const {hoy,deHoy,futuros}=dashSet(); const ml=DASH_ML||{};
  const est=p=>plEstado(p,ml);
  const K=k=>deHoy.filter(p=>est(p).k===k).length;
  const ok=K("ok"), prep=K("prep"), etq=K("etq")+K("ambos"), rev=K("rev");
  const pct=deHoy.length?Math.round(ok*100/deHoy.length):100;
  // por empresa
  const emps=EMPRESAS.map(e=>e.id).filter(id=>deHoy.some(p=>p.empresa===id));
  const barras=emps.map(id=>{ const L=deHoy.filter(p=>p.empresa===id); const o=L.filter(p=>est(p).k==="ok").length; const pr=L.filter(p=>p.estado!=="pendiente").length; const w=L.length?Math.round(o*100/L.length):0;
    return `<div style="margin:10px 0"><div class="row" style="justify-content:space-between;font-size:14px"><b>${esc(nombreEmp(id))}</b><span class="muted">${o} OK de ${L.length} · preparados ${pr}/${L.length}</span></div>
      <div style="height:12px;background:#ececf0;border-radius:8px;overflow:hidden;margin-top:4px"><div style="width:${w}%;height:100%;background:${w===100?'#0a7a3d':'#e0a800'}"></div></div></div>`; }).join("");
  // atención ahora
  const orden={rev:0,ambos:1,etq:2,prep:3};
  const atender=deHoy.filter(p=>est(p).k!=="ok").sort((x,y)=>orden[est(x).k]-orden[est(y).k]);
  const filaAt=p=>{ const E=est(p); const motivos=[]; if(!(p.prods||[]).length||(p.prods||[]).some(x=>x.reconocido===false)) motivos.push("producto sin confirmar"); if(p.etiquetaCheck&&!p.etiquetaCheck.ok) motivos.push("la etiqueta no cuadra"); if(canalDe(p)==="ml_flex"&&p.estado==="pendiente"&&plEnML(p,ml)==="✗") motivos.push("ya no figura pendiente en Mercado Libre");
    return `<div class="row" style="gap:10px;padding:8px 0;border-top:.5px solid var(--border);font-size:14px;align-items:flex-start"><span class="chip" style="background:${E.c};color:#fff;flex:0 0 auto;font-size:11px;white-space:nowrap">${E.t.replace("<br>"," ")}</span><span style="flex:1;min-width:0"><b>${esc(p.cliente||"—")}</b> <span class="muted">· ${esc(nombreEmp(p.empresa))} · ${esc(p.metodo==="cadete"?"cadete":(p.metodo||""))} · ${esc(p.ciudad||"")}</span><br><span class="muted" style="font-size:12.5px">${esc((p.prods||[]).map(x=>x.cant+"× "+x.nombre).join(" + ")||p.items||"")}</span>${motivos.length?`<br><span style="color:#b00020;font-size:12.5px">• ${motivos.map(esc).join("<br>• ")}</span>`:""}</span></div>`; };
  // agenda
  const dias={}; futuros.forEach(p=>{ (dias[p.despacharEl]=dias[p.despacharEl]||[]).push(p); });
  const agenda=Object.keys(dias).sort().map(d=>{ const L=dias[d]; const sinE=L.filter(p=>!p.etiquetaPdf).length; return `<div style="padding:8px 0;border-top:.5px solid var(--border);font-size:14px"><b>${esc(fechaCorta(d))}</b> <span class="muted">(${L.length} pedido${L.length===1?"":"s"}${sinE?` · <span style="color:#b00020">${sinE} sin etiqueta</span>`:""})</span><br><span class="muted" style="font-size:12.5px">${L.map(p=>esc((p.cliente||"—")+" ("+nombreEmp(p.empresa)+")")).join(" · ")}</span></div>`; }).join("");
  // mercado libre
  let mlHtml;
  if(DASH_ML_BUSY && !DASH_ML) mlHtml=`<div class="muted" style="padding:6px 0">Consultando Mercado Libre…</div>`;
  else if(!DASH_ML) mlHtml=`<div class="muted" style="padding:6px 0">Todavía sin cruzar.</div>`;
  else mlHtml=PL_MARCAS_ML.map(m=>{ const s=DASH_ML[m]; if(!s) return `<div style="padding:6px 0;color:#b00020"><b>${esc(nombreEmp(m))}</b>: ⚠ no pude consultar Mercado Libre (¿cuenta desconectada?)</div>`;
      const app_=soloPedidos().filter(p=>p.empresa===m&&canalDe(p)==="ml_flex"&&["pendiente","preparado","asignado"].includes(p.estado));
      const dgi=x=>plDig(x); const enApp=new Set(); app_.forEach(p=>[p.ref,p.envio].concat(p.mlOrderIds||[]).filter(Boolean).forEach(i=>enApp.add(dgi(i))));
      const faltan=Math.max(0,s.n-app_.filter(p=>[p.ref,p.envio].concat(p.mlOrderIds||[]).filter(Boolean).some(i=>s.has(dgi(i)))).length); const sobran=app_.filter(p=>![p.ref,p.envio].concat(p.mlOrderIds||[]).filter(Boolean).some(i=>s.has(dgi(i)))).length;
      return `<div style="padding:6px 0;border-top:.5px solid var(--border);font-size:14px"><b>${esc(nombreEmp(m))}</b>: ${s.n} por enviar en ML · ${app_.length} en la app ${faltan?`· <span style="color:#b00020"><b>${faltan} de ML sin cargar</b></span>`:"· <span style=\"color:#0a7a3d\">todas cargadas ✓</span>"} ${sobran?`· <span style="color:#9a6700">${sobran} en la app que ML ya no lista</span>`:""}</div>`; }).join("")+`<div class="muted" style="font-size:11.5px;margin-top:4px">Actualizado ${new Date(DASH_ML_TS).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}</div>`;
  a.innerHTML=`<div class="row" style="justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:8px"><div><div class="title" style="margin-bottom:0">Dashboard de despachos</div><div class="subtitle">${esc(fechaCorta(hoy))} · se actualiza solo con cada cambio</div></div>
      <div class="row" style="gap:8px"><button class="btn sm ghost" onclick="dashCruzar(true)">${DASH_ML_BUSY?"Consultando…":"↻ Cruzar con Mercado Libre"}</button><button class="btn sm ghost" onclick="vistaPlanilla()">🖨 Planilla</button></div></div>
    <div class="card" style="margin:12px 0;padding:14px 16px;border:2px solid ${pct===100?'#0a7a3d':'#e0a800'}"><div class="row" style="justify-content:space-between;font-size:15px"><b>${pct===100?"✅ Todo listo para despachar":"Avance de hoy"}</b><span><b>${ok}</b> de <b>${deHoy.length}</b> listos</span></div><div style="height:16px;background:#ececf0;border-radius:10px;overflow:hidden;margin-top:8px"><div style="width:${pct}%;height:100%;background:${pct===100?'#0a7a3d':'#e0a800'}"></div></div></div>
    <div class="row" style="gap:10px;flex-wrap:wrap">${dashKpi(deHoy.length,"A despachar hoy","#3b3b98")}${dashKpi(ok,"✓ OK","#0a7a3d","preparado + etiqueta")}${dashKpi(prep,"Falta preparar","#9a6700")}${dashKpi(etq,"Falta etiqueta","#b00020")}${dashKpi(rev,"Revisar","#b00020","con alerta")}${dashKpi(futuros.length,"Para otro día","#6b6b80","agendados")}</div>
    <div class="card" style="margin-top:12px;padding:12px 16px"><b>Por empresa</b>${barras||'<div class="muted">Sin pedidos para hoy.</div>'}</div>
    <div class="card" style="margin-top:12px;padding:12px 16px"><b>Para atender ahora</b> <span class="muted">(${atender.length})</span>${atender.length?atender.map(filaAt).join(""):'<div style="padding:8px 0;color:#0a7a3d">Nada pendiente de atender ✓</div>'}</div>
    <div class="card" style="margin-top:12px;padding:12px 16px"><b>Agenda · salen otro día</b> <span class="muted">(${futuros.length})</span>${agenda||'<div class="muted" style="padding:8px 0">Ninguno agendado.</div>'}</div>
    <div class="card" style="margin-top:12px;padding:12px 16px"><b>Mercado Libre vs la app</b>${mlHtml}</div>`;
  if(!sinCruzar) dashCruzar(false);
}
