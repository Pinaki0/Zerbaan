const { initMongoSync } = require("./mongoSync");
require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/health', (req, res) => {
  res.status(200).send('ok');
});

const USERS_FILE = path.join(__dirname, 'users.json');
const SESSIONS_FILE = path.join(__dirname, 'sessions.json');
const STORE_FILE = path.join(__dirname, 'data', 'store.json');

function readStore() {
  if (!fs.existsSync(STORE_FILE)) {
    return { products: [], orders: [], buyers: [], returns: [] };
  }
  try { return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch { return { products: [], orders: [], buyers: [], returns: [] }; }
}
function writeStore(data) {
  fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2));
}

app.use(express.json({ limit: "25mb" }));
app.use((req, res, next) => {
  if (req.method === "GET" && (req.path === "/" || req.path.endsWith(".html"))) {
    const ref = req.get("referer") || "direct";
    const ua = (req.get("user-agent") || "").slice(0, 80);
    console.log("[VISIT] " + new Date().toISOString() + " path=" + req.path + " ref=" + ref + " ua=" + ua);
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

app.get('/uploads/:filename', async (req, res) => {
  const filename = path.basename(req.params.filename);
  try {
    const { getDB } = require('./db');
    const db = getDB();
    const doc = await db.collection('uploads').findOne({ filename });
    if (doc && doc.data) {
      res.setHeader('Content-Type', doc.contentType || 'image/jpeg');
      return res.send(Buffer.from(doc.data, 'base64'));
    }
  } catch (err) {
    console.error('Error serving upload from Mongo:', err.message);
  }
  const localPath = path.join(__dirname, 'public', 'uploads', filename);
  if (fs.existsSync(localPath)) {
    return res.sendFile(localPath);
  }
  res.status(404).json({ error: 'Image not found' });
});

const products = [
  {
    id: 1,
    name: 'Zerbaan Stealth Chrono',
    category: 'Watches',
    price: 3499,
    oldPrice: 4999,
    rating: 4.9,
    badge: 'Bestseller',
    emoji: '⌚',
    gradient: 'linear-gradient(135deg, #1e1b4b, #4c1d95)',
    sizes: ['40mm', '42mm', '44mm'],
    desc: 'Matte obsidian stainless steel case, sapphire-coated glass, 5ATM water resistance, and luminous hands.'
  },
  {
    id: 2,
    name: 'AeroPulse ANC Earbuds',
    category: 'Audio',
    price: 2299,
    oldPrice: 3299,
    rating: 4.8,
    badge: 'New Drop',
    emoji: '🎧',
    gradient: 'linear-gradient(135deg, #0f172a, #0369a1)',
    sizes: ['Obsidian', 'Arctic White'],
    desc: '42dB Hybrid Active Noise Cancellation, 36-hour total playback, low-latency gaming mode, USB-C fast charge.'
  },
  {
    id: 3,
    name: 'Shadow Oversized Hoodie',
    category: 'Apparel',
    price: 1799,
    oldPrice: 2499,
    rating: 4.7,
    badge: 'Trending',
    emoji: '🧥',
    gradient: 'linear-gradient(135deg, #18181b, #3f3f46)',
    sizes: ['S', 'M', 'L', 'XL'],
    desc: '400 GSM heavy French terry cotton, drop-shoulder silhouette, puff-print Zerbaan emblem on back.'
  },
  {
    id: 4,
    name: 'Velocity Knit Runners',
    category: 'Sneakers',
    price: 2999,
    oldPrice: 4199,
    rating: 4.9,
    badge: 'Limited',
    emoji: '👟',
    gradient: 'linear-gradient(135deg, #064e3b, #0f766e)',
    sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10'],
    desc: 'Breathable engineered mesh upper with dual-density rebound foam sole built for all-day comfort.'
  },
  {
    id: 5,
    name: 'Nomad Tech Sling',
    category: 'Accessories',
    price: 1299,
    oldPrice: 1899,
    rating: 4.6,
    badge: 'Hot',
    emoji: '🎒',
    gradient: 'linear-gradient(135deg, #312e81, #1e293b)',
    sizes: ['Standard'],
    desc: 'Waterproof ballistic nylon, magnetic Fidlock buckle, hidden RFID-safe passport pocket, USB pass-through.'
  },
  {
    id: 6,
    name: 'Eclipse Polarized Shades',
    category: 'Accessories',
    price: 999,
    oldPrice: 1599,
    rating: 4.8,
    badge: '20% Off',
    emoji: '🕶️',
    gradient: 'linear-gradient(135deg, #450a0a, #991b1b)',
    sizes: ['Free Size'],
    desc: 'UV400 polarized polycarbonate lenses with ultralight titanium-alloy frame and matte anti-glare finish.'
  },
  {
    id: 7,
    name: 'Zerbaan Exclusive Drop',
    category: 'Apparel',
    price: 999,
    oldPrice: 1499,
    rating: 5.0,
    badge: 'New',
    image: '/images/my-product.jpg',
    emoji: '🛍️',
    gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)',
    sizes: ['S', 'M', 'L', 'XL'],
    desc: 'Limited edition Zerbaan collection item.'
  }
];

const promoCodes = { ZERBAAN10: 10, WELCOME20: 20 };
const otpStore = {}; // { phone: { otp, expiresAt } }

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

function getAuthUser(req) {
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const sessions = readJson(SESSIONS_FILE, {});
  const phone = sessions[token];
  if (!phone) return null;
  const users = readJson(USERS_FILE, {});
  return users[phone] || null;
}

function calculateCart(items, promoCode) {
  let allProducts = products;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "store.json"), "utf8"));
    if (Array.isArray(raw.products)) allProducts = [...raw.products, ...products];
  } catch (e) {}
  let subtotal = 0;
  const orderItems = [];
  for (const item of items || []) {
    const product = allProducts.find(p => String(p.id) === String(item.id));
    if (!product || item.qty < 1) continue;
    const lineTotal = (Number(product.price) || 0) * item.qty;
    subtotal += lineTotal;
    orderItems.push({
      id: product.id,
      name: product.title || product.name || "Product",
      size: item.size || (Array.isArray(product.sizes) && product.sizes[0]) || "Standard",
      qty: item.qty,
      price: Number(product.price) || 0,
      image: product.imageUrl || product.image || "",
      lineTotal
    });
  }
  const code = (promoCode || '').trim().toUpperCase();
  const discountPercent = promoCodes[code] || 0;
  const discountAmount = Math.round((subtotal * discountPercent) / 100);
  const shipping = 0;
  const total = subtotal - discountAmount + shipping;
  return { orderItems, subtotal, discountCode: discountPercent ? code : null, discountAmount, shipping, total };
}

