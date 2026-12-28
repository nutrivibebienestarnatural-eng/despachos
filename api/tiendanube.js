// api/tiendanube.js — Puente seguro entre la app y Tienda Nube.
// El TOKEN nunca viaja al navegador: vive en las Variables de Entorno de Vercel.
//
// Variables que hay que cargar en Vercel (Settings → Environment Variables):
//   TN_TOKEN     -> el access token de Tienda Nube
//   TN_STORE_ID  -> el id numérico de la tienda (user_id)
//   TN_UA        -> (opcional) User-Agent, ej: "Fullminet (agumartini@gmail.com)"
//
// Endpoints:
//   GET  /api/tiendanube?action=pedidos            -> trae los pedidos pagados y sin despachar, ya mapeados
//   POST /api/tiendanube  {action:"tracking", tnId, code, url}  -> marca el pedido como enviado en Tienda Nube

const API_BASE = "https://api.tiendanube.com/v1";

function tnHeaders() {
  const token = process.env.TN_TOKEN;
  const ua = process.env.TN_UA || "Fullminet (agumartini@gmail.com)";
  return {
    "Authentication": "bearer " + token,       // OJO: es "Authentication", no "Authorization"
    "User-Agent": ua,
    "Content-Type": "application/json; charset=utf-8",
  };
}

// Convierte un pedido de Tienda Nube al formato que usa la app de despacho
function mapearPedido(o) {
  const s = o.shipping_address || {};
  const dir = [s.address, s.number, s.floor].filter(Boolean).join(" ").trim();
  // nombre limpio: sin comas/punto y coma/"·" (la app separa los items por esos caracteres)
  const limpio = n => String(n || "").replace(/[·,;]+/g, " ").replace(/\s+/g, " ").trim();
  const prods = (o.products || []).map(p => ({
    nombre: limpio(p.name),
    cant: parseInt(p.quantity, 10) || 1,
    sku: String(p.sku || p.barcode || "").trim(),
    barcode: String(p.barcode || "").trim(),
  }));
  const items = prods.map(p => p.cant + "x " + p.nombre).join(" · ");
  const retiro = (o.shipping_pickup_type === "pickup");   // retira en punto → va a correo/retiro
  return {
    tnId: o.id,                                  // id interno de Tienda Nube (para devolver el tracking)
    ref: "#" + (o.number != null ? o.number : o.id),
    cliente: s.name || o.contact_name || "",
    tel: s.phone || o.contact_phone || "",
    dir: dir,
    ciudad: s.locality || s.city || "",
    provincia: s.province || "",
    cp: (s.zipcode || "").toString().replace(/\D/g, "").slice(0, 4),
    items: items,
    prodsTN: prods,
    nota: o.note || "",
    retiro: retiro,
    pago: o.payment_status || "",
    envio: o.shipping_status || "",
  };
}

async function traerPedidos(desde) {
  const store = process.env.TN_STORE_ID;
  const base = `${API_BASE}/${store}/orders`;
  const filtroFecha = desde ? `&created_at_min=${encodeURIComponent(desde + "T00:00:00-03:00")}` : "";
  // pagados + abiertos + todavía sin despachar (unpacked). Paginado por las dudas.
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const url = `${base}?status=open&payment_status=paid&shipping_status=unpacked&per_page=50&page=${page}${filtroFecha}`;
    const r = await fetch(url, { headers: tnHeaders() });
    if (r.status === 404) break;                 // no hay más páginas
    if (!r.ok) {
      const txt = await r.text();
      throw new Error("Tienda Nube respondió " + r.status + ": " + txt.slice(0, 200));
    }
    const arr = await r.json();
    if (!Array.isArray(arr) || arr.length === 0) break;
    arr.forEach(o => out.push(mapearPedido(o)));
    if (arr.length < 50) break;                  // última página
  }
  return out;
}

// Pedidos de Tienda Nube que YA tienen código de seguimiento (aunque figuren "Por enviar": el correo asigna el código al generar la etiqueta).
// "desde" filtra por última modificación (el envío se carga al despachar, así que sirve para "lo de hoy").
async function traerEnviados(desde, desdeOrden) {
  const store = process.env.TN_STORE_ID;
  const base = `${API_BASE}/${store}/orders`;
  const filtro = desde ? `&updated_at_min=${encodeURIComponent(desde + "T00:00:00-03:00")}` : "";
  const minOrden = parseInt(desdeOrden, 10) || 0;          // solo órdenes con número >= este
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const url = `${base}?status=open&payment_status=paid&per_page=50&page=${page}&aggregates=fulfillment_orders${filtro}`;
    const r = await fetch(url, { headers: tnHeaders() });
    if (r.status === 404) break;
    if (!r.ok) {
      const txt = await r.text();
      throw new Error("Tienda Nube respondió " + r.status + ": " + txt.slice(0, 200));
    }
    const arr = await r.json();
    if (!Array.isArray(arr) || arr.length === 0) break;
    arr.forEach(o => {
      if (minOrden && !(parseInt(o.number, 10) >= minOrden)) return;
      const fos = o.fulfillments || o.fulfillment_orders || [];
      const fo = fos.find(x => x && x.tracking_info && x.tracking_info.code);
      const code = String((fo && fo.tracking_info.code) || o.shipping_tracking_number || "").trim();
      if (!code) return;                                   // sin código no sirve para avisar
      const p = mapearPedido(o);
      out.push({
        tnId: p.tnId, ref: p.ref, cliente: p.cliente, tel: p.tel, tracking: code,
        envio: String(o.shipping_status || ""), trackingUrl: String((fo && fo.tracking_info.url) || o.shipping_tracking_url || ""),
        correo: String(o.shipping_option || o.shipping_carrier_name || ""),
      });
    });
    if (arr.length < 50) break;
  }
  return out;
}

