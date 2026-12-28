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
const WA_KEY="waLabsEstado", WA_CFG_KEY="waLabsMensajes", WA_ENV_KEY="waLabsEnviado";
const WA_ENVIADO0="¡Hola {nombre}! 😊\n\nTe contamos que tu pedido {orden} de Labs Nutrition fue despachado {cuando} con {correo}. 🚚\n\n📦 Código de seguimiento: {codigo}\n🔎 Podés seguirlo acá: {link}\n\nTe pedimos que estés atento/a a la llegada del paquete y, si podés, que haya alguien para recibirlo: la entrega depende del correo y, si no logran entregarlo, el envío puede volver al laboratorio.\n\nPor nuestras políticas, en ese caso coordinamos el reenvío con vos: a sucursal de correo es sin cargo, y a domicilio el costo del envío queda a tu cargo.\n\nCualquier duda o novedad, escribinos por acá y te ayudamos. ¡Muchas gracias por elegirnos! 💚";
const WA_FALLIDO0="Hola {nombre}! 👋\n\nEntendemos tu problema. Chequeamos el envío y figura como retornado. Desconocemos el motivo por el que no pudo ser entregado, ya que la entrega depende del correo y es ajena al laboratorio.\n\nPor nuestras políticas internas, en estos casos las opciones de reenvío son:\n\n📦 A sucursal de correo: sin cargo.\n🏠 A domicilio: el costo del envío queda a tu cargo.\n\n¿Cuál preferís? Confirmanos también tu dirección completa, código postal y un teléfono de contacto, así coordinamos el reenvío.";
let WA_LISTA=[], WA_TS=0, WA_BUSY=false, WA_TAB="avisar", WA_Q="", WA_DIAS=5, WA_ERR="", WA_MAIL_RES=null;
function waEstado(){ try{ return JSON.parse(localStorage.getItem(WA_KEY))||{}; }catch(e){ return {}; } }
function waGuardarEstado(e){ try{ localStorage.setItem(WA_KEY,JSON.stringify(e)); }catch(x){} }
function waMarca(id,campo,v){ const e=waEstado(); e[id]=e[id]||{}; if(v) e[id][campo]=Date.now(); else delete e[id][campo]; waGuardarEstado(e); }
function waMsgFallido(){ try{ return localStorage.getItem(WA_CFG_KEY)||WA_FALLIDO0; }catch(e){ return WA_FALLIDO0; } }
function waFechaCorta(ts){ if(!ts) return ""; const d=new Date(ts); if(isNaN(d)) return ""; const dd=String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0"); return dd+" "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"); }
/* Tienda Nube no informa cuándo se generó la etiqueta: guardo la primera vez que esta pantalla ve el código de cada pedido */
function waRegistrarCodigos(){ const e=waEstado(); let cambio=false; const primera=!Object.values(e).some(x=>x&&x.codigoVisto);
  WA_LISTA.forEach(p=>{ if(!p.tracking) return; e[p.tnId]=e[p.tnId]||{}; if(!e[p.tnId].codigoVisto){ e[p.tnId].codigoVisto=Date.now(); e[p.tnId].codigoDesdeInicio=primera; cambio=true; } });
  if(cambio) waGuardarEstado(e); }
