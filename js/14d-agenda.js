/* ============================================================
   14d-agenda — Pedidos AGENDADOS para despachar otro día + control de la etiqueta
   Un pedido con `despacharEl` (AAAA-MM-DD) futuro queda fuera de las listas de hoy (ver agendadoFuturo en 01-config).
   Llegado el día se busca la etiqueta (Mercado Libre: se consulta sola; correo/Tienda Nube: se adjunta el PDF)
   y se compara contra el pedido. Si algo no cuadra se avisa (pantalla, cartel y Telegram).
   ============================================================ */

const ag_norm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9ñ ]/g," ").replace(/\s+/g," ").trim();
function fechaCorta(iso){ const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m?(m[3]+"/"+m[2]):""; }
function sumarDiasISO(iso,n){ const [y,m,d]=iso.split("-").map(Number); const t=new Date(y,m-1,d+n);
  return t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0"); }

/* Texto de un PDF en base64 (sin caché: sirve también para etiquetas que todavía no están guardadas) */
async function pdfB64Texto(b64){
  if(!b64 || typeof pdfjsLib==="undefined") return "";
  let t="";
  try{ const bin=atob(b64); const arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    const pdf=await pdfjsLib.getDocument({data:arr}).promise;
    for(let n=1;n<=Math.min(pdf.numPages,3);n++){ const tc=await (await pdf.getPage(n)).getTextContent(); t+=tc.items.map(x=>x.str).join(" ")+"\n"; }
  }catch(e){ logErr("auto",e); }
  return t;
}

/* Compara la etiqueta del pedido contra el pedido. Devuelve una lista de textos con lo que NO cuadra (vacía = todo bien).
   Es conservadora a propósito: prefiere callar ante la duda antes que dar falsas alarmas. */
async function etiquetaProblemas(p){
  if(!p.etiquetaPdf) return ["Todavía no tiene etiqueta"];
  if(canalDe(p)!=="ml_flex") return [];   // la comparación de datos es solo para Mercado Libre; correo/Tienda Nube: alcanza con que haya etiqueta
  const txt=await pdfB64Texto(p.etiquetaPdf);
  if(!txt.trim()) return ["No pude leer el texto de la etiqueta (puede ser una imagen). Revisala a mano."];
  const out=[], T=ag_norm(txt), D=txt.replace(/\D/g,"");
  const toks=ag_norm(p.cliente).split(" ").filter(w=>w.length>=3);
  if(toks.length){ const hit=toks.filter(w=>T.includes(w)).length;
    if(hit/toks.length<0.5) out.push('El nombre de la etiqueta no coincide con "'+p.cliente+'"'); }
  const cp=String(p.cp||"").replace(/\D/g,"").slice(-4);
  if(cp.length===4 && !D.includes(cp)) out.push("El código postal de la etiqueta no coincide (el pedido dice "+cp+")");
  const env=String(p.envio||"").replace(/\D/g,"");
  if(canalDe(p)==="ml_flex" && env.length>=8 && !D.includes(env)) out.push("El N° de envío de Mercado Libre ("+env+") no aparece en la etiqueta");
  if(p.id){ const otro=soloPedidos().find(o=>o.id!==p.id && o.estado!=="anulado" && o.etiquetaPdf && o.etiquetaPdf===p.etiquetaPdf);
    if(otro) out.push("Esta misma etiqueta ya está en el pedido de "+(otro.cliente||"otro cliente")+" ("+numOrden(otro)+")"); }
  return out;
}

/* Revisa la etiqueta de un pedido, guarda el resultado y avisa si hay algo raro. b64 = etiqueta recién adjuntada (todavía no guardada) */
async function verificarEtiquetaPedido(id,b64,silencioso){
  const p=PEDIDOS.find(x=>x.id===id); if(!p) return [];
  if(canalDe(p)!=="ml_flex") return [];   // solo Mercado Libre se compara contra el pedido
  const pr=await etiquetaProblemas(b64?Object.assign({},p,{etiquetaPdf:b64}):p);
  try{ await DB.update(id,{etiquetaCheck:{ts:Date.now(), ok:!pr.length, problemas:pr}}); }catch(e){ logErr("auto",e); }
  if(pr.length && !silencioso) notify("⚠ LA ETIQUETA NO CUADRA\n\n"+(p.cliente||"—")+" · "+numOrden(p)+"\n\n• "+pr.join("\n• ")+"\n\nRevisá que sea la etiqueta de este pedido antes de pegarla.");
  return pr;
}

/* Consulta a Mercado Libre por la etiqueta de un pedido; si ya existe la guarda en el pedido */
async function detectarEtiquetaML(p){
  try{
    const ids=(p.mlOrderIds&&p.mlOrderIds.length?p.mlOrderIds:[String(p.ref||"").replace(/\D/g,"")]).join(",");
    const r=await fetch("/api/mercadolibre?action=reparar&empresa="+encodeURIComponent(p.empresa)+"&ids="+encodeURIComponent(ids));
    const d=await r.json().catch(()=>({}));
    if(!r.ok||!d.ok) return {ok:false, motivo:"No pude consultar Mercado Libre"};
    const upd={}; if(d.envio && !p.envio) upd.envio=d.envio;
    if(d.etiquetaPdf){ upd.etiquetaPdf=d.etiquetaPdf; upd.etiquetaPdfNombre=d.etiquetaPdfNombre; upd.etiquetaMotivo=""; upd.pasaManana=false; }
    else { upd.etiquetaMotivo=d.motivo||"Mercado Libre todavía no generó la etiqueta"; }
    if(d.etiquetaPdf) upd.etiquetaNoDisp=false;
    if(Object.keys(upd).length) await DB.update(p.id,upd);
    return {ok:true, conEtiqueta:!!d.etiquetaPdf, motivo:d.motivo||""};
  }catch(e){ logErr("auto",e); return {ok:false, motivo:"No pude consultar Mercado Libre"}; }
}

async function agendarPedido(id,iso){
  iso=String(iso||"");
  try{ await DB.update(id,{despacharEl:iso}); toast(iso?("Agendado para el "+fechaCorta(iso)+" 📅"):"Quitado de la agenda"); }
  catch(e){ logErr("auto",e); toast("No pude guardar la fecha, probá de nuevo"); return; }
  vistaOperador();
}
function agendarLoteImport(v){ IMP_FILAS.forEach((f,i)=>{ if(IMP_SEL[i]) f.despacharEl=v||""; }); mostrarPreviewImport(); }

/* "Etiqueta no disponible": se puede marcar en pedidos de correo, agencia y Flex (FULL no: lo despacha Mercado Libre).
   El pedido sigue su camino normal, sin alarmas por falta de etiqueta, y sale con la etiqueta propia de la app. */
const puedeNoDisp=p=>!!p && !p.full && (canalDe(p)==="ml_flex" || p.metodo==="correo");
async function marcarEtiquetaNoDisp(id,on){
  const p=PEDIDOS.find(x=>x.id===id); if(!p) return;
  if(on && !puedeNoDisp(p)){ toast("Solo para correo, agencia y Flex (FULL no: lo despacha Mercado Libre)"); return; }
  let motivo="";
  if(on){ const m=prompt("¿Por qué no hay etiqueta? (opcional)\nEj.: ML no la generó, el correo no la entregó…",""); if(m===null) return; motivo=(m||"").trim()||"Etiqueta no disponible"; }
  try{ await DB.update(id,{etiquetaNoDisp:!!on, etiquetaNoDispMotivo:on?motivo:"", ...(on?{pasaManana:false}:{})});
    toast(on?"Marcado: etiqueta no disponible 🚫 (sale con nuestra etiqueta)":"Vuelve a esperar la etiqueta"); }
  catch(e){ logErr("auto",e); toast("No pude guardarlo, probá de nuevo"); return; }
  vistaOperador();
}
const sinEtiquetaSinMarca=p=>!p.etiquetaPdf && !p.etiquetaNoDisp;

/* Pedidos agendados que no se terminaron */
const agendados=()=>soloPedidos().filter(p=>p.despacharEl && !["entregado","confirmado","anulado"].includes(p.estado));

/* El control: para los de hoy (o atrasados) busca/revisa la etiqueta y avisa si falta o no cuadra.
   También consulta ML un día antes, para llegar con la etiqueta lista. */
let AGENDA_BUSY=false;
async function revisarAgenda(manual){
  if(AGENDA_BUSY) return null; AGENDA_BUSY=true;
  try{
    // pedidos de ML cuyo día de envío es futuro y todavía no tienen fecha: los agendo solos a ese día (una sola vez, para respetar si después lo cambiás)
    { const hoy0=hoyISO();
      for(const p of soloPedidos().filter(p=>p.estado==="pendiente" && !p.despacharEl && !p.agendaAuto && p.fechaEnvio && p.fechaEnvio>hoy0)){
        try{ await DB.update(p.id,{despacharEl:p.fechaEnvio, agendaAuto:true}); }catch(e){ logErr("auto",e); }
      } }
    // pedidos de ML que ya tienen etiqueta pero que ML programó para otro día: le pregunto a ML qué día es y los agendo (una consulta por pedido y por día)
    { const hoy1=hoyISO(); let n=0;
      for(const p of soloPedidos().filter(p=>p.estado==="pendiente" && canalDe(p)==="ml_flex" && !p.despacharEl && !p.agendaAuto && p.fechaMLchk!==hoy1)){
        if(n++>=12) break;
        try{
          const ids=(p.mlOrderIds&&p.mlOrderIds.length?p.mlOrderIds:[String(p.ref||"").replace(/\D/g,"")]).join(",");
          const r=await fetch("/api/mercadolibre?action=fecha&empresa="+encodeURIComponent(p.empresa)+"&ids="+encodeURIComponent(ids)+(String(p.envio||"").replace(/\D/g,"").length>=8?"&envio="+String(p.envio).replace(/\D/g,""):""));
          const d=await r.json().catch(()=>({}));
          if(!r.ok||!d.ok) continue;
          const upd={fechaMLchk:hoy1};
          if(d.fechaEnvio && d.fechaEnvio>hoy1){ upd.despacharEl=d.fechaEnvio; upd.fechaEnvio=d.fechaEnvio; upd.agendaAuto=true; }
          await DB.update(p.id,upd);
        }catch(e){ logErr("auto",e); }
      } }
    const hoy=hoyISO(), manana=sumarDiasISO(hoy,1);
    const lista=agendados().filter(p=>p.despacharEl<=manana);
    for(const p of lista){
      let q=PEDIDOS.find(x=>x.id===p.id)||p;
      if(!q.etiquetaPdf && canalDe(q)==="ml_flex") await detectarEtiquetaML(q);
    }
    const issues=[];
    for(const p of agendados().filter(p=>p.despacharEl<=manana)){
      const q=PEDIDOS.find(x=>x.id===p.id)||p;
      const pr=await etiquetaProblemas(q);
      const due=q.despacharEl<=hoy;
      if(q.etiquetaPdf && canalDe(q)==="ml_flex"){ const ok=!pr.length; const prev=q.etiquetaCheck;
        if(!prev || prev.ok!==ok || (prev.problemas||[]).join("|")!==pr.join("|")){ try{ await DB.update(q.id,{etiquetaCheck:{ts:Date.now(),ok,problemas:pr}}); }catch(e){ logErr("auto",e); } } }
      if(pr.length && due && !(q.etiquetaNoDisp && !q.etiquetaPdf)) issues.push({p:q, problemas:pr});   // marcado "no disponible": no es un problema
    }
    if(issues.length){
      const firma=hoy+"|"+issues.map(i=>i.p.id+":"+i.problemas.join(",")).join(";");
      let ya=""; try{ ya=localStorage.getItem("agenda_aviso")||""; }catch(e){}
      if(manual || ya!==firma){
        try{ localStorage.setItem("agenda_aviso",firma); }catch(e){}
        const msg="📅 AGENDA DE HOY ("+fechaCorta(hoy)+"): "+issues.length+" pedido"+(issues.length===1?"":"s")+" con problemas con la etiqueta\n\n"+
          issues.map(i=>"• "+(i.p.cliente||"—")+" ("+numOrden(i.p)+"): "+i.problemas.join(" / ")).join("\n");
        notify(msg);
        try{ enviarTelegram(msg); }catch(e){ logErr("auto",e); }
      }
    } else if(manual){ toast("Agenda al día: etiquetas en orden ✓"); }
    return issues;
  } finally { AGENDA_BUSY=false; }
}
async function revisarAgendaYMostrar(){ toast("Revisando la agenda…"); await revisarAgenda(true); vistaAgenda(); }

function chipEtiquetaAgenda(p){
  const due=p.despacharEl<=hoyISO();
  if(p.etiquetaNoDisp && !p.etiquetaPdf) return `<span class="chip" style="background:#ececf0;color:#444;font-weight:700" title="${esc(p.etiquetaNoDispMotivo||'')}">🚫 etiqueta no disponible</span>`;
  if(!p.etiquetaPdf) return `<span class="chip" style="background:${due?'#ffe8e8':'#fff3cd'};color:${due?'#c62828':'#7a5a00'};font-weight:700">${due?'⚠ SIN ETIQUETA':'⏳ sin etiqueta todavía'}</span>`;
  const c=canalDe(p)==="ml_flex"?p.etiquetaCheck:null;
  if(c && !c.ok) return `<span class="chip" style="background:#ffe8e8;color:#c62828;font-weight:700">⚠ NO CUADRA</span>`;
  if(c && c.ok) return `<span class="chip" style="background:#d9f2e5;color:#0f6b40;font-weight:700">✓ etiqueta coincide</span>`;
  return `<span class="chip" style="background:#e8e6ff;color:#4b3fa8;font-weight:700">📎 con etiqueta (sin revisar)</span>`;
}
function filaAgenda(p){
  const ml=canalDe(p)==="ml_flex";
  const probs=(ml&&p.etiquetaCheck&&!p.etiquetaCheck.ok)?p.etiquetaCheck.problemas:[];
  const inp="padding:6px 8px;border:1px solid var(--border);border-radius:9px;font:inherit;background:var(--bg);font-size:13px";
  return `<div class="card" style="margin:8px 0;padding:12px 16px">
    <div style="font-weight:600">${esc(p.cliente||'—')} <span class="muted" style="font-weight:400">· ${esc(nombreEmp(p.empresa))} · ${esc(numOrden(p))}</span> ${chipEtiquetaAgenda(p)}</div>
    <div class="muted" style="font-size:13px;margin-top:2px">${esc(p.items||'—')}</div>
    ${probs.length?`<div style="font-size:12.5px;color:#c62828;margin-top:4px">${probs.map(x=>'• '+esc(x)).join('<br>')}</div>`:''}
    ${(!p.etiquetaPdf && p.etiquetaMotivo)?`<div style="font-size:12px;color:#7a5a00;margin-top:3px">${esc(p.etiquetaMotivo)}</div>`:''}
    <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center">
      <label class="muted" style="font-size:12px;display:flex;gap:6px;align-items:center">📅 <input type="date" value="${esc(p.despacharEl||'')}" onchange="agendarPedido('${p.id}',this.value)" style="${inp}"></label>
      ${ml?`<button class="btn sm ghost" onclick="buscarEtiquetaAgenda('${p.id}')">🔍 Buscar etiqueta en ML</button>`
          :`<label class="btn sm ghost" style="cursor:pointer">${p.etiquetaPdf?'📎 Cambiar PDF':'📎 Adjuntar PDF'}<input type="file" accept="application/pdf" style="display:none" onchange="adjuntarEtiquetaCorreo('${p.id}',this.files[0])"></label>`}
      ${(p.etiquetaPdf&&ml)?`<button class="btn sm ghost" onclick="verificarEtiquetaPedido('${p.id}').then(r=>{ if(!r.length) toast('La etiqueta coincide ✓'); vistaAgenda(); })">✔ Revisar etiqueta</button>`:''}
      ${(puedeNoDisp(p)&&!p.etiquetaPdf)?(p.etiquetaNoDisp?`<button class="btn sm ghost" onclick="marcarEtiquetaNoDisp('${p.id}',false)">↩ Volver a esperar la etiqueta</button>`:`<button class="btn sm ghost" onclick="marcarEtiquetaNoDisp('${p.id}',true)">🚫 Etiqueta no disponible</button>`):''}
      ${p.despacharEl?`<button class="btn sm ghost" onclick="agendarPedido('${p.id}','')">Despachar hoy</button>`:''}
    </div></div>`;
}
async function buscarEtiquetaAgenda(id){
  const p=PEDIDOS.find(x=>x.id===id); if(!p) return;
  toast("Consultando a Mercado Libre…");
  const r=await detectarEtiquetaML(p);
  if(!r.ok) toast(r.motivo); else if(r.conEtiqueta){ toast("Etiqueta encontrada ✓"); await verificarEtiquetaPedido(id,null,false); } else toast(r.motivo||"Todavía no hay etiqueta");
  vistaAgenda();
}

function vistaAgenda(){
  const hoy=hoyISO();
  const ag=agendados().sort((a,b)=>String(a.despacharEl).localeCompare(String(b.despacharEl)));
  const grupos={}; ag.forEach(p=>{ (grupos[p.despacharEl]=grupos[p.despacharEl]||[]).push(p); });
  const sinFecha=soloPedidos().filter(p=>!p.despacharEl && esParaManana(p));
  const inp="padding:6px 8px;border:1px solid var(--border);border-radius:9px;font:inherit;background:var(--bg);font-size:13px";
  const nProb=ag.filter(p=>p.despacharEl<=hoy && ((!p.etiquetaPdf&&!p.etiquetaNoDisp) || (canalDe(p)==="ml_flex"&&p.etiquetaCheck&&!p.etiquetaCheck.ok))).length;
  app().innerHTML=`
    <div class="title">Agenda de despachos</div>
    <div class="subtitle">Pedidos con fecha de despacho (ej. 29/12). Quedan fuera de las listas de hoy. Cuando sube la etiqueta de Mercado Libre (la busco sola o la cargás acá) se la asigno a su pedido, y si algo no cuadra te aviso.</div>
    <div class="row" style="gap:8px;margin-bottom:14px;flex-wrap:wrap"><button class="btn sm" onclick="revisarAgendaYMostrar()">🔍 Revisar ahora</button>
      <label class="btn sm ghost" style="cursor:pointer">📎 Cargar etiquetas de ML (se asignan a su pedido)<input type="file" accept="application/pdf" multiple style="display:none" onchange="cargarEtiquetasAgenda(this.files)"></label></div>
    ${nProb?`<div class="hint" style="margin-bottom:12px;padding:8px 10px;background:#ffe8e8;color:#c62828;border-radius:8px;font-weight:600">⚠ ${nProb} pedido${nProb===1?'':'s'} para hoy o atrasado${nProb===1?'':'s'} con la etiqueta sin resolver.</div>`:''}
    ${!ag.length?`<div class="card"><div class="muted" style="text-align:center;padding:24px">No hay pedidos agendados. Al importar podés elegir "📅 Despachar el…" en cada pedido (o para todos los marcados).</div></div>`:
      Object.keys(grupos).map(f=>`<div style="margin:18px 0 4px;font-weight:700;font-size:16px">📅 ${esc(fechaCorta(f))}${f===hoy?' · HOY':f<hoy?' · atrasado':''} <span class="muted" style="font-weight:400;font-size:13px">(${grupos[f].length})</span></div>`+grupos[f].map(filaAgenda).join("")).join("")}
    ${sinFecha.length?`<div style="margin:26px 0 4px;font-weight:700;font-size:16px">🌙 Sin etiqueta y sin fecha (${sinFecha.length})</div>
      <div class="muted" style="font-size:13px;margin-bottom:6px">Elegí para qué día los agendás y los controlo ese día.</div>
      ${sinFecha.map(p=>`<div class="card" style="margin:8px 0;padding:12px 16px">
        <div style="font-weight:600">${esc(p.cliente||'—')} <span class="muted" style="font-weight:400">· ${esc(nombreEmp(p.empresa))} · ${esc(numOrden(p))}</span></div>
        <div class="muted" style="font-size:13px;margin-top:2px">${esc(p.items||'—')}</div>
        <label class="muted" style="font-size:12px;display:flex;gap:6px;align-items:center;margin-top:8px">📅 Despachar el <input type="date" min="${hoy}" onchange="agendarPedido('${p.id}',this.value)" style="${inp}"></label></div>`).join("")}`:''}`;
}

/* ETIQUETAS DE MERCADO LIBRE QUE LLEGAN POR PDF → se asignan al pedido que ya estaba cargado (agendado o sin etiqueta).
   Lo llama procesarEtiquetaMLArchivo con las ventas leídas del PDF. Solo toca ventas YA cargadas y SIN etiqueta:
   las demás siguen el camino de siempre (crear pedido nuevo). Nunca pisa una etiqueta que el pedido ya tiene.
   Si algo no cuadra (nombre, CP, venta repetida, página que no se pudo separar) lo avisa y NO asigna lo dudoso. */
async function asignarEtiquetasAExistentes(filas, paginasPorVenta, adj){
  const dg=s=>String(s||"").replace(/\D/g,"").replace(/^0+/,"");
  const hechas=[], avisos=[], refs=new Set();
  for(const f of (filas||[])){
    const r=dg(f.ref), e=dg(f.envio);
    const cand=soloPedidos().filter(p=>p.estado!=="anulado" &&
      ((r && (dg(p.ref)===r || (p.mlOrderIds||[]).some(x=>dg(x)===r))) || (e.length>=8 && dg(p.envio)===e)));
    const sinEt=cand.filter(p=>!p.etiquetaPdf);
    if(!sinEt.length) continue;                                   // no está cargada (o ya tiene etiqueta): camino de siempre
    const quien=(f.cliente||"—")+" ("+(f.ref||"s/ref")+")";
    refs.add(f.ref);
    if(sinEt.length>1){ avisos.push("Hay "+sinEt.length+" pedidos con la venta de "+quien+": no sé a cuál asignarla, quedó sin asignar."); continue; }
    const p=sinEt[0];
    const pdf=paginasPorVenta[f.ref] || ((adj && (filas||[]).length===1)?adj.etiquetaPdf:null);
    if(!pdf){ avisos.push("No pude separar la hoja de "+quien+" del PDF: quedó sin asignar (subila suelta)."); continue; }
    const probs=[];
    const toks=ag_norm(p.cliente).split(" ").filter(w=>w.length>=3), ne=ag_norm(f.cliente);
    if(toks.length && ne && toks.filter(w=>ne.includes(w)).length/toks.length<0.5) probs.push('el nombre de la etiqueta ("'+f.cliente+'") no coincide con el del pedido ("'+p.cliente+'")');
    const c1=String(f.cp||"").replace(/\D/g,"").slice(-4), c2=String(p.cp||"").replace(/\D/g,"").slice(-4);
    if(c1.length===4 && c2.length===4 && c1!==c2) probs.push("el código postal de la etiqueta ("+c1+") no coincide con el del pedido ("+c2+")");
    try{
      await DB.update(p.id,{etiquetaPdf:pdf, etiquetaPdfNombre:"etiqueta-"+dg(f.ref||f.envio)+".pdf", etiquetaMotivo:"", pasaManana:false, etiquetaNoDisp:false,
        ...((f.envio && !p.envio)?{envio:String(f.envio)}:{}), etiquetaCheck:{ts:Date.now(), ok:!probs.length, problemas:probs}});
      hechas.push({p,probs});
    }catch(err){ logErr("auto",err); avisos.push("No pude guardar la etiqueta de "+quien+", probá de nuevo."); }
  }
  if(hechas.length||avisos.length){
    const lin=hechas.map(h=>"• "+(h.p.cliente||"—")+" ("+numOrden(h.p)+")"+(h.p.despacharEl?(" → agendado "+fechaCorta(h.p.despacharEl)):"")+(h.probs.length?("\n   ⚠ "+h.probs.join("; ")):""));
    const malas=hechas.filter(h=>h.probs.length).length;
    notify((hechas.length?("✅ "+hechas.length+" ETIQUETA"+(hechas.length===1?"":"S")+" ASIGNADA"+(hechas.length===1?"":"S")+" A SU PEDIDO"+(malas?(" ("+malas+" CON ALGO RARO)"):"")+"\n\n"+lin.join("\n")):"")+
      (avisos.length?((hechas.length?"\n\n":"")+"⚠ REVISAR\n\n• "+avisos.join("\n• ")):""));
  }
  return {n:hechas.length, refs};
}
/* Botón de la pantalla Agenda: subir etiquetas de ML (PDF, una o varias juntas) */
async function cargarEtiquetasAgenda(files){
  await leerEtiquetaML(files);
  if(typeof OPVIEW!=="undefined" && OPVIEW==="agenda" && !(IMP_FILAS&&IMP_FILAS.length)) vistaAgenda();
}

/* Control automático: al abrir la app (admin) y cada 30 min, solo si hay algo agendado */
function agendaAutoRun(){
  try{
    if(typeof ROL==="undefined" || ROL!=="admin" || (typeof PREVIEW!=="undefined" && PREVIEW) || typeof soloPedidos!=="function") return;
    if(!PEDIDOS.length || !agendados().length) return;
    revisarAgenda(false);
  }catch(e){ logErr("auto",e); }
}
setTimeout(agendaAutoRun,20000);
setInterval(agendaAutoRun,30*60*1000);
