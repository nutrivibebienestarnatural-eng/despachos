/* ============================================================
   14b-conteo — Conteo de estanterías con la cámara del celular
   La chica elige el stock (Stock 1 / Stock 2), escanea un producto, escribe cuántos hay
   y se guarda: lo contado pasa a ser el stock de ese depósito (ver registrarConteo en 07-stock).
   Entra por link ?rol=conteo (sesión anónima) o desde el menú del admin: Stock → Conteo.
   ============================================================ */
let CT={dep:"principal", prod:null, cant:"", desconocido:null, busca:"", lista:[], verStock:false, quien:""};
try{ CT.quien=localStorage.getItem("conteo_quien")||""; CT.dep=localStorage.getItem("conteo_dep")||"principal"; }catch(e){ /* sin almacenamiento: se pregunta de nuevo */ }
if(!DEPOSITOS.some(d=>d.id===CT.dep)) CT.dep="principal";

function ctGuardarPref(k,v){ try{ localStorage.setItem(k,v); }catch(e){ /* no pasa nada */ } }
/* Mientras escribe en un campo de esta pantalla no la redibujo (cada cambio en la base llama a render) */
function ctEscribiendo(){ const a=document.activeElement; return !!(a && a.id && a.id.indexOf("ct")===0); }

function vistaConteo(forzar){
  if(!forzar && ctEscribiendo()) return;
  const dep=CT.dep, st=stockState(dep);
  const segDep=DEPOSITOS.map(d=>`<button class="${d.id===dep?'on':''}" onclick="ctDeposito('${d.id}')">${esc(nombreDeposito(d.id))}</button>`).join("");
  let cuerpo="";
  if(!CT.quien){
    cuerpo=`<div class="card">
      <div class="label">¿Quién cuenta?</div>
      <input id="ctQuien" placeholder="Tu nombre" style="width:100%;font-size:18px" onkeydown="if(event.key==='Enter')ctSetQuien()">
      <button class="btn big block" style="margin-top:12px" onclick="ctSetQuien()">Empezar</button></div>`;
  } else if(CT.prod){
    const sist=nivel(CT.prod, st);
    cuerpo=`<div class="card">
      <div class="label">Producto</div>
      <div style="font-size:20px;font-weight:700;line-height:1.25">${esc(CT.prod)}</div>
      <div class="muted" style="margin-top:6px">En el sistema (${esc(nombreDeposito(dep))}): <b>${sist}</b></div>
      <div class="label" style="margin-top:16px">¿Cuántos hay en la estantería?</div>
      <div class="row" style="gap:10px;align-items:center">
        <button class="btn ghost big" style="width:64px" onclick="ctSumar(-1)">−</button>
        <input id="ctCant" type="number" inputmode="numeric" min="0" value="${esc(CT.cant)}" placeholder="0"
          style="flex:1;font-size:34px;font-weight:800;text-align:center;padding:10px" oninput="CT.cant=this.value"
          onkeydown="if(event.key==='Enter')ctGuardar()">
        <button class="btn ghost big" style="width:64px" onclick="ctSumar(1)">+</button>
      </div>
      <button class="btn green big block" style="margin-top:14px" onclick="ctGuardar()">✅ Guardar conteo</button>
      <button class="btn ghost block" style="margin-top:8px" onclick="ctCancelar()">Cancelar</button></div>`;
  } else if(CT.desconocido){
    cuerpo=`<div class="card">
      <div style="font-size:17px;font-weight:700">No conozco el código <span style="font-family:monospace">${esc(CT.desconocido)}</span></div>
      <div class="muted" style="margin:4px 0 10px">Buscá qué producto es. La próxima vez lo reconoce solo.</div>
      ${ctBuscadorHTML()}
      <button class="btn ghost block" style="margin-top:10px" onclick="ctCancelar()">Cancelar</button></div>`;
  } else {
    cuerpo=`<button class="btn big block" style="padding:22px;font-size:20px" onclick="ctEscanear()">📷 Escanear producto</button>
      <div class="card" style="margin-top:14px">
        <div class="label">O buscalo por nombre (o escribí el código)</div>
        ${ctBuscadorHTML()}
      </div>`;
  }
  // Lo contado hoy en este depósito
  const h0=new Date(); h0.setHours(0,0,0,0);
  const hoy=(st.movs||[]).filter(m=>m.tipo==="conteo" && (m.ts||0)>=h0.getTime()).sort((a,b)=>(b.ts||0)-(a.ts||0));
  const contados=hoy.map(m=>`<div class="row" style="justify-content:space-between;padding:8px 0;border-top:.5px solid var(--border);gap:8px">
      <span style="font-size:14px;min-width:0">${esc(m.prod)}<span class="muted" style="font-size:12px"> · ${new Date(m.ts).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}${m.quien?" · "+esc(m.quien):""}</span></span>
      <span style="flex:none;text-align:right"><b style="font-size:16px">${m.contado}</b>
        <span style="font-size:12px;color:${m.cant<0?'var(--red)':m.cant>0?'var(--green)':'var(--text-2,#888)'}"> (${m.cant>0?'+':''}${m.cant})</span></span>
    </div>`).join("");
  // Stock completo del depósito (lo que tiene unidades o tuvo movimiento)
  let tablaStock="";
  if(CT.verStock){
    const prods=[...new Set((st.movs||[]).map(m=>m.prod))].map(p=>({p, n:nivel(p,st)})).sort((a,b)=>a.p.localeCompare(b.p));
    tablaStock=prods.map(x=>`<div class="row" style="justify-content:space-between;padding:7px 0;border-top:.5px solid var(--border)">
        <span style="font-size:14px">${esc(x.p)}</span><b>${x.n}</b></div>`).join("") || `<div class="muted">Todavía no hay nada en este stock.</div>`;
  }
  const esAdmin=ROL==="admin";
  app().innerHTML=`
    <div class="title">Conteo de stock</div>
    <div class="subtitle">${CT.quien?`Cuenta: <b>${esc(CT.quien)}</b> · <a href="javascript:ctCambiarQuien()">cambiar</a>`:"Escaneá cada producto y escribí cuántos hay"}</div>
    <div class="row" style="justify-content:space-between;gap:8px;margin:12px 0 14px;flex-wrap:wrap">
      <div class="seg">${segDep}</div>
      ${esAdmin?`<div class="row" style="gap:6px"><button class="btn sm ghost" onclick="renombrarDeposito('${dep}')">✏️ Renombrar</button>
        <button class="btn sm ghost" onclick="copiarAcceso('conteo')">🔗 Link para contar</button></div>`:""}
    </div>
    ${cuerpo}
    <div class="label" style="margin-top:20px">Contado hoy en ${esc(nombreDeposito(dep))} · ${hoy.length}</div>
    <div class="card">${contados||'<div class="muted">Todavía no contaste nada hoy.</div>'}</div>
    <button class="btn ghost block" style="margin-top:14px" onclick="CT.verStock=!CT.verStock;vistaConteo(true)">${CT.verStock?"Ocultar":"Ver"} stock de ${esc(nombreDeposito(dep))}</button>
    ${CT.verStock?`<div class="card" style="margin-top:10px">${tablaStock}</div>`:""}`;
  if(CT.prod){ const i=document.getElementById("ctCant"); if(i){ i.focus(); i.select(); } }
}

