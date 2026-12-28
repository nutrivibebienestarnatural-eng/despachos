/* =========================================================================
   14e-duplicados — Encuentra pedidos cargados DOS veces (mismo N° de envío / venta de ML o mismo N° de orden)
   y deja anular los repetidos de una vez. Conserva el más avanzado (preparado, con foto, con etiqueta…).
   ========================================================================= */
function dupDigitos(s){ return String(s||"").replace(/\D/g,"").replace(/^0+/,""); }
function dupGrupos(){
  const peds=soloPedidos().filter(p=>p.estado!=="anulado" && (p.cliente||"")!=="_PRUEBA_DIAGNOSTICO");
  const mapa=new Map();   // clave → [pedidos]
  const meter=(k,p)=>{ if(!k) return; if(!mapa.has(k)) mapa.set(k,new Set()); mapa.get(k).add(p); };
  peds.forEach(p=>{
    const e=dupDigitos(p.envio), r=dupDigitos(p.ref);
    if(e.length>=8) meter("envio:"+e,p);
    if(r.length>=6) meter("ref:"+r,p);
    (p.mlOrderIds||[]).forEach(id=>{ const d=dupDigitos(id); if(d.length>=8) meter("ref:"+d,p); });
  });
  // unir grupos que comparten pedidos
  const grupos=[]; const visto=new Set();
  for(const set of mapa.values()){
    if(set.size<2) continue;
    const arr=[...set]; if(arr.every(p=>visto.has(p.id))) continue;
    const g=new Set(arr);
    grupos.forEach((otro,i)=>{ if(otro && [...otro].some(p=>g.has(p))){ otro.forEach(p=>g.add(p)); grupos[i]=null; } });
    grupos.push(g); g.forEach(p=>visto.add(p.id));
  }
  return grupos.filter(Boolean).map(g=>{
    const arr=[...g];
    const peso=p=>(["pendiente"].includes(p.estado)?0:10)+(p.fotos?1:0)+(p.foto?1:0)+(p.etiquetaPdf?2:0)+(p.cadete?1:0);
    arr.sort((a,b)=>peso(b)-peso(a) || (a.creado||0)-(b.creado||0));
    return {conservar:arr[0], repetidos:arr.slice(1)};
  });
}
function vistaDuplicados(){
  const G=dupGrupos(); const a=app();
  const total=G.reduce((n,g)=>n+g.repetidos.length,0);
  const fila=(p,tag,col)=>`<div class="row" style="gap:8px;padding:6px 0;border-top:.5px solid var(--border);font-size:13.5px">
      <span class="chip" style="background:${col};color:#fff;flex:0 0 auto">${tag}</span>
      <span style="flex:1;min-width:0">${esc(p.cliente||"—")} · ${esc(p.ref||"—")} <span class="muted">· ${esc(nombreEmp(p.empresa))} · ${esc(p.estado||"")}${p.etiquetaPdf?" · con etiqueta":""}${p.creado?(" · cargado "+new Date(p.creado).toLocaleString("es-AR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})):""}</span></span></div>`;
  a.innerHTML=`<div class="title">Pedidos repetidos</div>
    <div class="subtitle">Pedidos cargados dos veces (mismo N° de envío o de venta). Se conserva el más avanzado y los demás se anulan: no se borran, quedan como "Anulado".</div>
    ${G.length?`<button class="btn block red" style="margin:12px 0" onclick="anularDuplicados()">🗑 Anular los ${total} repetido${total===1?"":"s"}</button>`:`<div class="card" style="margin-top:14px">No encontré pedidos repetidos 👍</div>`}
    ${G.map(g=>`<div class="card" style="margin-top:10px;padding:10px 14px">${fila(g.conservar,"SE QUEDA","var(--green)")}${g.repetidos.map(p=>fila(p,"REPETIDO","var(--red)")).join("")}</div>`).join("")}`;
}
async function anularDuplicados(){
  const G=dupGrupos(); const rep=G.flatMap(g=>g.repetidos);
  if(!rep.length){ toast("No hay repetidos"); return; }
  if(!await askConfirm("Voy a anular "+rep.length+" pedido"+(rep.length===1?"":"s")+" repetido"+(rep.length===1?"":"s")+" y conservar el más avanzado de cada grupo.\n\nNo se borran: quedan como \"Anulado\".",{yes:"Anular repetidos",danger:true})) return;
  let n=0;
  try{ for(const p of rep){ await DB.update(p.id,{estado:"anulado",anuladoMotivo:"Pedido repetido (se conservó el otro)",eventos:(p.eventos||[]).concat([{estado:"anulado",ts:Date.now(),nota:"Repetido"}])}); n++; } }
  catch(e){ notify("⚠ Anulé "+n+" de "+rep.length+" y falló: "+(e&&e.message||e)); }
  toast(n+" repetidos anulados ✓");
  vistaDuplicados();
}
