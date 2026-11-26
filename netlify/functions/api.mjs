import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
const st = getStore({ name: "villa", consistency: "strong" });
const SEED = {"cfg": {"plazo": 14, "interes": 100, "mode": "reserve", "noSchool": ""}, "products": [{"id": "flan", "name": "Flan Crunchy", "price": 3000, "stock": 6, "tipo": "Crunchy normal", "tam": "Mediano", "frag": 3, "fnote": "Es más frágil por las esquinas puntiagudas que trae pero sigue siendo resistente.", "desc": "Squishy crunchy hecho con relleno granulado, lo que provoca el sonido y la textura. Se diferencia de los otros por su textura crujiente, por eso su nombre y sus sonidos.\n\nAl tener partes un poco más puntiagudas (esquinas) dentro, si se presiona muy fuerte o se aplasta con mucha presión, una esquina puede hacer un agujero pequeño. Se puede tratar normalmente, pero no apretarlo a presión extrema ni hacerle cosas raras. Por eso es un poco más frágil que los otros, pero sigue siendo resistente.\n\nEs uno de los mejor rateados y por eso se recomienda. Es un poco más caro que otros por su material, lo que provoca que se compre más caro.", "pub": true, "imgs": ["/fotos/flan1.jpg", "/fotos/flan2.jpg", "/fotos/flan3.jpg", "/fotos/flan4.jpg"], "colors": []}]};
const ST = ["Reservado", "Pagado", "Entregado", "Cancelado"], TIPOS = ["Duda", "Pedido de squishy", "Recomendación", "Comentario"];
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const E = (m, s = 400) => J({ error: m }, s);
const num = (v, d = 0) => Math.max(0, Math.floor(+v || d)), s = (v, n) => String(v ?? "").slice(0, n);
const newId = () => randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
const okId = x => /^[A-Z0-9]{8}$/.test(x);
const okImg = u => typeof u === "string" && (u.startsWith("data:image/") || u.startsWith("/fotos/"));
const clean = a => (Array.isArray(a) ? a : []).slice(0, 100).map(p => ({ id: s(p.id, 40), name: s(p.name, 80), price: num(p.price), stock: num(p.stock), tipo: s(p.tipo, 60), tam: s(p.tam, 60), frag: Math.min(10, num(p.frag)), fnote: s(p.fnote, 200), desc: s(p.desc, 3000), pub: p.pub !== false, imgs: (Array.isArray(p.imgs) ? p.imgs : []).filter(okImg).slice(0, 12), colors: (Array.isArray(p.colors) ? p.colors : []).slice(0, 30).map(c => ({ k: s(c.k, 40), n: s(c.n, 40), h: /^#[0-9a-f]{6}$/i.test(c.h) ? c.h : "#cccccc", s: num(c.s) })) }));
const cleanCfg = c => ({ plazo: num(c?.plazo, 14), interes: num(c?.interes), mode: c?.mode === "pay" ? "pay" : "reserve", noSchool: s(c?.noSchool, 2000) });
const cleanNot = a => (Array.isArray(a) ? a : []).slice(0, 30).map(n => ({ id: s(n.id, 40), t: s(n.t, 500), ts: num(n.ts) })).filter(n => n.t.trim());
async function getCat() { let c = await st.get("catalog", { type: "json" }); if (!c) { c = { ...SEED, notices: [], rev: 0 }; await st.setJSON("catalog", c); } return c; }
const getRat = async () => (await st.get("ratings", { type: "json" })) || {};
const all = async pre => { const { blobs } = await st.list({ prefix: pre }); return (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean); };
const ded = (c, o, d) => { o.items.forEach(it => { const p = c.products.find(z => z.id === it.id); if (!p) return; const col = it.k && p.colors.find(z => z.k === it.k); if (col) col.s = Math.max(0, col.s - d * it.q); else if (!it.k) p.stock = Math.max(0, p.stock - d * it.q); }); o.ded = d > 0; };

export default async (req) => {
  try {
    const u = new URL(req.url), p = u.pathname.replace(/^\/api\/?/, ""), post = req.method === "POST";
    if (p === "state" && !post) {
      const c = await getCat(), r = await getRat(), rev = c.rev || 0, rr = r._rev || 0;
      if (u.searchParams.get("rev") === String(rev) && u.searchParams.get("rr") === String(rr)) return J({ same: true });
      return J({ cfg: c.cfg, products: c.products.filter(x => x.pub !== false), notices: c.notices || [], rev, rr, ratings: r });
    }
    if (p === "orders" && !post) {
      const ids = (u.searchParams.get("ids") || "").split(",").filter(okId).slice(0, 30);
      const o = (await Promise.all(ids.map(i => st.get("order:" + i, { type: "json" })))).filter(Boolean).sort((a, b) => b.ts - a.ts);
      return J({ orders: o });
    }
    const b = post ? await req.json() : {};
    if (p === "order" && post) {
      if (b.terms !== true) return E("Debes aceptar los términos y condiciones");
      const c = await getCat(), name = s(b.name, 60).trim(), contact = s(b.contact, 80).trim();
      if (!name || !contact) return E("Falta tu nombre o contacto");
      if (!["Transferencia", "Efectivo"].includes(b.pay)) return E("Elige cómo vas a pagar");
      const items = []; let total = 0;
      for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 30)) {
        const pr = c.products.find(z => z.id === x.id && z.pub !== false), q = Math.floor(+x.q);
        if (!pr || !(q > 0)) return E("Producto inválido");
        const col = x.k ? pr.colors.find(z => z.k === x.k) : null;
        if (x.k && !col) return E("Color inválido");
        if (pr.colors.length && !col) return E("Falta elegir color de " + pr.name);
        if (q > (col ? col.s : pr.stock)) return E("Sin stock suficiente de " + pr.name);
        items.push({ id: pr.id, k: col ? col.k : "", q, name: pr.name, cn: col ? col.n : "", price: pr.price }); total += pr.price * q;
      }
      if (!items.length) return E("Carrito vacío");
      const o = { id: newId(), ts: Date.now(), dl: Date.now() + c.cfg.plazo * 864e5, items, total, pay: b.pay, status: "Reservado", paid: 0, ded: false, name, contact, terms: Date.now() };
      if (c.cfg.mode === "reserve") ded(c, o, 1);
      c.rev = (c.rev || 0) + 1;
      await st.setJSON("catalog", c); await st.setJSON("order:" + o.id, o);
      return J({ order: o });
    }
    if (p === "idea" && post) {
      const i = { id: newId(), ts: Date.now(), d: new Date().toLocaleString("es-CL", { timeZone: "America/Santiago" }), t: TIPOS.includes(b.t) ? b.t : "Comentario", n: s(b.n, 60), c: s(b.c, 80), m: s(b.m, 1000), read: false };
      if (!i.m.trim()) return E("Mensaje vacío");
      await st.setJSON("idea:" + i.id, i); return J({ ok: 1 });
    }
    if (p === "rate" && post) {
      const c = await getCat(), v = Math.floor(+b.v), prev = Math.floor(+b.prev) || 0;
      if (!c.products.find(z => z.id === b.id) || !(v >= 1 && v <= 5)) return E("Calificación inválida");
      const r = await getRat(), a = r[b.id] || [];
      if (prev) { const k = a.indexOf(prev); if (k > -1) a.splice(k, 1); }
      a.push(v); r[b.id] = a; r._rev = (r._rev || 0) + 1; await st.setJSON("ratings", r); return J({ r: a });
    }
    if (p === "admin" && post) {
      const pw = process.env.ADMIN_PASSWORD;
      if (!pw || req.headers.get("x-admin") !== pw) return E("Clave incorrecta", 401);
      if (b.action === "check") return J({ ok: 1 });
      if (b.action === "data") {
        const [c, r, o, i] = await Promise.all([getCat(), getRat(), all("order:"), all("idea:")]), rev = c.rev || 0;
        const out = { rev, rr: r._rev || 0, ratings: r, orders: o.sort((x, y) => y.ts - x.ts), ideas: i.sort((x, y) => y.ts - x.ts) };
        if (b.rev == null || +b.rev !== rev) { out.products = c.products; out.cfg = c.cfg; out.notices = c.notices || []; }
        return J(out);
      }
      if (b.action === "catalog") {
        const c = await getCat();
        if ((+b.rev || 0) !== (c.rev || 0)) return E("Entró un pedido o cambió algo mientras editabas. Se recargó, repite el cambio.", 409);
        c.products = clean(b.products); c.cfg = cleanCfg(b.cfg); c.notices = cleanNot(b.notices); c.rev = (c.rev || 0) + 1;
        await st.setJSON("catalog", c); return J({ rev: c.rev });
      }
      if (b.action === "stock") {
        const c = await getCat(), pr = c.products.find(z => z.id === b.id), d = Math.max(-1000, Math.min(1000, Math.floor(+b.d) || 0));
        if (!pr) return E("No existe", 404);
        const col = b.k ? pr.colors.find(z => z.k === b.k) : null;
        if (col) col.s = Math.max(0, col.s + d); else if (!b.k) pr.stock = Math.max(0, pr.stock + d); else return E("Color inválido");
        c.rev = (c.rev || 0) + 1; await st.setJSON("catalog", c); return J({ rev: c.rev });
      }
      if (b.action === "order") {
        if (!okId(b.id)) return E("Pedido inválido");
        const o = await st.get("order:" + b.id, { type: "json" }); if (!o) return E("No existe", 404);
        const c = await getCat();
        if (b.status) {
          if (!ST.includes(b.status)) return E("Estado inválido");
          o.status = b.status;
          if (b.status === "Pagado" || b.status === "Entregado") { if (o.paid < o.total) o.paid = o.total; if (c.cfg.mode === "pay" && !o.ded) ded(c, o, 1); }
          if (b.status === "Cancelado" && o.ded) ded(c, o, -1);
        }
        if (b.paid != null) o.paid = num(b.paid);
        c.rev = (c.rev || 0) + 1;
        await st.setJSON("catalog", c); await st.setJSON("order:" + o.id, o); return J({ ok: 1 });
      }
      if (b.action === "readidea" && okId(b.id)) { const i = await st.get("idea:" + b.id, { type: "json" }); if (i) { i.read = true; await st.setJSON("idea:" + b.id, i); } return J({ ok: 1 }); }
      if (b.action === "delorder" && okId(b.id)) { await st.delete("order:" + b.id); return J({ ok: 1 }); }
      if (b.action === "delidea" && okId(b.id)) { await st.delete("idea:" + b.id); return J({ ok: 1 }); }
      return E("Acción inválida");
    }
    return E("No encontrado", 404);
  } catch (e) { return E("Error del servidor", 500); }
};
export const config = { path: "/api/*" };
