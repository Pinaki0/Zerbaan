const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");

const STORE_FILE = path.join(__dirname, "data", "store.json");
const readStore = () => {
  try {
    return JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
  } catch {
    return { products: [], orders: [], buyers: [], returns: [], users: [] };
  }
};
const writeStore = (d) => fs.writeFileSync(STORE_FILE, JSON.stringify(d, null, 2));
const hashPw = (pw) => crypto.createHash("sha256").update(String(pw)).digest("hex");
const userSessions = new Map(); // token -> userId

function getUser(req) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  const uid = userSessions.get(token);
  if (!uid) return null;
  const store = readStore();
  return (store.users || []).find((u) => u.id === uid) || null;
}

module.exports = function registerUserRoutes(app) {
  // Send/simulate OTP (for testing, logs OTP in Termux/Render console—replace with SMS/email provider in prod)
  const otps = new Map();
  app.post("/api/auth/send-otp", express.json(), (req, res) => {
    const phone = String((req.body || {}).phone || "").replace(/\D/g, "").slice(-10);
    if (phone.length !== 10) return res.status(400).json({ error: "Enter a valid 10-digit mobile number" });
    const code = String(Math.floor(100000 + Math.random() * 900000));
    otps.set(phone, { code, exp: Date.now() + 5 * 60 * 1000 });
    console.log(`[OTP] ${phone} -> ${code}`);
    res.json({ ok: true, devOtp: code });
  });

  app.post("/api/auth/verify-otp", express.json(), (req, res) => {
    const phone = String((req.body || {}).phone || "").replace(/\D/g, "").slice(-10);
    const otp = String((req.body || {}).otp || "").trim();
    const rec = otps.get(phone);
    if (!rec || rec.code !== otp || Date.now() > rec.exp) {
      return res.status(401).json({ error: "Invalid or expired OTP" });
    }
    otps.delete(phone);
    const store = readStore();
    store.users = store.users || [];
    store.buyers = store.buyers || [];
    let user = store.users.find((u) => u.phone === phone);
    if (!user) {
      user = { id: "u_" + Date.now().toString(36), phone, name: (req.body || {}).name || "Shopper", email: "", addresses: [], createdAt: new Date().toISOString() };
      store.users.unshift(user);
      store.buyers.unshift({ id: user.id, name: user.name, phone: user.phone, email: "", address: "" });
      writeStore(store);
    }
    const token = crypto.randomBytes(24).toString("hex");
    userSessions.set(token, user.id);
    res.json({ token, user });
  });

  // Get logged-in profile
  app.get("/api/user/me", (req, res) => {
    const user = getUser(req);
    if (!user) return res.status(401).json({ error: "Login required" });
    res.json({ user });
  });

  // Update name/email
  app.patch("/api/user/me", express.json(), (req, res) => {
    const user = getUser(req);
    if (!user) return res.status(401).json({ error: "Login required" });
    const store = readStore();
    const target = store.users.find((u) => u.id === user.id);
    if (!target) return res.status(404).json({ error: "User not found" });
    if (req.body.name) target.name = String(req.body.name).trim();
    if (req.body.email !== undefined) target.email = String(req.body.email).trim();
    const buyer = (store.buyers || []).find((b) => b.id === user.id);
    if (buyer) { buyer.name = target.name; buyer.email = target.email; }
    writeStore(store);
    res.json({ ok: true, user: target });
  });

  // Add saved address (Flipkart-style)
  app.post("/api/user/addresses", express.json(), (req, res) => {
    const user = getUser(req);
    if (!user) return res.status(401).json({ error: "Login required" });
    const { label, fullName, phone, pincode, addressLine, city, state } = req.body || {};
    if (!fullName || !pincode || !addressLine) return res.status(400).json({ error: "Name, pincode, and address required" });
    const store = readStore();
    const target = store.users.find((u) => u.id === user.id);
    const addr = { id: "a_" + Date.now().toString(36), label: label || "Home", fullName, phone: phone || target.phone, pincode, addressLine, city: city || "", state: state || "" };
    target.addresses = target.addresses || [];
    target.addresses.unshift(addr);
    const buyer = (store.buyers || []).find((b) => b.id === user.id);
    if (buyer) buyer.address = `${addressLine}, ${city} ${pincode}`;
    writeStore(store);
    res.status(201).json({ ok: true, addresses: target.addresses });
  });

  // User's own orders
  app.get("/api/user/orders", (req, res) => {
    const user = getUser(req);
    if (!user) return res.status(401).json({ error: "Login required" });
    const store = readStore();
    const orders = (store.orders || []).filter((o) => o.userId === user.id || o.phone === user.phone);
    res.json({ orders });
  });

  // Create return with buyer details (name, phone, address) linked to each product (name, qty, price, image)
  app.post("/api/user/returns", express.json(), (req, res) => {
    const user = getUser(req);
    if (!user) return res.status(401).json({ error: "Login required" });
    const store = readStore();
    store.returns = store.returns || [];
    const { orderId, items } = req.body || {};
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Items required for return" });
    }
    const defaultAddr = (user.addresses && user.addresses[0]) ? `${user.addresses[0].addressLine || user.addresses[0].line || ''}, ${user.addresses[0].city || ''} ${user.addresses[0].pincode || ''}` : "";
    const buyerDetails = {
      name: user.name || "Shopper",
      phone: user.phone || "",
      address: defaultAddr
    };
    const returnItems = items.map(item => ({
      name: item.name || "Product",
      qty: item.qty || 1,
      price: item.price || 0,
      image: item.image || "",
      buyerName: buyerDetails.name,
      buyerPhone: buyerDetails.phone,
      buyerAddress: buyerDetails.address,
      buyer: buyerDetails
    }));
    const newReturn = {
      id: "ret_" + Date.now().toString(36),
      orderId: orderId || "",
      userId: user.id,
      phone: user.phone,
      status: "Requested",
      customer: buyerDetails,
      items: returnItems,
      createdAt: new Date().toISOString()
    };
    store.returns.unshift(newReturn);
    writeStore(store);
    res.status(201).json({ ok: true, return: newReturn });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    userSessions.delete(token);
    res.json({ ok: true });
  });
};