// --- PUBLIC CONFIG & PRODUCTS ---
app.get("/api/products", (req, res) => {
  try {
    const raw = JSON.parse(fs.readFileSync(require("path").join(__dirname, "data", "store.json"), "utf8"));
    const list = (raw.products || []).map(p => ({
      ...p,
      name: p.title || p.name || "Product",
      desc: p.description || p.desc || "",
      image: p.imageUrl || p.image || "",
      badge: p.badge || "New",
      rating: p.rating || 4.8,
      oldPrice: p.oldPrice || Math.round((Number(p.price) || 0) * 1.25)
    }));
    if (list.length) return res.json(list);
  } catch (e) {}
  return res.json([]);
});

app.get('/api/upi-config', (req, res) => {
  res.json({
    upiId: process.env.MERCHANT_UPI_ID || '7364898485@ybl',
    merchantName: process.env.MERCHANT_NAME || 'ZERBAAN'
  });
});

app.post('/api/validate-promo', (req, res) => {
  const code = (req.body.code || '').trim().toUpperCase();
  if (!promoCodes[code]) {
    return res.status(404).json({ valid: false, error: 'Invalid promo code. Try ZERBAAN10' });
  }
  res.json({ valid: true, code, discountPercent: promoCodes[code] });
});

// --- PHONE + OTP AUTH & PROFILE ---
app.post('/api/auth/send-otp', (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  otpStore[phone] = { otp, expiresAt: Date.now() + 5 * 60 * 1000 };
  console.log(`🔐 OTP for +91 ${phone}: ${otp}`);

  res.json({
    success: true,
    phone,
    message: 'OTP sent successfully',
    demoOtp: otp // Shown on screen for local testing without paid SMS gateway
  });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const phone = normalizePhone(req.body.phone);
  const otp = String(req.body.otp || '').trim();
  const record = otpStore[phone];

  if (!record || record.expiresAt < Date.now()) {
    return res.status(400).json({ error: 'OTP expired or not requested. Please resend.' });
  }
  if (record.otp !== otp) {
    return res.status(400).json({ error: 'Incorrect OTP. Please try again.' });
  }
  delete otpStore[phone];

  const users = readJson(USERS_FILE, {});
  let isNewUser = false;
  if (!users[phone]) {
    isNewUser = true;
    users[phone] = {
      phone,
      name: '',
      email: '',
      addresses: [],
      createdAt: new Date().toISOString()
    };
    writeJson(USERS_FILE, users);
  }

  const token = crypto.randomBytes(24).toString('hex');
  const sessions = readJson(SESSIONS_FILE, {});
  sessions[token] = phone;
  writeJson(SESSIONS_FILE, sessions);

  res.json({
    success: true,
    token,
    user: users[phone],
    needsProfile: isNewUser || !users[phone].name
  });
});

