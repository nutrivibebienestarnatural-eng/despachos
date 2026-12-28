// api/avisar-nuevos.js — Mira las cuentas de Mercado Libre (Nutrivibe, Suplemundo, Nutrashop) y, si hay pedidos
// nuevos que todavía no avisó, manda UN mensaje por Telegram con la lista. No importa nada ni toca la base:
// solo avisa que hay pedidos para importar.
//
// Hay que llamarlo cada pocos minutos desde un servicio que dispare URLs (ej. cron-job.org, gratis):
//   https://<tu-deploy>.vercel.app/api/avisar-nuevos?key=<AVISOS_KEY>
//
// Variables en Vercel (Settings → Environment Variables):
//   AVISOS_KEY  -> una clave que inventes (larga, sin espacios): evita que cualquiera dispare el aviso
//   (y las que ya tenés: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, ML_CLIENT_ID/SECRET y el KV)
//
// La primera vez NO avisa los pedidos que ya existen: los anota y manda un "avisos activados". De ahí en
// adelante avisa solo lo nuevo. Cada marca tiene que estar conectada con Mercado Libre (/api/ml-connect?empresa=...).

const { kvGet, kvSet } = require("./_lib/kv");

const MARCAS = [
  { id: "nutrivibe", nombre: "Nutrivibe" },
  { id: "suplemundo", nombre: "Suplemundo" },
  { id: "nutrashop", nombre: "Nutrashop" },
];
const MAX_VISTOS = 1500;

function hace(dias) {   // YYYY-MM-DD de hace N días (hora Argentina)
  const d = new Date(Date.now() - dias * 86400000 - 3 * 3600000);
  return d.toISOString().slice(0, 10);
}
const corto = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // Si hay AVISOS_KEY cargada en Vercel, se exige (?key=...). Sin ella el aviso funciona igual: solo manda
  // por Telegram los pedidos nuevos (sin repetir), así que que alguien más lo llame no hace daño.
  const clave = process.env.AVISOS_KEY;
  if (clave && ((req.query && req.query.key) || "") !== clave) return res.status(401).json({ ok: false, error: "Clave incorrecta." });

  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const origen = "https://" + host;
  const enviar = async texto => {
    const r = await fetch(origen + "/api/telegram", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) });
    if (!r.ok) throw new Error("Telegram respondió " + r.status);
  };

  try {
    const desde = hace(3);
    const resultados = await Promise.all(MARCAS.map(async m => {
      try {
        const r = await fetch(`${origen}/api/mercadolibre?action=nuevos&empresa=${m.id}&desde=${desde}`);
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.ok) return { m, error: d.error || ("Error " + r.status) };
        return { m, pedidos: d.pedidos || [] };
      } catch (e) { return { m, error: String((e && e.message) || e) }; }
    }));

    let estado = await kvGet("avisos_ml");
    const primera = !estado;
    estado = estado || { vistos: [], errorTs: 0 };
    const vistos = new Set(estado.vistos || []);

    const nuevos = [];   // {m, p}
    resultados.forEach(r => (r.pedidos || []).forEach(p => { if (p.ref && !vistos.has(r.m.id + ":" + p.ref)) nuevos.push({ m: r.m, p }); }));
    const errores = resultados.filter(r => r.error);

    let avisados = 0;
    if (primera) {
      await enviar("👂 Avisos de pedidos nuevos ACTIVADOS\n\nVoy a mirar Nutrivibe, Suplemundo y Nutrashop. Ya hay " + nuevos.length + " pedido" + (nuevos.length === 1 ? "" : "s") + " en Mercado Libre, esos no te los repito." +
        (errores.length ? "\n\n⚠ No pude mirar: " + errores.map(e => e.m.nombre + " (" + corto(e.error, 90) + ")").join("; ") : ""));
    } else if (nuevos.length) {
      const porMarca = {};
      nuevos.forEach(n => (porMarca[n.m.nombre] = porMarca[n.m.nombre] || []).push(n.p));
      const cuerpo = Object.keys(porMarca).map(nom => nom + " (" + porMarca[nom].length + ")\n" +
        porMarca[nom].slice(0, 15).map(p => "• " + (p.cliente || "—") + (p.ciudad ? " · " + p.ciudad : "") + " — " + corto(p.items, 90)).join("\n") +
        (porMarca[nom].length > 15 ? "\n… y " + (porMarca[nom].length - 15) + " más" : "")).join("\n\n");
      await enviar("🛒 " + nuevos.length + " pedido" + (nuevos.length === 1 ? "" : "s") + " nuevo" + (nuevos.length === 1 ? "" : "s") + " en Mercado Libre\n\n" + cuerpo + "\n\nEntrá a Importar → Mercado Libre para traerlos.");
      avisados = nuevos.length;
    }
    // error de una cuenta: lo aviso como mucho cada 6 horas (no en cada vuelta)
    if (!primera && errores.length && Date.now() - (estado.errorTs || 0) > 6 * 3600000) {
      await enviar("⚠ No pude mirar los pedidos de: " + errores.map(e => e.m.nombre + " (" + corto(e.error, 120) + ")").join("; ") + "\n\nSi dice que no está conectada: abrí /api/ml-connect?empresa=<marca>.");
      estado.errorTs = Date.now();
    }
    // recién ahora anoto como vistos (si el envío falló, se reintenta en la próxima vuelta)
    nuevos.forEach(n => vistos.add(n.m.id + ":" + n.p.ref));
    estado.vistos = Array.from(vistos).slice(-MAX_VISTOS);
    await kvSet("avisos_ml", estado);

    return res.status(200).json({ ok: true, primeraVez: primera, nuevos: nuevos.length, avisados, errores: errores.map(e => ({ marca: e.m.id, error: e.error })) });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String((e && e.message) || e) });
  }
};
