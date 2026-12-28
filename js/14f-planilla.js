/* =========================================================================
   14f-planilla — Planilla de despachos IMPRIMIBLE, con el control ya cruzado:
   por empresa, cada pedido con productos, tipo de envío, etiqueta, si sigue vigente en Mercado Libre y las
   alertas (producto sin confirmar, etiqueta que no cuadra, agendado). Casillas en blanco para tildar a mano.
   ========================================================================= */
const PL_MARCAS_ML=["nutrivibe","suplemundo","sc"];
function plDig(s){ return String(s||"").replace(/\D/g,"").replace(/^0+/,""); }
function plEsc(s){ return String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }
/* trae de Mercado Libre qué pedidos siguen pendientes (por marca); devuelve {marca:Set(refs)} o {marca:null} si no pudo */
async function plTraerML(){
  const out={};
  await Promise.all(PL_MARCAS_ML.map(async m=>{
    try{
      const r=await fetch("/api/mercadolibre?action=nuevos&empresa="+m+"&desde="+sumarDiasISO(hoyISO(),-30));
      const d=await r.json(); if(!r.ok||!d.ok){ out[m]=null; return; }
      const s=new Set(); s.n=(d.pedidos||[]).length; (d.pedidos||[]).forEach(p=>{ s.add(plDig(p.ref)); if(p.envio) s.add(plDig(p.envio)); (p.mlOrderIds||[]).forEach(i=>s.add(plDig(i))); }); out[m]=s;
    }catch(e){ out[m]=null; }
  }));
  return out;
}
function plEnML(p,ml){
  if(canalDe(p)!=="ml_flex") return "—";
  const s=ml[p.empresa]; if(s===undefined||s===null) return "?";
  const ids=[p.ref,p.envio].concat(p.mlOrderIds||[]).filter(Boolean).map(plDig);
  return ids.some(i=>s.has(i))?"✓":"✗";
}
/* Semáforo del pedido: qué le falta para poder salir */
function plEstado(p,ml){
  /* Si ML ya no lo lista pero está preparado (foto verificada), es que ML lo da por despachado/en camino: no es alerta. Solo avisa si todavía no se preparó. */
  const alertas=(!(p.prods||[]).length||(p.prods||[]).some(x=>x.reconocido===false)||(p.etiquetaCheck&&!p.etiquetaCheck.ok)||(canalDe(p)==="ml_flex"&&p.estado==="pendiente"&&plEnML(p,ml)==="✗"));
  const sinEt=!p.etiquetaPdf&&!p.etiquetaNoDisp;
  const faltaPrep=p.estado==="pendiente";
  if(alertas) return {k:"rev",t:"⚠ REVISAR",c:"#b00020"};
  if(sinEt&&faltaPrep) return {k:"ambos",t:"FALTA ETIQUETA<br>Y PREPARAR",c:"#b00020"};
  if(sinEt) return {k:"etq",t:"FALTA ETIQUETA",c:"#b00020"};
  if(faltaPrep) return {k:"prep",t:"FALTA PREPARAR",c:"#9a6700"};
  return {k:"ok",t:"✓ OK",c:"#0a7a3d"};
}
function plFila(p,i,ml){
  const hoy=hoyISO();
  const prods=(p.prods||[]).map(x=>x.cant+"× "+x.nombre).join(" + ")||p.items||"(sin productos)";
  const alertas=[];
  if(!(p.prods||[]).length || (p.prods||[]).some(x=>x.reconocido===false)) alertas.push("PRODUCTO SIN CONFIRMAR");
  if(p.etiquetaCheck && !p.etiquetaCheck.ok) alertas.push("ETIQUETA NO CUADRA");
  if(canalDe(p)==="ml_flex" && plEnML(p,ml)==="✗") alertas.push("YA NO ESTÁ PENDIENTE EN ML");
  if(p.full) alertas.push("FULL");
  const etq=p.etiquetaPdf?"✓":(p.etiquetaNoDisp?"NO DISP.":"✗ FALTA");
  const envio=p.metodo==="cadete"?"Cadete":(p.metodo==="correo"?("Correo"+(p.correo?(" · "+p.correo):"")):(p.metodo||"—"));
  const E=plEstado(p,ml);
  return `<tr class="${alertas.length?'al':''}">
    <td class="c">${i+1}</td>
    <td><b>${plEsc(p.cliente||"—")}</b><br><span class="m">${plEsc(p.ciudad||"")}${p.ref?(" · "+plEsc(String(p.ref).slice(-8))):""}</span></td>
    <td>${plEsc(prods)}</td>
    <td class="c">${plEsc(envio)}</td>
    <td class="c" style="font-weight:700;color:${E.c}">${E.t}</td>
    <td class="c ${p.etiquetaPdf?'':'mal'}">${etq}</td>
    <td class="c" data-ml="${plEsc(p.id)}">${plEnML(p,ml)}</td>
    <td class="al-t">${alertas.map(plEsc).join("<br>")}</td>
    <td class="c">☐</td><td class="c">☐</td><td class="c">☐</td></tr>`;
}
function plHTML(ml){
  const hoy=hoyISO();
  const todos=soloPedidos().filter(p=>["pendiente","preparado","asignado"].includes(p.estado) && (p.cliente||"")!=="_PRUEBA_DIAGNOSTICO");
  const deHoy=todos.filter(p=>!(p.despacharEl && p.despacharEl>hoy));
  const agendados=todos.filter(p=>p.despacharEl && p.despacharEl>hoy).sort((a,b)=>a.despacharEl.localeCompare(b.despacharEl));
  const emps=EMPRESAS.map(e=>e.id).filter(id=>deHoy.some(p=>p.empresa===id));
  const mlOk=PL_MARCAS_ML.every(m=>ml[m]);
  const bloque=emps.map(id=>{
    const L=deHoy.filter(p=>p.empresa===id).sort((a,b)=>(a.metodo||"").localeCompare(b.metodo||"")||(a.ciudad||"").localeCompare(b.ciudad||""));
    const cad=L.filter(p=>p.metodo==="cadete").length, cor=L.filter(p=>p.metodo==="correo").length;
    const cnt=k=>L.filter(p=>plEstado(p,ml).k===k).length;
    const sinE=L.filter(p=>!p.etiquetaPdf).length, alertas=L.filter(p=>!(p.prods||[]).length||(p.prods||[]).some(x=>x.reconocido===false)||(p.etiquetaCheck&&!p.etiquetaCheck.ok)||plEnML(p,ml)==="✗").length;
    return `<h2>${plEsc(nombreEmp(id))} <span class="m">— ${L.length} pedido${L.length===1?"":"s"} · ${cad} cadete · ${cor} correo · ✓ ${cnt("ok")} OK · ${cnt("prep")} falta preparar · ${cnt("etq")+cnt("ambos")} falta etiqueta · ${cnt("rev")} revisar</span></h2>
    <table><thead><tr><th>#</th><th>Cliente / ciudad / N° venta</th><th>Productos</th><th>Envío</th><th>Estado</th><th>Etiq.</th><th>En ML</th><th>Alertas</th><th>Armado</th><th>Etiq. pegada</th><th>Salió</th></tr></thead>
    <tbody>${L.map((p,i)=>plFila(p,i,ml)).join("")}</tbody></table>`;
  }).join("");
  const ag=agendados.length?`<h2>Agendados para otro día <span class="m">— ${agendados.length}</span></h2><table><thead><tr><th>Despachar el</th><th>Empresa</th><th>Cliente</th><th>Productos</th><th>Etiqueta</th></tr></thead><tbody>${agendados.map(p=>`<tr><td class="c"><b>${plEsc(fechaCorta(p.despacharEl))}</b></td><td>${plEsc(nombreEmp(p.empresa))}</td><td>${plEsc(p.cliente||"—")}</td><td>${plEsc((p.prods||[]).map(x=>x.cant+"× "+x.nombre).join(" + ")||p.items||"")}</td><td class="c">${p.etiquetaPdf?"✓":"✗ FALTA"}</td></tr>`).join("")}</tbody></table>`:"";
  const tot=deHoy.length, conE=deHoy.filter(p=>p.etiquetaPdf).length;
  const K=k=>deHoy.filter(p=>plEstado(p,ml).k===k).length;
  const css=`body{font:12px Arial,sans-serif;margin:14px;color:#000}h1{font-size:18px;margin:0 0 2px}h2{font-size:14px;margin:16px 0 4px;border-bottom:2px solid #000;padding-bottom:2px}.m{font-weight:400;color:#555;font-size:11px}table{width:100%;border-collapse:collapse;page-break-inside:auto}tr{page-break-inside:avoid}th,td{border:1px solid #444;padding:3px 5px;vertical-align:top}th{background:#eee;font-size:11px}td.c{text-align:center;white-space:nowrap}td.mal{color:#c00;font-weight:700}tr.al td{background:#fff3f3}.al-t{color:#c00;font-weight:700;font-size:10.5px}.res{border:2px solid #000;padding:6px 10px;margin:8px 0;font-size:13px}.firma{margin-top:22px;display:flex;gap:40px}.firma div{flex:1;border-top:1px solid #000;padding-top:3px;font-size:11px}@media print{.no{display:none}}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Planilla de despachos ${hoy}</title><style>${css}</style></head><body>
    <div class="no" style="margin-bottom:10px"><button onclick="window.print()" style="font-size:15px;padding:8px 16px">🖨 Imprimir</button></div>
    <h1>Planilla de despachos · ${plEsc(fechaCorta(hoy))}</h1>
    <div class="m">Generada ${new Date().toLocaleString("es-AR")} · cruzada con Mercado Libre ${mlOk?"✓ (las 3 cuentas respondieron)":"⚠ (alguna cuenta no respondió: la columna En ML muestra “?”)"}</div>
    <div class="res"><b>Total a despachar hoy: ${tot}</b> · <span style="color:#0a7a3d"><b>✓ OK: ${K("ok")}</b></span> · <span style="color:#9a6700"><b>falta preparar: ${K("prep")}</b></span> · <span style="color:#b00020"><b>falta etiqueta: ${K("etq")+K("ambos")}</b></span> · <span style="color:#b00020"><b>revisar: ${K("rev")}</b></span> · agendados para otro día: ${agendados.length}</div>
    ${bloque||"<p>No hay pedidos para despachar hoy.</p>"}${ag}
    <div class="firma"><div>Armó</div><div>Controló</div><div>Despachó</div></div></body></html>`;
}
function vistaPlanilla(){
  app().innerHTML=`<div class="title">Planilla de despachos</div>
    <div class="subtitle">Una hoja imprimible por día: pedidos por empresa, con productos, tipo de envío, etiqueta, si siguen vigentes en Mercado Libre y las alertas. Con casillas para tildar a mano (armado, etiqueta pegada, salió).</div>
    <button class="btn block" style="margin-top:14px" onclick="generarPlanilla()">🖨 Generar planilla de hoy</button>
    <div class="hint" style="margin-top:10px">Se abre en una pestaña nueva y desde ahí la imprimís. Tarda unos segundos porque consulta Mercado Libre.</div>`;
}
async function generarPlanilla(){
  const w=window.open("","_blank");   // se abre YA (con el toque) para que el navegador no lo bloquee
  if(!w){ notify("El navegador bloqueó la ventana. Permití las ventanas emergentes para esta página y volvé a tocar el botón."); return; }
  w.document.write("<p style='font:16px Arial;margin:20px'>Armando la planilla y cruzando con Mercado Libre…</p>");
  let html;
  try{ html=plHTML(await plTraerML()); }catch(e){ logErr("planilla",e); w.document.body.innerHTML="<p style='font:16px Arial;margin:20px'>No pude armar la planilla: "+plEsc(e&&e.message||e)+"</p>"; return; }
  w.document.open(); w.document.write(html); w.document.close();
}