app.get('/api/profile', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Not logged in' });
  res.json({ user });
});

app.post('/api/profile/update', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please login first.' });

  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  if (!name) return res.status(400).json({ error: 'Full name is required.' });

  const users = readJson(USERS_FILE, {});
  users[user.phone].name = name;
  users[user.phone].email = email;
  writeJson(USERS_FILE, users);

  res.json({ success: true, user: users[user.phone] });
});

app.post('/api/profile/addresses', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please login first.' });

  const { label = 'Home', name, phone, line, pincode } = req.body;
  if (!name || !phone || !line || !pincode) {
    return res.status(400).json({ error: 'Fill all address fields including pincode.' });
  }

  const users = readJson(USERS_FILE, {});
  const newAddr = {
    id: 'ADDR-' + Date.now().toString().slice(-6),
    label: label.trim() || 'Home',
    name: name.trim(),
    phone: phone.trim(),
    line: line.trim(),
    pincode: pincode.trim()
  };
  users[user.phone].addresses.unshift(newAddr);
  writeJson(USERS_FILE, users);

  res.status(201).json({ success: true, address: newAddr, user: users[user.phone] });
});

app.delete('/api/profile/addresses/:addrId', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please login first.' });

  const users = readJson(USERS_FILE, {});
  users[user.phone].addresses = users[user.phone].addresses.filter(a => a.id !== req.params.addrId);
  writeJson(USERS_FILE, users);
  res.json({ success: true, user: users[user.phone] });
});

app.post('/api/auth/logout', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (token) {
    const sessions = readJson(SESSIONS_FILE, {});
    delete sessions[token];
    writeJson(SESSIONS_FILE, sessions);
  }
  res.json({ success: true });
});

