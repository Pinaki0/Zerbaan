const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");

const DATA_DIR = path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");
const UPLOAD_DIR = path.join(__dirname, "public", "uploads");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(STORE_FILE)) {
  fs.writeFileSync(STORE_FILE, JSON.stringify({ products: [], orders: [], buyers: [], returns: [] }, null, 2));
}
const readStore = () => JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
const writeStore = d => fs.writeFileSync(STORE_FILE, JSON.stringify(d, null, 2));
const sessions = new Set();

function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  if (!token || !sessions.has(token)) return res.status(401).json({ error: "Unauthorized" });
  next();
}

module.exports = function registerAdminRoutes(app) {
  app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
  app.get("/api/products", (req, res) => res.json({ products: readStore().products }));

  app.post("/api/admin/login", express.json({ limit: "25mb" }), (req, res) => {
    const user = process.env.ADMIN_USER || "admin";
    const pass = process.env.ADMIN_PASS || "zerbaan123";
    if ((req.body || {}).username === user && (req.body || {}).password === pass) {
      const token = crypto.randomBytes(24).toString("hex");
      sessions.add(token);
      return res.json({ token });
    }
    res.status(401).json({ error: "Invalid username or password" });
  });

  app.get("/api/admin/products", requireAdmin, (req, res) => res.json({ products: readStore().products }));
  app.post("/api/admin/products", requireAdmin, express.json({ limit: "25mb" }), (req, res) => {
    const store = readStore();
    const { title, price, category, sizes, stock, description, imageDataUrl } = req.body || {};
    let imageUrl = "";
    if (imageDataUrl && imageDataUrl.startsWith("data:image/")) {
      const m = imageDataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (m) {
        const fn = `prod-${Date.now()}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
        fs.writeFileSync(path.join(UPLOAD_DIR, fn), Buffer.from(m[2], "base64"));
        imageUrl = `/uploads/${fn}`;
      }
    }
    const product = { id: Date.now().toString(36), title, price, category, sizes: sizes || [], stock: stock || 0, description: description || "", imageUrl, createdAt: new Date().toISOString() };
    store.products.unshift(product);
    writeStore(store);
    res.status(201).json({ ok: true, product });
  });
  app.put("/api/admin/products/:id", requireAdmin, express.json({ limit: "25mb" }), (req, res) => {
  const store = readStore();
  const idx = (store.products || []).findIndex(p => String(p.id) === String(req.params.id));
  if (idx === -1) return res.status(404).json({ error: "Not found" });
  const cur = store.products[idx];
  const b = req.body || {};
  let images = Array.isArray(b.existingImages) ? b.existingImages.filter(Boolean) : (Array.isArray(cur.images) ? [...cur.images] : (cur.imageUrl ? [cur.imageUrl] : []));
  const incoming = Array.isArray(b.imagesData) ? b.imagesData : (b.imageData ? [b.imageData] : []);
  const upDir = require("path").join(__dirname, "public", "uploads");
  require("fs").mkdirSync(upDir, { recursive: true });
  incoming.forEach((d, i) => {
    if (typeof d === "string" && /^data:image\//.test(d)) {
      const ext = (d.match(/^data:image\/(\w+);/) || [,"jpg"])[1].replace("jpeg","jpg");
      const name = "prod-" + Date.now() + "-" + i + "." + ext;
      require("fs").writeFileSync(require("path").join(upDir, name), Buffer.from(d.split(",")[1], "base64"));
      images.push("/uploads/" + name);
    }
  });
  let imageUrl = images[0] || cur.imageUrl || "";
  store.products[idx] = {
    ...cur,
    title: b.title !== undefined ? String(b.title).trim() : cur.title,
    price: b.price !== undefined ? Number(b.price) : cur.price,
    category: b.category !== undefined ? String(b.category).trim() : cur.category,
    sizes: Array.isArray(b.sizes) ? b.sizes : (typeof b.sizes === "string" ? b.sizes.split(",").map(x => x.trim()).filter(Boolean) : cur.sizes),
    stock: b.stock !== undefined ? Number(b.stock) : cur.stock,
    description: b.description !== undefined ? String(b.description) : cur.description,
    imageUrl,
    images
  };
  writeStore(store);
  res.json({ ok: true, product: store.products[idx] });
});
app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
    const store = readStore();
    store.products = store.products.filter(p => p.id !== req.params.id);
    writeStore(store);
    res.json({ ok: true });
  });

  function enrichWithBuyerDetails(itemOrOrder) {
    const buyer = itemOrOrder.customer || {
      name: itemOrOrder.buyerName || "—",
      phone: itemOrOrder.phone || itemOrOrder.buyerPhone || "—",
      address: itemOrOrder.address || itemOrOrder.buyerAddress || "—"
    };
    const items = (itemOrOrder.items || []).map(item => ({
      ...item,
      buyerName: item.buyerName || buyer.name || "—",
      buyerPhone: item.buyerPhone || buyer.phone || "—",
      buyerAddress: item.buyerAddress || buyer.address || "—",
      buyer: item.buyer || buyer
    }));
    return { ...itemOrOrder, customer: buyer, items };
  }

  app.get("/api/admin/orders", requireAdmin, (req, res) => {
    const store = readStore();
    res.json({ orders: (store.orders || []).map(enrichWithBuyerDetails) });
  });
  app.patch("/api/admin/orders/:id", requireAdmin, express.json({ limit: "25mb" }), (req, res) => {
    const store = readStore();
    const o = store.orders.find(x => String(x.id || x.orderId) === String(req.params.id));
    if (!o) return res.status(404).json({ error: "Order not found" });
    o.status = req.body.status || o.status;
    Object.assign(o, enrichWithBuyerDetails(o));
    writeStore(store);
    res.json({ ok: true, order: o });
  });

  app.get("/api/admin/buyers", requireAdmin, (req, res) => res.json({ buyers: readStore().buyers }));
  app.get("/api/admin/returns", requireAdmin, (req, res) => {
    const store = readStore();
    res.json({ returns: (store.returns || []).map(enrichWithBuyerDetails) });
  });
  app.patch("/api/admin/returns/:id", requireAdmin, express.json({ limit: "25mb" }), (req, res) => {
    const store = readStore();
    const r = store.returns.find(x => String(x.id) === String(req.params.id));
    if (!r) return res.status(404).json({ error: "Return not found" });
    r.status = req.body.status || r.status;
    Object.assign(r, enrichWithBuyerDetails(r));
    writeStore(store);
    res.json({ ok: true, return: r });
  });
};
