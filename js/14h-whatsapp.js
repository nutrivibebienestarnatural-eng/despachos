/* =========================================================================
   14h-whatsapp — "WhatsApp Labs": avisos de envío y de envío fallido, conectado a Tienda Nube.
   Pensada para el celu (WhatsApp Business): se abre con el link  …/#whatsapp
   - Trae de Tienda Nube los pedidos pagados de los últimos días con su código y estado de envío.
   - "Enviar código": mensaje con el código de seguimiento y el link (mismos links que Avisos de envío).
   - "Envío fallido": el mensaje de política (retornado → sucursal sin cargo / domicilio a cargo del cliente).
   - "Mails del correo": pegás el texto del mail; si menciona un código de seguimiento de la lista y dice
     retornado / no entregado, el pedido queda marcado para avisar.
   El estado (avisado / retornado) se guarda en este navegador.
   ========================================================================= */
const WA_KEY="waLabsEstado", WA_CFG_KEY="waLabsMensajes";
const WA_FALLIDO0="Hola {nombre}! 👋\n\nEntendemos tu problema. Chequeamos el envío y figura como retornado. Desconocemos el motivo por el que no pudo ser entregado, ya que la entrega depende del correo y es ajena al laboratorio.\n\nPor nuestras políticas internas, en estos casos las opciones de reenvío son:\n\n📦 A sucursal de correo: sin cargo.\n🏠 A domicilio: el costo del envío queda a tu cargo.\n\n¿Cuál preferís? Confirmanos también tu dirección completa, código postal y un teléfono de contacto, así coordinamos el reenvío.";
let WA_LISTA=[], WA_TS=0, WA_BUSY=false, WA_TAB="avisar", WA_Q="", WA_DIAS=30, WA_ERR="", WA_MAIL_RES=null;
function waEstado(){ try{ return JSON.parse(localStorage.getItem(WA_KEY))||{}; }catch(e){ return {}; } }
function waGuardarEstado(e){ try{ localStorage.setItem(WA_KEY,JSON.stringify(e)); }catch(x){} }
function waMarca(id,campo,v){ const e=waEstado(); e[id]=e[id]||{}; if(v) e[id][campo]=Date.now(); else delete e[id][campo]; waGuardarEstado(e); }
function waMsgFallido(){ try{ return localStorage.getItem(WA_CFG_KEY)||WA_FALLIDO0; }catch(e){ return WA_FALLIDO0; } }
function waNombre(p){ return (String(p.cliente||"").trim().split(/\s+/)[0]||""); }
function waLink(p){ if(p.trackingUrl) return p.trackingUrl; return avLink({correo:p.correo,tracking:p.tracking}); }
function waTextoEnviado(p){
  return avMensaje({cliente:p.cliente,ref:p.ref,empresa:"labs",tracking:p.tracking,correo:(p.correo||"el correo"),id:p.tnId});
}
function waTextoFallido(p){ return waMsgFallido().replace(/\{nombre\}/g,waNombre(p)); }
function waEntregado(p){ return /deliver|entreg/i.test(p.envio+" "+p.foEstado); }
function waDias(ts){ return ts?Math.floor((Date.now()-new Date(ts).getTime())/86400000):0; }
function waFlag(p,st){
  if(st.retornado) return {k:"fallido",t:"↩ RETORNADO",c:"#b00020"};
  if(waEntregado(p)) return {k:"entregado",t:"✓ Entregado",c:"#0a7a3d"};
  if(p.tracking && p.enviadoEl && waDias(p.enviadoEl)>=10) return {k:"demora",t:"⏳ "+waDias(p.enviadoEl)+" días sin entregar",c:"#9a6700"};
  if(p.tracking && !/shipped|deliver/i.test(p.envio+" "+p.foEstado)) return {k:"preparando",t:"📋 Código listo, falta despachar",c:"#6b6b80"};
  if(p.tracking) return {k:"camino",t:"🚚 En camino",c:"#1d4ed8"};
  return {k:"sin",t:"Sin código todavía",c:"#6b6b80"};
}
async function waTraer(forzar){
  if(WA_BUSY) return; if(!forzar && WA_LISTA.length && Date.now()-WA_TS<3*60*1000) return;
  WA_BUSY=true; WA_ERR=""; if(OPVIEW==="whatsapp") vistaWhatsApp(true);
  try{
    const r=await fetch("/api/tiendanube?action=seguimiento&dias="+WA_DIAS); const d=await r.json().catch(()=>({}));
    if(!r.ok||!d.ok) WA_ERR=d.error||("Error "+r.status); else { WA_LISTA=d.pedidos||[]; WA_TS=Date.now(); }
  }catch(e){ WA_ERR="No me pude conectar con Tienda Nube"; }
  WA_BUSY=false; if(OPVIEW==="whatsapp") vistaWhatsApp(true);
}
/* Para avisar: ya despachado (no solo con etiqueta), de los últimos 7 días y sin avisar: así no se reavisa a clientes viejos */
function waParaAvisar(p,st,k){ return !!p.tracking && !st.avisado && k==="camino" && (!p.enviadoEl || waDias(p.enviadoEl)<=7); }
function waFiltrada(){
  const E=waEstado(), q=avNorm(WA_Q);
  let L=WA_LISTA.map(p=>({p,st:E[p.tnId]||{}}));
  if(q) L=L.filter(x=>avNorm((x.p.cliente||"")+" "+x.p.ref+" "+x.p.tracking).includes(q));
  const f=x=>waFlag(x.p,x.st).k;
  L=L.filter(x=>{ const k=f(x);
    if(WA_TAB==="avisar") return waParaAvisar(x.p,x.st,k);
    if(WA_TAB==="fallido") return k==="fallido"||k==="demora";
    if(WA_TAB==="camino") return k==="camino"||k==="demora";
    if(WA_TAB==="entregado") return k==="entregado";
    return true; });
  return L.sort((a,b)=>String(b.p.creado).localeCompare(String(a.p.creado)));
}
function waCuentas(){ const E=waEstado(); const c={avisar:0,fallido:0,camino:0,entregado:0,todos:WA_LISTA.length};
  WA_LISTA.forEach(p=>{ const st=E[p.tnId]||{}; const k=waFlag(p,st).k;
    if(waParaAvisar(p,st,k)) c.avisar++; if(k==="fallido"||k==="demora") c.fallido++; if(k==="camino"||k==="demora") c.camino++; if(k==="entregado") c.entregado++; });
  return c; }