function waNombre(p){ return (String(p.cliente||"").trim().split(/\s+/)[0]||""); }
function waLink(p){ if(p.trackingUrl) return p.trackingUrl; return avLink({correo:p.correo,tracking:p.tracking}); }
function waMsgEnviado(){ try{ return localStorage.getItem(WA_ENV_KEY)||WA_ENVIADO0; }catch(e){ return WA_ENVIADO0; } }
function waCuando(p){ const d=waDias(p.enviadoEl); if(!p.enviadoEl||d<=0) return "el día de hoy"; if(d===1) return "ayer"; const f=new Date(p.enviadoEl); return "el "+String(f.getDate()).padStart(2,"0")+"/"+String(f.getMonth()+1).padStart(2,"0"); }
function waTextoEnviado(p){
  let t=waMsgEnviado(); const l=waLink(p);
  if(!l) t=t.split("\n").filter(x=>!x.includes("{link}")).join("\n");
  const corr=String(p.correo||"").replace(/^Envío Nube - /,"").replace(/ a domicilio$/i,"").trim()||"el correo";
  return t.replace(/\{nombre\}/g,waNombre(p)).replace(/\{orden\}/g,(String(p.ref).startsWith("#")?p.ref:"#"+p.ref))
    .replace(/\{cuando\}/g,waCuando(p)).replace(/\{correo\}/g,corr).replace(/\{codigo\}/g,String(p.tracking||"").trim()).replace(/\{link\}/g,l);
}
function waTextoFallido(p){ return waMsgFallido().replace(/\{nombre\}/g,waNombre(p)); }
function waEntregado(p){ return /deliver|entreg/i.test(p.envio+" "+p.foEstado); }
function waDias(ts){ return ts?Math.floor((Date.now()-new Date(ts).getTime())/86400000):0; }
function waFlag(p,st){
  if(p.estado==="cancelled") return {k:"cancelado",t:"✖ Cancelado",c:"#6b6b80"};
  if(p.pago && p.pago!=="paid") return {k:"impago",t:"💲 Pago pendiente",c:"#9a6700"};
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
    if(!r.ok||!d.ok) WA_ERR=d.error||("Error "+r.status); else { WA_LISTA=d.pedidos||[]; WA_TS=Date.now(); waRegistrarCodigos(); }
  }catch(e){ WA_ERR="No me pude conectar con Tienda Nube"; }
  WA_BUSY=false; if(OPVIEW==="whatsapp") vistaWhatsApp(true);
}
/* Para avisar: ya despachado (no solo con etiqueta), de los últimos 7 días y sin avisar: así no se reavisa a clientes viejos */
/* Se avisa si ya tiene código (la etiqueta ya está generada/impresa) o figura despachado, desde el pedido WA_DESDE */
const WA_DESDE=5422;
function waNum(p){ return parseInt(String(p.ref).replace(/\D/g,""),10)||0; }
function waParaAvisar(p,st,k){ return !!p.tracking && !st.avisado && (k==="camino"||k==="preparando") && waNum(p)>=WA_DESDE; }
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
  /* mismo orden que el administrador de Tienda Nube: el pedido más nuevo (N° más alto) primero */
  const num=x=>parseInt(String(x.p.ref).replace(/\D/g,""),10)||0;
  return L.sort((a,b)=>num(b)-num(a));
}
function waCuentas(){ const E=waEstado(); const c={avisar:0,fallido:0,camino:0,entregado:0,todos:WA_LISTA.length};
  WA_LISTA.forEach(p=>{ const st=E[p.tnId]||{}; const k=waFlag(p,st).k;
    if(waParaAvisar(p,st,k)) c.avisar++; if(k==="fallido"||k==="demora") c.fallido++; if(k==="camino"||k==="demora") c.camino++; if(k==="entregado") c.entregado++; });
  return c; }