function ctBuscadorHTML(){
  const items=CT.lista.map((p,i)=>`<button class="btn ghost block" style="text-align:left;margin-top:6px;white-space:normal" onclick="ctElegir(${i})">${esc(p.nombre)}</button>`).join("");
  return `<input id="ctBusca" value="${esc(CT.busca)}" placeholder="Ej: magnesio, o el número del código" style="width:100%;font-size:16px"
      oninput="ctBuscar(this.value)" onkeydown="if(event.key==='Enter')ctBuscarEnter(this.value)">
    <div id="ctLista">${items}</div>`;
}
function ctBuscar(q){
  CT.busca=q;
  const t=String(q||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").trim();
  CT.lista = t.length<2 ? [] : PRODUCTOS.filter(p=>{
      const n=String(p.nombre).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
      return t.split(/\s+/).every(w=>n.includes(w));
    }).slice(0,25);
  const el=document.getElementById("ctLista");          // solo actualizo la lista, sin perder lo que está escribiendo
  if(el) el.innerHTML=CT.lista.map((p,i)=>`<button class="btn ghost block" style="text-align:left;margin-top:6px;white-space:normal" onclick="ctElegir(${i})">${esc(p.nombre)}</button>`).join("")
    || (t.length>=2?'<div class="muted" style="margin-top:8px">No encontré productos con ese nombre.</div>':"");
}
/* Enter en el buscador: si es un número largo lo tomo como código (sirve también con lector USB) */
function ctBuscarEnter(q){
  const dig=String(q||"").replace(/\D/g,"");
  if(dig.length>=8 && !CT.desconocido){ ctCodigo(dig); return; }
  if(CT.lista.length===1) ctElegir(0);
}
async function ctElegir(i){
  const p=CT.lista[i]; if(!p) return;
  if(CT.desconocido){
    try{ await aprenderBarcode(CT.desconocido, p.nombre); toast("Listo, ya conozco ese código"); }
    catch(e){ logErr("aprender código (conteo)", e); }
  }
  CT.prod=p.nombre; CT.cant=""; CT.desconocido=null; CT.busca=""; CT.lista=[];
  ctBlur(); vistaConteo(true);
}
function ctCodigo(raw){
  const code=String(raw||"").replace(/\D/g,""); if(!code) return;
  const p=prodPorBarcode(code);
  CT.busca=""; CT.lista=[];
  if(p){ CT.prod=p.nombre; CT.cant=""; CT.desconocido=null; }
  else { CT.prod=null; CT.desconocido=code; }
  ctBlur(); vistaConteo(true);
}
function ctEscanear(){ abrirEscaner(ctCodigo,{hint:"Apuntá al código de barras del producto"}); }
function ctSumar(d){ const n=Math.max(0,(parseInt(CT.cant,10)||0)+d); CT.cant=String(n); const i=document.getElementById("ctCant"); if(i) i.value=CT.cant; }
async function ctGuardar(){
  const n=parseInt(CT.cant,10);
  if(isNaN(n) || n<0){ toast("Escribí cuántos hay (0 si no hay ninguno)"); return; }
  const prod=CT.prod;
  try{
    const r=await registrarConteo(prod, n, CT.dep, CT.quien);
    try{ navigator.vibrate && navigator.vibrate(80); }catch(e){ /* sin vibración */ }
    toast("✓ "+prod.split(" ").slice(0,3).join(" ")+": "+n+(r.delta?` (antes ${r.antes})`:" (igual que el sistema)"));
    CT.prod=null; CT.cant="";
    ctBlur(); vistaConteo(true);
  }catch(e){ logErr("guardar conteo", e, true); toast("⚠️ No se pudo guardar. Revisá la conexión y probá de nuevo."); }
}
function ctCancelar(){ CT.prod=null; CT.cant=""; CT.desconocido=null; CT.busca=""; CT.lista=[]; ctBlur(); vistaConteo(true); }
function ctDeposito(id){ CT.dep=id; ctGuardarPref("conteo_dep",id); ctBlur(); vistaConteo(true); }
function ctSetQuien(){ const v=(($("#ctQuien")||{}).value||"").trim(); if(!v){ toast("Escribí tu nombre"); return; }
  CT.quien=v; ctGuardarPref("conteo_quien",v); ctBlur(); vistaConteo(true); }
function ctCambiarQuien(){ CT.quien=""; ctGuardarPref("conteo_quien",""); vistaConteo(true); }
function ctBlur(){ const a=document.activeElement; if(a && a.blur) a.blur(); }