// Seguimiento para el aviso por WhatsApp: pedidos pagados de los últimos días con su código, estado de envío y datos del cliente.
async function traerSeguimiento(dias) {
  const store = process.env.TN_STORE_ID;
  const base = `${API_BASE}/${store}/orders`;
  const d = new Date(Date.now() - (parseInt(dias, 10) || 30) * 86400000);
  const desde = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const out = [];
  for (let page = 1; page <= 6; page++) {
    const url = `${base}?per_page=50&page=${page}&aggregates=fulfillment_orders&created_at_min=${encodeURIComponent(desde + "T00:00:00-03:00")}`;
    const r = await fetch(url, { headers: tnHeaders() });
    if (r.status === 404) break;
    if (!r.ok) throw new Error("Tienda Nube respondió " + r.status + ": " + (await r.text()).slice(0, 200));
    const arr = await r.json();
    if (!Array.isArray(arr) || arr.length === 0) break;
    arr.forEach(o => {
      const fos = o.fulfillments || o.fulfillment_orders || [];
      const fo = fos.find(x => x && x.tracking_info && x.tracking_info.code);
      const code = String((fo && fo.tracking_info.code) || o.shipping_tracking_number || "").trim();
      const p = mapearPedido(o);
      out.push({
        tnId: p.tnId, ref: p.ref, cliente: p.cliente, tel: p.tel, ciudad: p.ciudad, cp: p.cp, tracking: code,
        trackingUrl: String((fo && fo.tracking_info.url) || o.shipping_tracking_url || ""),
        correo: String(o.shipping_option || o.shipping_carrier_name || ""),
        envio: String(o.shipping_status || ""), estado: String(o.status || ""), pago: String(o.payment_status || ""),
        foEstado: String((fo && fo.status) || ""),
        creado: o.created_at || "", enviadoEl: o.shipped_at || (fo && fo.shipped_at) || "",
        etiquetaEl: (fo && ((fo.tracking_info && (fo.tracking_info.created_at || fo.tracking_info.updated_at)) || fo.updated_at || fo.created_at)) || "",
        _foKeys: (fo ? Object.keys(fo).join(",") + " | ti:" + Object.keys(fo.tracking_info || {}).join(",") : ""),
      });
    });
    if (arr.length < 50) break;
  }
  return out;
}

// Devuelve el estado/tracking a Tienda Nube marcando el/los fulfillment orders como enviados.
async function devolverTracking({ tnId, code, url }) {
  const store = process.env.TN_STORE_ID;
  // 1) traigo el pedido con sus fulfillment orders
  const r1 = await fetch(`${API_BASE}/${store}/orders/${tnId}?aggregates=fulfillment_orders`, { headers: tnHeaders() });
  if (!r1.ok) throw new Error("No pude leer el pedido " + tnId + " (" + r1.status + ")");
  const order = await r1.json();
  const fos = order.fulfillments || order.fulfillment_orders || [];
  if (!fos.length) throw new Error("El pedido no tiene fulfillment orders (revisá el envío en Tienda Nube).");

  const resultados = [];
  for (const fo of fos) {
    const foId = fo.id;
    // 2) marco cada fulfillment order como enviado, con el tracking
    const body = JSON.stringify({
      status: "shipped",
      tracking_info: { code: code || null, url: url || null },
      notify_customer: true,
    });
    const r2 = await fetch(`${API_BASE}/${store}/fulfillment-orders/${foId}/fulfill`, {
      method: "POST", headers: tnHeaders(), body,
    });
    const txt = await r2.text();
    resultados.push({ foId, status: r2.status, resp: txt.slice(0, 300) });
  }
  return resultados;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (!process.env.TN_TOKEN || !process.env.TN_STORE_ID) {
      return res.status(500).json({ ok: false, error: "Falta configurar TN_TOKEN y TN_STORE_ID en Vercel." });
    }
    const action = (req.query && req.query.action) || (req.body && req.body.action);

    // GET => devolver pedidos (la app lo llama con /api/tiendanube?empresa=...&desde=YYYY-MM-DD)
    if (req.method === "GET" && action === "seguimiento") {
      const lista = await traerSeguimiento(req.query && req.query.dias);
      return res.status(200).json({ ok: true, cantidad: lista.length, pedidos: lista });
    }
    if (req.method === "GET" && action === "enviados") {
      const enviados = await traerEnviados(req.query && req.query.desde, req.query && req.query.desdeOrden);
      return res.status(200).json({ ok: true, cantidad: enviados.length, pedidos: enviados });
    }
    if (req.method === "GET") {
      const pedidos = await traerPedidos(req.query && req.query.desde);
      return res.status(200).json({ ok: true, cantidad: pedidos.length, pedidos });
    }

    if (req.method === "POST" && action === "tracking") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      if (!body.tnId) return res.status(400).json({ ok: false, error: "Falta tnId" });
      const resultados = await devolverTracking(body);
      return res.status(200).json({ ok: true, resultados });
    }

    return res.status(400).json({ ok: false, error: "Acción no reconocida. Usá ?action=pedidos o POST action=tracking." });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e && e.message || e) });
  }
};