function waFila(x,i){
  const p=x.p, st=x.st, F=waFlag(p,st), tel=avTel(p.tel);
  return `<div class="card" style="margin-bottom:10px;padding:14px 16px;border-left:5px solid ${F.c}">
    <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(p.cliente||"—")}</b><span class="chip" style="background:${F.c};color:#fff;font-size:11px">${esc(F.t)}</span></div>
    <div class="muted" style="font-size:13px;margin-top:2px">${esc(p.ref)} · 🗓 ${esc(waFechaCorta(p.creado))}${p.enviadoEl?(" · despachado "+esc(waFechaCorta(p.enviadoEl))):""} · ${esc(p.correo||"Correo")} · ${tel?("+"+tel):'<b style="color:#b45309">sin teléfono</b>'}${p.ciudad?(" · "+esc(p.ciudad)):""}</div>
    <div style="font-size:13.5px;margin-top:4px">${p.tracking?("Código: <b>"+esc(p.tracking)+"</b>"+(st.codigoVisto?(st.codigoDesdeInicio?' <span class="muted">· etiqueta generada antes del ':' <span class="muted">· etiqueta generada ')+esc(waFechaCorta(st.codigoVisto))+"</span>":"")):'<span class="muted">Todavía sin código de seguimiento</span>'}${st.avisado?` <span class="chip">✅ avisado ${avFecha(st.avisado)}</span>`:""}${st.fallidoAv?` <span class="chip">↩ aviso de fallido ${avFecha(st.fallidoAv)}</span>`:""}</div>
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
      <button class="btn sm green" ${(p.tracking&&tel)?"":"disabled"} onclick="waAbrir('${esc(String(p.tnId))}','enviado')">📦 Enviar código</button>
      <button class="btn sm ${F.k==="fallido"?"red":"ghost"}" ${tel?"":"disabled"} onclick="waAbrir('${esc(String(p.tnId))}','fallido')">↩ Envío fallido</button>
      ${waLink(p)?`<a class="btn sm ghost" href="${esc(waLink(p))}" target="_blank" rel="noopener">🔎 Ver seguimiento</a>`:""}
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
    <div class="subtitle">Pedidos de Tienda Nube de Labs. Mandá el código de seguimiento o el aviso de envío fallido desde tu WhatsApp Business. Vos revisás y apretás enviar. Tienda Nube informa si el pedido está sin despachar, despachado o entregado; si pasan 10 días sin entregarse sale como demora: mirá el seguimiento y, si volvió, tocá "Envío fallido".</div>
    <div class="row" style="gap:8px;margin:12px 0;flex-wrap:wrap;align-items:center">
      <input value="${esc(WA_Q)}" placeholder="Buscar cliente, N° de pedido o código" oninput="WA_Q=this.value;waPintar()" style="flex:1;min-width:200px;padding:10px;border:1px solid var(--border);border-radius:10px;font:inherit;background:var(--bg)">
      <select onchange="WA_DIAS=+this.value;waTraer(true)" style="padding:10px;border:1px solid var(--border);border-radius:10px;font:inherit;background:var(--bg)">${[5,10,15,30,60].map(d=>`<option value="${d}" ${WA_DIAS===d?"selected":""}>últimos ${d} días</option>`).join("")}</select>
      <button class="btn sm ghost" onclick="waTraer(true)">${WA_BUSY?"Consultando…":"↻ Actualizar"}</button>
      <button class="btn sm ghost" onclick="waEditarMsg()">✏️ Mensajes</button></div>
    <div class="seg" style="flex-wrap:wrap;margin-bottom:12px">${tabs.map(t=>`<button class="${WA_TAB===t[0]?"on":""}" onclick="WA_TAB='${t[0]}';vistaWhatsApp(true)">${t[1]} (${t[2]})</button>`).join("")}</div>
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
  const ta=(id,v,r)=>`<textarea id="${id}" rows="${r}" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:9px;font:inherit;background:var(--bg)">${esc(v)}</textarea>`;
  ov.innerHTML=`<div class="card" style="max-width:600px;width:100%;padding:18px"><b>Mensajes de WhatsApp Labs</b>
    <div class="muted" style="font-size:12.5px;margin:4px 0 8px">Variables: {nombre} {orden} {cuando} {correo} {codigo} {link}. Si no hay link, esa línea se omite. Se guardan en este navegador.</div>
    <span class="label">📦 Envío despachado (con código de seguimiento)</span>${ta("waCfgE",waMsgEnviado(),11)}
    <span class="label" style="margin-top:10px;display:block">↩ Envío fallido / retornado</span>${ta("waCfgM",waMsgFallido(),9)}
    <div class="row" style="gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn sm ghost" onclick="try{localStorage.removeItem(WA_CFG_KEY);localStorage.removeItem(WA_ENV_KEY)}catch(e){};avCerrar();toast('Restaurados')">Restaurar</button><button class="btn sm ghost" onclick="avCerrar()">Cancelar</button>
    <button class="btn sm green" onclick="try{localStorage.setItem(WA_CFG_KEY,document.getElementById('waCfgM').value);localStorage.setItem(WA_ENV_KEY,document.getElementById('waCfgE').value)}catch(e){};avCerrar();toast('Guardados')">Guardar</button></div></div>`;
  document.body.appendChild(ov);
}