function waFila(x,i){
  const p=x.p, st=x.st, F=waFlag(p,st), tel=avTel(p.tel);
  return `<div class="card" style="margin-bottom:10px;padding:14px 16px;border-left:5px solid ${F.c}">
    <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(p.cliente||"—")}</b><span class="chip" style="background:${F.c};color:#fff;font-size:11px">${esc(F.t)}</span></div>
    <div class="muted" style="font-size:13px;margin-top:2px">${esc(p.ref)} · ${esc(p.correo||"Correo")} · ${tel?("+"+tel):'<b style="color:#b45309">sin teléfono</b>'}${p.ciudad?(" · "+esc(p.ciudad)):""}</div>
    <div style="font-size:13.5px;margin-top:4px">${p.tracking?("Código: <b>"+esc(p.tracking)+"</b>"):'<span class="muted">Todavía sin código de seguimiento</span>'}${st.avisado?` <span class="chip">✅ avisado ${avFecha(st.avisado)}</span>`:""}${st.fallidoAv?` <span class="chip">↩ aviso de fallido ${avFecha(st.fallidoAv)}</span>`:""}</div>
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
      <button class="btn sm green" ${(p.tracking&&tel)?"":"disabled"} onclick="waAbrir('${esc(String(p.tnId))}','enviado')">📦 Enviar código</button>
      <button class="btn sm ${F.k==="fallido"?"red":"ghost"}" ${tel?"":"disabled"} onclick="waAbrir('${esc(String(p.tnId))}','fallido')">↩ Envío fallido</button>
      <button class="btn sm ghost" onclick="waToggle('${esc(String(p.tnId))}','retornado')">${st.retornado?"Quitar retornado":"Marcar retornado"}</button>
      ${st.avisado?`<button class="btn sm ghost" onclick="waToggle('${esc(String(p.tnId))}','avisado')">Desmarcar avisado</button>`:`<button class="btn sm ghost" onclick="waToggle('${esc(String(p.tnId))}','avisado')">Ya avisé</button>`}
    </div></div>`;
}
function waToggle(id,campo){ const st=waEstado()[id]||{}; waMarca(id,campo,!st[campo]); vistaWhatsApp(true); }
function waPintar(){
  const el=document.getElementById("waLista"); if(!el) return;
  if(WA_BUSY && !WA_LISTA.length){ el.innerHTML='<div class="muted" style="padding:20px;text-align:center">Consultando Tienda Nube…</div>'; return; }
  if(WA_ERR){ el.innerHTML=`<div class="card" style="padding:14px;color:#b00020">⚠ ${esc(WA_ERR)}</div>`; return; }
  const L=waFiltrada();
  el.innerHTML=L.length?L.map(waFila).join(""):'<div class="muted" style="padding:20px;text-align:center">No hay pedidos en esta lista.</div>';
}
function vistaWhatsApp(sinTraer){
  const c=waCuentas();
  const tabs=[["avisar","Para avisar",c.avisar],["fallido","⚠ Fallidos / demora",c.fallido],["camino","En camino",c.camino],["entregado","Entregados",c.entregado],["todos","Todos",c.todos]];
  const mr=WA_MAIL_RES;
  app().innerHTML=`<div class="title">📲 WhatsApp Labs</div>
    <div class="subtitle">Pedidos de Tienda Nube de Labs. Mandá el código de seguimiento o el aviso de envío fallido desde tu WhatsApp Business. Vos revisás y apretás enviar.</div>
    <div class="row" style="gap:8px;margin:12px 0;flex-wrap:wrap;align-items:center">
      <input value="${esc(WA_Q)}" placeholder="Buscar cliente, N° de pedido o código" oninput="WA_Q=this.value;waPintar()" style="flex:1;min-width:200px;padding:10px;border:1px solid var(--border);border-radius:10px;font:inherit;background:var(--bg)">
      <select onchange="WA_DIAS=+this.value;waTraer(true)" style="padding:10px;border:1px solid var(--border);border-radius:10px;font:inherit;background:var(--bg)">${[15,30,60].map(d=>`<option value="${d}" ${WA_DIAS===d?"selected":""}>últimos ${d} días</option>`).join("")}</select>
      <button class="btn sm ghost" onclick="waTraer(true)">${WA_BUSY?"Consultando…":"↻ Actualizar"}</button>
      <button class="btn sm ghost" onclick="waEditarMsg()">✏️ Mensajes</button></div>
    <div class="seg" style="flex-wrap:wrap;margin-bottom:12px">${tabs.map(t=>`<button class="${WA_TAB===t[0]?"on":""}" onclick="WA_TAB='${t[0]}';vistaWhatsApp(true)">${t[1]} (${t[2]})</button>`).join("")}</div>
    <details class="card" style="padding:12px 16px;margin-bottom:12px" ${mr?"open":""}><summary style="cursor:pointer;font-weight:600">📧 Mails del correo (pegá el texto)</summary>
      <div class="muted" style="font-size:12.5px;margin:6px 0">Pegá el mail de Correo Argentino / Andreani. Si trae un código de la lista y dice retornado o no entregado, marco el pedido para avisarle.</div>
      <textarea id="waMail" rows="4" placeholder="Pegá acá el mail…" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:10px;font:inherit;background:var(--bg)"></textarea>
      <button class="btn sm green" style="margin-top:8px" onclick="waLeerMail()">Detectar</button>
      ${mr?`<div style="margin-top:10px;font-size:14px">${mr}</div>`:""}</details>
    <div id="waLista"></div>`;
  waPintar();
  if(!sinTraer) waTraer(false);
}
function waLeerMail(){
  const t=(document.getElementById("waMail")||{}).value||""; if(!t.trim()){ toast("Pegá el texto del mail"); return; }
  const falla=/retornad|devuelt|devoluci|no pudo ser entregad|no entregad|rechazad|visita fallida|destinatario ausente|sucursal.*(espera|retir)/i.test(t);
  const comp=t.replace(/\s+/g,"").toUpperCase();
  const hits=WA_LISTA.filter(p=>p.tracking && comp.includes(String(p.tracking).replace(/\s+/g,"").toUpperCase()));
  if(!hits.length){ WA_MAIL_RES=`<span style="color:#9a6700">No encontré ningún código de seguimiento de la lista en ese mail.</span>`; vistaWhatsApp(true); return; }
  hits.forEach(p=>{ if(falla) waMarca(p.tnId,"retornado",true); });
  WA_MAIL_RES=hits.map(p=>`<b>${esc(p.cliente||"—")}</b> (${esc(p.ref)}, código ${esc(p.tracking)}): ${falla?'<span style="color:#b00020"><b>figura como RETORNADO/no entregado</b> → marcado. <a href="#" onclick="waAbrir(\''+esc(String(p.tnId))+'\',\'fallido\');return false">Preparar mensaje</a></span>':'el mail no dice que haya fallado la entrega.'}`).join("<br>");
  vistaWhatsApp(true);
}
function waAbrir(id,tipo){
  const p=WA_LISTA.find(x=>String(x.tnId)===String(id)); if(!p) return;
  const txt=tipo==="fallido"?waTextoFallido(p):waTextoEnviado(p);
  avCerrar();
  const ov=document.createElement("div"); ov.id="avOv";
  ov.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto";
  ov.innerHTML=`<div class="card" style="max-width:560px;width:100%;padding:18px"><b>${tipo==="fallido"?"↩ Envío fallido":"📦 Código de seguimiento"} · ${esc(p.cliente||"")}</b>
    <div class="muted" style="font-size:13px;margin:2px 0 10px">+${avTel(p.tel)} · ${esc(p.ref)}</div>
    <textarea id="waMsg" rows="12" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:9px;font:inherit;background:var(--bg)">${esc(txt)}</textarea>
    <div class="row" style="gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn sm ghost" onclick="avCerrar()">Cancelar</button>
    <button class="btn sm green" onclick="waEnviar('${esc(String(id))}','${tipo}')">Abrir WhatsApp</button></div></div>`;
  document.body.appendChild(ov);
}
function waEnviar(id,tipo){
  const p=WA_LISTA.find(x=>String(x.tnId)===String(id)), t=document.getElementById("waMsg"); if(!p||!t) return;
  window.open("https://wa.me/"+avTel(p.tel)+"?text="+encodeURIComponent(t.value),"_blank");   // sincrónico: evita el bloqueo de ventanas
  waMarca(id,tipo==="fallido"?"fallidoAv":"avisado",true); avCerrar(); vistaWhatsApp(true);
}
function waEditarMsg(){
  avCerrar();
  const ov=document.createElement("div"); ov.id="avOv";
  ov.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto";
  ov.innerHTML=`<div class="card" style="max-width:560px;width:100%;padding:18px"><b>Mensaje de envío fallido</b>
    <div class="muted" style="font-size:12.5px;margin:4px 0 8px">Se usa {nombre}. El mensaje con el código de seguimiento se edita en Pedidos → Avisos de envío → "Mensaje y links". Se guarda en este navegador.</div>
    <textarea id="waCfgM" rows="13" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:9px;font:inherit;background:var(--bg)">${esc(waMsgFallido())}</textarea>
    <div class="row" style="gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn sm ghost" onclick="try{localStorage.removeItem(WA_CFG_KEY)}catch(e){};avCerrar();toast('Restaurado')">Restaurar</button><button class="btn sm ghost" onclick="avCerrar()">Cancelar</button>
    <button class="btn sm green" onclick="try{localStorage.setItem(WA_CFG_KEY,document.getElementById('waCfgM').value)}catch(e){};avCerrar();toast('Guardado')">Guardar</button></div></div>`;
  document.body.appendChild(ov);
}
