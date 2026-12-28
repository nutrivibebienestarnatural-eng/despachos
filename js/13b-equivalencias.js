/* ============================================================
   13b-equivalencias — La lista de qué producto es cada SKU / nombre de venta
   Es lo que la importación usa para saber qué descontar del stock.
   Se llena sola: cada vez que confirmás un producto al importar ("✓ Es: …" o "Vincular"),
   queda guardado acá. Desde esta pantalla se corrige o se borra lo que quedó mal.
   Datos: documento tipo "packs" (SKU/nombre → productos) y "barcodes" (código de frasco → producto).
   ============================================================ */

/* ¿cuántos vínculos apuntan a un producto que ya no está en el catálogo? (hay que corregirlos) */
function equivalenciasRotas(){
  const m=packsMap();
  return Object.keys(m).filter(k=>(m[k].comps||[]).some(c=>!PRODUCTOS.some(p=>p.nombre===c.prod)));
}

function vistaEquivalencias(){
  const m=packsMap();
  const filas=Object.keys(m).map(k=>{
    const d=m[k]; const comps=d.comps||[];
    const rota=comps.some(c=>!PRODUCTOS.some(p=>p.nombre===c.prod));
    const simple=comps.length===1 && (comps[0].cant||1)===1;
    return {k, sku:d.sku||"", nombre:d.nombre||"", comps, rota, simple};
  }).sort((a,b)=>(b.rota-a.rota) || (a.nombre||a.sku).localeCompare(b.nombre||b.sku));
  const bm=barcodeMap();
  const codigos=Object.keys(bm).sort((a,b)=>String(bm[a]).localeCompare(String(bm[b])));
  const nRotas=filas.filter(f=>f.rota).length;
  const th="text-align:left;font-size:10px;text-transform:uppercase;color:var(--text-3);padding:10px 8px";
  const td="padding:9px 8px;border-top:1px solid var(--border);font-size:13px;vertical-align:top";
  app().innerHTML=`
    <div class="title">Equivalencias de productos</div>
    <div class="subtitle">Acá está la lista de <b>qué producto es cada SKU o nombre de venta</b> de Tienda Nube y Mercado Libre. La importación usa esto para descontar el stock correcto. Se llena sola cuando confirmás un producto al importar.</div>
    ${nRotas?`<div class="hint" style="margin-bottom:10px;padding:8px 10px;background:#ffe8e8;color:#c62828;border-radius:8px;font-weight:600">⚠ ${nRotas} vínculo${nRotas===1?'':'s'} apunta${nRotas===1?'':'n'} a un producto que ya no está en el catálogo. Corregilo${nRotas===1?'':'s'} (aparecen primero).</div>`:''}
    <div class="card" style="padding:12px;margin-bottom:14px">
      <input id="eqBuscar" placeholder="Buscar por SKU, nombre de la venta o producto…" oninput="filtrarEquivalencias(this.value)" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:9px;font:inherit;background:var(--bg);box-sizing:border-box">
    </div>
    <div class="card" style="padding:0;overflow:hidden;margin-bottom:14px">
      <div style="padding:12px 14px;font-weight:700">Productos y packs (${filas.length})</div>
      ${!filas.length?`<div class="muted" style="text-align:center;padding:24px">Todavía no hay vínculos. Se van guardando cuando confirmás productos al importar pedidos.</div>`:`
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;min-width:560px">
        <thead><tr><th style="${th}">Como viene en la venta</th><th style="${th}">Descuenta del stock</th><th style="${th}"></th></tr></thead>
        <tbody>${filas.map(f=>`<tr class="eqfila" data-q="${esc((f.sku+" "+f.nombre+" "+f.comps.map(c=>c.prod).join(" ")).toLowerCase())}" style="${f.rota?'background:#fff5f5':''}">
          <td style="${td}"><b>${esc(f.nombre||"(sin nombre)")}</b>${f.sku?`<div class="muted" style="font-size:11px">SKU ${esc(f.sku)}</div>`:''}</td>
          <td style="${td}">${f.comps.map(c=>{ const ok=PRODUCTOS.some(p=>p.nombre===c.prod);
              return `<div>${(f.simple?'':(c.cant||1)+'× ')}${esc(c.prod)}${ok?'':' <span style="color:#c62828;font-weight:700">⚠ no está en el catálogo</span>'}</div>`; }).join("")}
            ${f.simple?'':`<div class="muted" style="font-size:11px">pack de ${f.comps.reduce((s,c)=>s+(c.cant||1),0)} frascos</div>`}</td>
          <td style="${td};white-space:nowrap;text-align:right">
            <button class="btn sm ghost" onclick="enseniarKitPrep('${encodeURIComponent(f.nombre)}','${encodeURIComponent(f.sku)}')">Editar</button>
            <button class="btn sm ghost" style="color:#c62828" onclick="quitarEquivalencia('${encodeURIComponent(f.k)}')">Quitar</button>
          </td></tr>`).join("")}</tbody>
      </table></div>`}
    </div>
    <div class="card" style="padding:0;overflow:hidden;margin-bottom:14px">
      <div style="padding:12px 14px;font-weight:700">Códigos de barras de frascos (${codigos.length})</div>
      ${!codigos.length?`<div class="muted" style="text-align:center;padding:24px">Todavía no hay códigos aprendidos.</div>`:`
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;min-width:420px">
        <thead><tr><th style="${th}">Código</th><th style="${th}">Producto</th><th style="${th}"></th></tr></thead>
        <tbody>${codigos.map(c=>{ const ok=PRODUCTOS.some(p=>p.nombre===bm[c]);
          return `<tr class="eqfila" data-q="${esc((c+" "+bm[c]).toLowerCase())}">
          <td style="${td}">${esc(c)}</td>
          <td style="${td}">${esc(bm[c])}${ok?'':' <span style="color:#c62828;font-weight:700">⚠ no está en el catálogo</span>'}</td>
          <td style="${td};text-align:right"><button class="btn sm ghost" style="color:#c62828" onclick="quitarCodigoFrasco('${encodeURIComponent(c)}')">Quitar</button></td></tr>`; }).join("")}</tbody>
      </table></div>`}
    </div>`;
}

function filtrarEquivalencias(q){
  q=String(q||"").toLowerCase().trim();
  document.querySelectorAll("#app .eqfila").forEach(tr=>{ tr.style.display=(!q||tr.dataset.q.includes(q))?"":"none"; });
}

async function quitarEquivalencia(encKey){
  const k=decodeURIComponent(encKey||"");
  const d=packsMap()[k]; if(!d) return;
  if(!await askConfirm('¿Quitar el vínculo de "'+(d.nombre||d.sku)+'"?\n\nLa próxima vez que venga en un pedido, la importación te va a preguntar de nuevo qué producto es.',{yes:"Quitar",danger:true})) return;
  try{ await olvidarPack(k); toast("Vínculo quitado"); }catch(e){ logErr("auto",e); toast("No pude quitarlo, probá de nuevo"); }
  vistaEquivalencias();
}

async function quitarCodigoFrasco(encCode){
  const c=decodeURIComponent(encCode||"");
  const r=barcodeRecord(); if(!r || !(r.map||{})[c]) return;
  if(!await askConfirm('¿Quitar el código '+c+'?',{yes:"Quitar",danger:true})) return;
  const map=Object.assign({},r.map); delete map[c];
  try{ await DB.update(r.id,{map}); toast("Código quitado"); }catch(e){ logErr("auto",e); toast("No pude quitarlo, probá de nuevo"); }
  vistaEquivalencias();
}