// --- ORDERS & UPI PAYMENT ---
app.post('/api/payment/process', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please verify your phone number with OTP first.' });

  const { addressId, items, promoCode, utr = '' } = req.body;
  const addr = (user.addresses || []).find(a => a.id === addressId);
  if (!addr) return res.status(400).json({ error: 'Please select or add a delivery address.' });

  const calc = calculateCart(items, promoCode);
  if (calc.orderItems.length === 0) return res.status(400).json({ error: 'No items selected to buy.' });

  const cleanUtr = utr.trim();
  if (cleanUtr.length < 6) {
    return res.status(400).json({ error: 'Enter your 12-digit UPI UTR / Transaction ID after paying.' });
  }

  const buyerDetails = {
    name: addr.name,
    phone: addr.phone,
    address: `${addr.line}, Pincode: ${addr.pincode} (${addr.label})`
  };
  const orderItemsWithBuyer = calc.orderItems.map(item => ({
    ...item,
    image: item.image || "",
    buyerName: buyerDetails.name,
    buyerPhone: buyerDetails.phone,
    buyerAddress: buyerDetails.address,
    buyer: buyerDetails
  }));

  const newOrder = {
    orderId: 'ZRB-' + Math.floor(100000 + Math.random() * 900000),
    userPhone: user.phone,
    txnId: cleanUtr,
    status: 'Paid via UPI App (Verifying UTR)',
    paymentMethod: 'UPI_APP',
    upiId: process.env.MERCHANT_UPI_ID || '7364898485@ybl',
    customer: {
      name: addr.name,
      phone: addr.phone,
      email: user.email || '',
      address: `${addr.line}, Pincode: ${addr.pincode} (${addr.label})`
    },
    items: orderItemsWithBuyer,
    subtotal: calc.subtotal,
    discountCode: calc.discountCode,
    discountAmount: calc.discountAmount,
    shipping: calc.shipping,
    total: calc.total,
    createdAt: new Date().toISOString()
  };

  const store = readStore();
  if (!Array.isArray(store.orders)) store.orders = [];
  if (!Array.isArray(store.buyers)) store.buyers = [];
  store.orders.unshift(newOrder);

  const existingBuyerIdx = store.buyers.findIndex(b => String(b.phone) === String(user.phone) || String(b.phone) === String(addr.phone));
  const buyerEntry = {
    name: addr.name,
    phone: addr.phone,
    email: user.email || '',
    address: `${addr.line}, Pincode: ${addr.pincode} (${addr.label})`,
    lastOrderAt: new Date().toISOString()
  };
  if (existingBuyerIdx >= 0) {
    store.buyers[existingBuyerIdx] = { ...store.buyers[existingBuyerIdx], ...buyerEntry };
  } else {
    store.buyers.unshift({ id: 'BUYER-' + Date.now(), ...buyerEntry, createdAt: new Date().toISOString() });
  }
  writeStore(store);
  res.status(201).json({ success: true, order: newOrder });
});

app.get('/api/orders', (req, res) => {
  const user = getAuthUser(req);
  const store = readStore();
  const all = store.orders || [];
  if (!user) return res.json([]);
  res.json(all.filter(o => o.userPhone === user.phone || o.customer?.phone?.endsWith(user.phone)));
});

app.get('/api/orders/:orderId', (req, res) => {
  const id = req.params.orderId.trim().toUpperCase();
  const store = readStore();
  const order = (store.orders || []).find(o => o.orderId === id);
  if (!order) return res.status(404).json({ error: 'Order not found. Check your Order ID.' });
  res.json(order);
});

app.use(require("express").json());
app.post("/api/track", (req, res) => {
  const { event = "click", label = "", path = "/" } = req.body || {};
  console.log("[CLICK] " + new Date().toISOString() + " event=" + event + " label=" + String(label).slice(0, 60) + " path=" + String(path).slice(0, 60));
  res.status(204).end();
});
require("./adminRoutes")(app);
require("./userRoutes")(app);

const Razorpay = require("razorpay");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || "rzp_test_placeholder",
  key_secret: process.env.RAZORPAY_KEY_SECRET || "secret_placeholder"
});

app.post("/api/razorpay/create-order", async (req, res) => {
  try {
    const amount = Math.round(Number(req.body.amount || 0) * 100);
    if (!amount || amount < 100) return res.status(400).json({ error: "Invalid amount" });
    const order = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt: "zerbaan_" + Date.now()
    });
    res.json({ orderId: order.id, amount: order.amount, keyId: process.env.RAZORPAY_KEY_ID });
  } catch (err) {
    console.error("RZP ERR:", err); res.status(500).json({ error: err?.error?.description || err?.message || "Razorpay auth failed" });
  }
});

app.post("/api/razorpay/verify", (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
    .update(razorpay_order_id + "|" + razorpay_payment_id)
    .digest("hex");
  if (expected === razorpay_signature) return res.json({ verified: true });
  res.status(400).json({ verified: false, error: "Invalid signature" });
});

initMongoSync()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ Zerbaan Store running at http://localhost:${PORT}`);
});
  })
  .catch((err) => {
    console.error("MongoDB startup error:", err.message);
    process.exit(1);
  });
