let products = [];
let activeCategory = 'All';
let cart = JSON.parse(localStorage.getItem('zerbaan_cart') || '[]').map(i => ({ ...i, selected: i.selected !== false }));
let wishlist = JSON.parse(localStorage.getItem('zerbaan_wish') || '[]');
let authToken = localStorage.getItem('zerbaan_token') || '';
let currentUser = null;
let selectedAddressId = null;
let pendingCheckout = false;
let appliedPromo = null;
let cachedTrackOrders = [];
let upiConfig = { upiId: '7364898485@ybl', merchantName: 'ZERBAAN' };
let pendingOtpPhone = '';

const grid = document.getElementById('productGrid');
const pillsEl = document.getElementById('categoryPills');
const searchInput = document.getElementById('searchInput');
const overlay = document.getElementById('overlay');
const cartDrawer = document.getElementById('cartDrawer');
const cartBadge = document.getElementById('cartBadge');
const quickModal = document.getElementById('quickModal');
const authModal = document.getElementById('authModal');
const profileModal = document.getElementById('profileModal');
const addressModal = document.getElementById('addressModal');
const payModal = document.getElementById('payModal');
const trackModal = document.getElementById('trackModal');
const ordersModal = document.getElementById('ordersModal');
const toastEl = document.getElementById('toast');

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2800);
}

function authHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (authToken) h.Authorization = 'Bearer ' + authToken;
  return h;
}

function updateProfileBtn() {
  const btn = document.getElementById('openProfileBtn');
  if (currentUser) {
    const label = currentUser.name ? currentUser.name.split(' ')[0] : currentUser.phone.slice(-4);
    btn.textContent = `👤 ${label}`;
  } else {
    btn.textContent = '👤 Login';
  }
}

function saveCart() {
  localStorage.setItem('zerbaan_cart', JSON.stringify(cart));
  const count = cart.reduce((s, i) => s + i.qty, 0);
  cartBadge.textContent = count;
  cartBadge.classList.remove('bounce');
  void cartBadge.offsetWidth;
  cartBadge.classList.add('bounce');
}

function toggleWish(id, e) {
  e.stopPropagation();
  if (wishlist.includes(id)) {
    wishlist = wishlist.filter(x => x !== id);
    showToast('Removed from wishlist');
  } else {
    wishlist.push(id);
    showToast('Saved to wishlist ❤️');
  }
  localStorage.setItem('zerbaan_wish', JSON.stringify(wishlist));
  renderProducts();
}

function addToCart(id, size) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const chosenSize = size || p.sizes[0];
  const existing = cart.find(i => i.id === id && i.size === chosenSize);
  if (existing) {
    existing.qty += 1;
    existing.selected = true;
  } else {
    cart.push({ id, size: chosenSize, qty: 1, selected: true });
  }
  saveCart();
  renderCart();
  showToast(`Added ${p.name} (${chosenSize})`);
}

window.toggleCartSelect = (idx) => {
  cart[idx].selected = !cart[idx].selected;
  saveCart();
  renderCart();
};

window.buySingleItem = (idx) => {
  cart.forEach((item, i) => { item.selected = (i === idx); });
  saveCart();
  renderCart();
  startBuyFlow();
};

window.updateQty = (index, delta) => {
  cart[index].qty += delta;
  if (cart[index].qty <= 0) cart.splice(index, 1);
  saveCart();
  renderCart();
};

function getSelectedItems() {
  return cart.filter(i => i.selected);
}

function getTotals() {
  let subtotal = 0;
  getSelectedItems().forEach(item => {
    const p = products.find(x => x.id === item.id);
    if (p) subtotal += p.price * item.qty;
  });
  const discount = appliedPromo ? Math.round((subtotal * appliedPromo.discountPercent) / 100) : 0;
  const shipping = subtotal === 0 || subtotal >= 1999 ? 0 : 99;
  const total = subtotal - discount + shipping;
  return { subtotal, discount, shipping, total };
}

window.copyUpiId = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(upiConfig.upiId).then(() => showToast(`Copied ${upiConfig.upiId}`));
  } else {
    showToast(`UPI ID: ${upiConfig.upiId}`);
  }
};

window.launchUpiApp = (app) => {
  const { total } = getTotals();
  if (total <= 0) return showToast('No items selected');
  const params = new URLSearchParams({
    pa: upiConfig.upiId,
    pn: upiConfig.merchantName,
    am: total.toFixed(2),
    cu: 'INR',
    tn: 'Zerbaan Store Order'
  }).toString();

  const schemes = {
    gpay: `tez://upi/pay?${params}`,
    phonepe: `phonepe://pay?${params}`,
    paytm: `paytmmp://pay?${params}`,
    any: `upi://pay?${params}`
  };
  window.location.href = schemes[app] || schemes.any;
};

function renderCategories() {
  const cats = ['All', ...new Set(products.map(p => p.category))];
  pillsEl.innerHTML = cats.map(c =>
    `<button class="pill ${c === activeCategory ? 'active' : ''}" onclick="setCategory('${c}')">${c}</button>`
  ).join('');
}

window.setCategory = (c) => {
  activeCategory = c;
  renderCategories();
  renderProducts();
};

function renderProducts() {
  const q = searchInput.value.toLowerCase();
  const list = products.filter(p =>
    (activeCategory === 'All' || p.category === activeCategory) &&
    (p.name.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
  );

  if (list.length === 0) {
    grid.innerHTML = '<p style="color:var(--muted); grid-column:1/-1; text-align:center;">No matching products found.</p>';
    return;
  }

  grid.innerHTML = list.map((p, idx) => `
    <article class="card" style="animation-delay:${idx * 0.06}s">
      <div class="card-visual" style="background:${p.gradient}" onclick="openQuickView(${p.id})">
        <span class="card-badge">${p.badge}</span>
        <button class="wish-btn ${wishlist.includes(p.id) ? 'active' : ''}" onclick="toggleWish('${p.id}', event)">♥</button>
        ${p.image ? `<img src="${p.image}" alt="${p.name}" style="width:100%;height:100%;object-fit:cover;display:block;">` : `<span class="emoji">${p.emoji}</span>`}
      </div>
      <div class="card-body">
        <div class="card-meta"><span>${p.category}</span><span>★ ${p.rating}</span></div>
        <h3 class="card-title" onclick="openQuickView(${p.id})">${p.name}</h3>
        <p class="card-desc">${p.desc}</p>
        <div class="card-footer">
          <div>
            <span class="price-now">₹${p.price}</span>
            <span class="price-old">₹${p.oldPrice}</span>
          </div>
          <div style="display:flex;gap:6px;"><button class="add-btn" style="flex:1;" onclick="addToCart('${p.id}')">+ Add</button><button class="add-btn" style="flex:1;background:#10b981;color:#fff;" onclick="buyNow('${p.id}')">Buy Now</button></div>
        </div>
      </div>
    </article>
  `).join('');
}

window.openQuickView = (id) => {
  const p = products.find(x => x.id === id);
  if (!p) return;
  let chosen = p.sizes[0];
  document.getElementById('quickBody').innerHTML = `
    <div class="modal-head">
      <h3>${p.name}</h3>
      <button class="close-x" onclick="closeAllModals()">&times;</button>
    </div>
    <div style="height:180px; border-radius:14px; background:${p.gradient}; display:flex; align-items:center; justify-content:center; font-size:4.5rem; margin-bottom:14px; overflow:hidden;">
      ${p.image ? `<img src="${p.image}" alt="${p.name}" style="width:100%;height:100%;object-fit:cover;">` : p.emoji}
    </div>
    <p style="color:var(--muted); font-size:0.9rem; margin-bottom:10px;">${p.desc}</p>
    <div style="font-size:1.3rem; font-weight:800;">₹${p.price} <span class="price-old">₹${p.oldPrice}</span></div>
    <div style="font-size:0.82rem; color:var(--muted); margin-top:12px;">Select Option:</div>
    <div class="size-chips" id="qvSizes">
      ${p.sizes.map((s, i) => `<button class="size-chip ${i === 0 ? 'active' : ''}" data-size="${s}">${s}</button>`).join('')}
    </div>
    <button class="btn-primary" id="qvAddBtn" style="width:100%;">Add to Bag — ₹${p.price}</button>
  `;
  document.querySelectorAll('#qvSizes .size-chip').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#qvSizes .size-chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      chosen = btn.dataset.size;
    };
  });
  document.getElementById('qvAddBtn').onclick = () => {
    addToCart(p.id, chosen);
    closeAllModals();
  };
  overlay.classList.add('open');
  quickModal.classList.add('open');
};

function renderCart() {
  const listEl = document.getElementById('cartList');
  const selectedCount = getSelectedItems().reduce((s, i) => s + i.qty, 0);
  const { subtotal, discount, shipping, total } = getTotals();

  const freeThreshold = 1999;
  const pct = Math.min(100, Math.round((subtotal / freeThreshold) * 100));
  document.getElementById('shippingFill').style.width = pct + '%';
  document.getElementById('shippingText').textContent = subtotal >= freeThreshold
    ? '🎉 You unlocked FREE Express Shipping!'
    : `Add ₹${Math.max(0, freeThreshold - subtotal)} more for FREE shipping`;

  if (cart.length === 0) {
    listEl.innerHTML = '<p style="color:var(--muted); text-align:center; padding:30px 0;">Your Zerbaan bag is empty.</p>';
  } else {
    listEl.innerHTML = cart.map((item, idx) => {
      const p = products.find(x => x.id === item.id);
      if (!p) return '';
      return `
        <div class="cart-row" style="align-items:flex-start;">
          <div style="display:flex; gap:10px; align-items:flex-start;">
            <input type="checkbox" ${item.selected ? 'checked' : ''} onchange="toggleCartSelect(${idx})" style="margin-top:4px; width:18px; height:18px; accent-color:var(--accent); cursor:pointer;" />
            <div>
              <strong>${p.emoji} ${p.name}</strong>
              <div style="font-size:0.78rem; color:var(--muted);">${item.size} • ₹${p.price}</div>
              <button type="button" onclick="buySingleItem(${idx})" style="margin-top:6px; background:rgba(139,92,246,0.2); color:#c4b5fd; border:1px solid var(--accent); padding:3px 10px; border-radius:6px; font-size:0.74rem; font-weight:700; cursor:pointer;">Buy This Item</button>
            </div>
          </div>
          <div class="qty-box">
            <button onclick="updateQty(${idx}, -1)">-</button>
            <span>${item.qty}</span>
            <button onclick="updateQty(${idx}, 1)">+</button>
          </div>
        </div>
      `;
    }).join('');
  }

  document.getElementById('sumSub').textContent = `₹${subtotal}`;
  document.getElementById('sumShip').textContent = shipping === 0 ? 'FREE' : `₹${shipping}`;
  document.getElementById('sumTotal').textContent = `₹${total}`;
  document.getElementById('checkoutBtn').textContent = selectedCount > 0
    ? `Buy Selected (${selectedCount}) — ₹${total} →`
    : 'Select an Item to Buy';
  document.getElementById('upiAmtLabel').textContent = `₹${total}`;
  document.getElementById('upiIdLabel').textContent = upiConfig.upiId;
  document.getElementById('payNowBtn').textContent = `Confirm UPI Payment — ₹${total}`;

  const discRow = document.getElementById('discountRow');
  if (discount > 0) {
    discRow.style.display = 'flex';
    document.getElementById('sumDisc').textContent = `-₹${discount}`;
  } else {
    discRow.style.display = 'none';
  }
}

function closeAllModals() {
  overlay.classList.remove('open');
  cartDrawer.classList.remove('open');
  quickModal.classList.remove('open');
  authModal.classList.remove('open');
  profileModal.classList.remove('open');
  addressModal.classList.remove('open');
  payModal.classList.remove('open');
  trackModal.classList.remove('open');
  ordersModal.classList.remove('open');
}

function openAuthModal() {
  closeAllModals();
  document.getElementById('authStepPhone').style.display = 'block';
  document.getElementById('authStepOtp').style.display = 'none';
  document.getElementById('authStepProfile').style.display = 'none';
  overlay.classList.add('open');
  authModal.classList.add('open');
}

document.getElementById('sendOtpBtn').onclick = async () => {
  const phone = document.getElementById('authPhoneInput').value.trim();
  const res = await fetch('/api/auth/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'Failed to send OTP');

  pendingOtpPhone = data.phone;
  document.getElementById('otpPhoneDisplay').textContent = `+91 ${data.phone}`;
  document.getElementById('otpDevHint').textContent = `Your verification OTP: ${data.demoOtp}`;
  document.getElementById('authStepPhone').style.display = 'none';
  document.getElementById('authStepOtp').style.display = 'block';
  document.getElementById('otpInput').value = '';
  showToast('OTP generated!');
};

document.getElementById('changePhoneBtn').onclick = () => {
  document.getElementById('authStepOtp').style.display = 'none';
  document.getElementById('authStepPhone').style.display = 'block';
};

document.getElementById('verifyOtpBtn').onclick = async () => {
  const otp = document.getElementById('otpInput').value.trim();
  const res = await fetch('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: pendingOtpPhone, otp })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'OTP verification failed');

  authToken = data.token;
  localStorage.setItem('zerbaan_token', authToken);
  currentUser = data.user;
  updateProfileBtn();

  if (data.needsProfile) {
    document.getElementById('authStepOtp').style.display = 'none';
    document.getElementById('authStepProfile').style.display = 'block';
  } else {
    showToast(`Welcome back, ${currentUser.name}!`);
    if (pendingCheckout) {
      pendingCheckout = false;
      openAddressModal(true);
    } else {
      closeAllModals();
    }
  }
};

document.getElementById('saveProfileBtn').onclick = async () => {
  const name = document.getElementById('profileNameInput').value.trim();
  const email = document.getElementById('profileEmailInput').value.trim();
  const res = await fetch('/api/profile/update', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ name, email })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'Could not save profile');

  currentUser = data.user;
  updateProfileBtn();
  showToast('Profile created!');
  if (pendingCheckout) {
    pendingCheckout = false;
    openAddressModal(true);
  } else {
    closeAllModals();
  }
};

document.getElementById('openProfileBtn').onclick = () => {
  if (!currentUser) {
    pendingCheckout = false;
    return openAuthModal();
  }
  closeAllModals();
  document.getElementById('profileDetails').innerHTML = `
    <div style="background:var(--bg); padding:14px; border-radius:12px; border:1px solid var(--border); font-size:0.88rem;">
      <div style="font-size:1.05rem; font-weight:700; margin-bottom:4px;">${currentUser.name || 'Zerbaan Member'}</div>
      <div style="color:var(--accent-2);">📱 +91 ${currentUser.phone}</div>
      ${currentUser.email ? `<div style="color:var(--muted); margin-top:4px;">✉️ ${currentUser.email}</div>` : ''}
      <div style="color:var(--muted); margin-top:6px; font-size:0.8rem;">Saved Addresses: ${(currentUser.addresses || []).length}</div>
    </div>
  `;
  overlay.classList.add('open');
  profileModal.classList.add('open');
};

document.getElementById('manageAddrBtn').onclick = () => openAddressModal(false);

document.getElementById('logoutBtn').onclick = async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
  authToken = '';
  currentUser = null;
  selectedAddressId = null;
  localStorage.removeItem('zerbaan_token');
  updateProfileBtn();
  closeAllModals();
  showToast('Logged out');
};

function renderAddresses() {
  const listEl = document.getElementById('savedAddressesList');
  const addrs = currentUser?.addresses || [];
  const form = document.getElementById('newAddrForm');

  if (addrs.length === 0) {
    listEl.innerHTML = '<p style="color:var(--muted); font-size:0.85rem;">No saved addresses yet. Add your delivery address below:</p>';
    form.style.display = 'block';
    selectedAddressId = null;
  } else {
    if (!selectedAddressId || !addrs.some(a => a.id === selectedAddressId)) {
      selectedAddressId = addrs[0].id;
    }
    listEl.innerHTML = addrs.map(a => {
      const active = a.id === selectedAddressId;
      return `
        <div onclick="selectAddress('${a.id}')" style="cursor:pointer; background:var(--bg); padding:12px; border-radius:12px; border:2px solid ${active ? 'var(--accent)' : 'var(--border)'}; display:flex; justify-content:space-between; gap:10px; align-items:flex-start;">
          <div style="font-size:0.84rem;">
            <div style="font-weight:700; margin-bottom:2px;">${active ? '🟢' : '⚪'} ${a.label} — ${a.name}</div>
            <div style="color:var(--muted);">${a.line}, Pincode: ${a.pincode}</div>
            <div style="color:var(--accent-2); font-size:0.78rem; margin-top:2px;">📱 ${a.phone}</div>
          </div>
          <button type="button" onclick="deleteAddress('${a.id}', event)" style="background:none; border:none; color:var(--danger); cursor:pointer; font-size:0.95rem;">🗑</button>
        </div>
      `;
    }).join('');
  }

  if (!document.getElementById('addrName').value && currentUser?.name) {
    document.getElementById('addrName').value = currentUser.name;
  }
  if (!document.getElementById('addrPhone').value && currentUser?.phone) {
    document.getElementById('addrPhone').value = currentUser.phone;
  }
}

window.selectAddress = (id) => { selectedAddressId = id; renderAddresses(); };

window.deleteAddress = async (id, e) => {
  e.stopPropagation();
  const res = await fetch(`/api/profile/addresses/${id}`, { method: 'DELETE', headers: authHeaders() });
  const data = await res.json();
  if (res.ok) { currentUser = data.user; renderAddresses(); showToast('Address removed'); }
};

function openAddressModal(forCheckout) {
  closeAllModals();
  document.getElementById('newAddrForm').style.display = 'none';
  document.getElementById('continueToPayBtn').style.display = forCheckout ? 'block' : 'none';
  renderAddresses();
  overlay.classList.add('open');
  addressModal.classList.add('open');
}

document.getElementById('toggleNewAddrBtn').onclick = () => {
  const f = document.getElementById('newAddrForm');
  f.style.display = f.style.display === 'none' ? 'block' : 'none';
};

document.getElementById('newAddrForm').onsubmit = async (e) => {
  e.preventDefault();
  const res = await fetch('/api/profile/addresses', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      label: document.getElementById('addrLabel').value,
      name: document.getElementById('addrName').value,
      phone: document.getElementById('addrPhone').value,
      line: document.getElementById('addrLine').value,
      pincode: document.getElementById('addrPin').value
    })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'Could not save address');

  currentUser = data.user;
  selectedAddressId = data.address.id;
  e.target.reset();
  document.getElementById('newAddrForm').style.display = 'none';
  renderAddresses();
  showToast('Address saved to profile!');
};

document.getElementById('continueToPayBtn').onclick = () => {
  if (!selectedAddressId) return showToast('Please add and select a delivery address first');
  openPayModal();
};

function startBuyFlow() {
  if (getSelectedItems().length === 0) return showToast('Select at least one item in your cart');
  if (!currentUser) {
    pendingCheckout = true;
    showToast('Verify your phone with OTP to continue');
    return openAuthModal();
  }
  openAddressModal(true);
}

function openPayModal() {
  closeAllModals();
  renderCart();
  const addr = (currentUser?.addresses || []).find(a => a.id === selectedAddressId);
  document.getElementById('paySelectedAddr').textContent = addr
    ? `${addr.name} (${addr.phone}) — ${addr.line}, ${addr.pincode} [${addr.label}]`
    : '';
  document.getElementById('payFormWrap').style.display = 'block';
  document.getElementById('payStatusWrap').style.display = 'none';
  overlay.classList.add('open');
  payModal.classList.add('open');
}

document.getElementById('changeAddrInPayBtn').onclick = () => openAddressModal(true);

document.getElementById('payForm').onsubmit = async (e) => {
  e.preventDefault();
  const selectedItems = getSelectedItems();
  if (selectedItems.length === 0) return showToast('No items selected');

  const utr = document.getElementById('upiUtr').value.trim();
  const promoCode = appliedPromo ? appliedPromo.code : null;

  const res = await fetch('/api/payment/process', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ addressId: selectedAddressId, items: selectedItems, promoCode, utr })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'Order failed');

  const o = data.order;
  document.getElementById('payFormWrap').style.display = 'none';
  const statusWrap = document.getElementById('payStatusWrap');
  statusWrap.style.display = 'block';
  statusWrap.innerHTML = `
    <div class="processing-box">
      <div class="check-circle">✓</div>
      <h3>Order Placed!</h3>
      <p style="color:var(--muted); margin:8px 0 14px;">Thank you, ${o.customer.name}.</p>
      <div style="text-align:left; background:var(--bg); padding:14px; border-radius:12px; font-size:0.85rem; border:1px solid var(--border); margin-bottom:16px;">
        <div><strong>Order ID:</strong> ${o.orderId}</div>
        <div><strong>UTR / Ref:</strong> ${o.txnId}</div>
        <div><strong>Status:</strong> <span style="color:var(--success);">${o.status}</span></div>
        <div><strong>Total:</strong> ₹${o.total}</div>
      </div>
      <button class="btn-primary" onclick="closeAllModals()" style="width:100%;">Continue Shopping</button>
    </div>
  `;

  cart = cart.filter(i => !i.selected);
  appliedPromo = null;
  saveCart();
  renderCart();
  e.target.reset();
};

async function openMyOrders() {
  if (!currentUser) {
    pendingCheckout = false;
    showToast('Login with OTP to see your orders');
    return openAuthModal();
  }
  const listEl = document.getElementById('ordersList');
  listEl.innerHTML = '<p style="color:var(--muted); text-align:center;">Loading your orders...</p>';
  closeAllModals();
  overlay.classList.add('open');
  ordersModal.classList.add('open');

  try {
    const res = await fetch('/api/orders', { headers: authHeaders() });
    const orders = await res.json();
    if (!orders || orders.length === 0) {
      listEl.innerHTML = '<p style="color:var(--muted); text-align:center; padding:20px 0;">No orders placed yet.</p>';
      return;
    }
    listEl.innerHTML = orders.map(o => `
      <div style="background:var(--bg); padding:14px; border-radius:12px; border:1px solid var(--border); font-size:0.86rem;">
        <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
          <strong>${o.orderId}</strong>
          <span style="color:var(--success); font-weight:700;">₹${o.total}</span>
        </div>
        <div style="color:var(--accent-2); font-size:0.8rem; margin-bottom:6px;">${o.status} • ${o.paymentMethod}</div>
        <div style="color:var(--muted); font-size:0.8rem; margin-bottom:4px;">
          ${(o.items || []).map(i => `${i.name} (${i.size}) ×${i.qty}`).join(', ')}
        </div>
        <div style="color:var(--muted); font-size:0.75rem;">
          UTR/Ref: ${o.txnId} • ${new Date(o.createdAt).toLocaleString()}
        </div>
      </div>
    `).join('');
  } catch {
    listEl.innerHTML = '<p style="color:var(--danger);">Failed to load orders.</p>';
  }
}

function renderTrackDetails(data) {
  const out = document.getElementById('trackResult');
  const step = /confirmed|paid|verified/i.test(data.status || '') ? 2 : 1;
  const steps = ['Order Placed', 'UPI Received', 'Packed', 'Delivered'];

  out.innerHTML = `
    <div style="background:var(--bg); padding:14px; border-radius:12px; border:1px solid var(--border); color:var(--text);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong>${data.orderId}</strong>
        <span style="color:var(--success); font-weight:700;">₹${data.total}</span>
      </div>
      <div style="color:var(--accent-2); font-size:0.82rem; font-weight:600; margin-bottom:10px;">
        ${data.status} • ${data.paymentMethod}
      </div>
      <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px; margin-bottom:12px; text-align:center; font-size:0.7rem;">
        ${steps.map((s, idx) => `
          <div>
            <div style="height:5px; border-radius:99px; margin-bottom:4px; background:${idx < step ? 'var(--success)' : '#27273a'};"></div>
            <span style="color:${idx < step ? 'var(--text)' : 'var(--muted)'};">${s}</span>
          </div>
        `).join('')}
      </div>
      <div style="font-size:0.82rem; color:var(--muted);">
        <div><strong style="color:var(--text);">Deliver to:</strong> ${data.customer?.address || ''}</div>
        <div><strong style="color:var(--text);">UTR / Ref:</strong> ${data.txnId || '-'}</div>
        <div style="margin-top:4px;"><strong style="color:var(--text);">Items:</strong> ${(data.items || []).map(i => `${i.name} (${i.size}) ×${i.qty}`).join(', ')}</div>
      </div>
    </div>
  `;
}

async function openTrack() {
  closeAllModals();
  overlay.classList.add('open');
  trackModal.classList.add('open');
  const sel = document.getElementById('trackSelect');
  const out = document.getElementById('trackResult');
  sel.innerHTML = '<option value="">Loading orders...</option>';
  out.textContent = '';

  try {
    const res = await fetch('/api/orders', { headers: authHeaders() });
    cachedTrackOrders = await res.json();
    if (!cachedTrackOrders.length) {
      sel.innerHTML = `<option value="">${currentUser ? 'No orders yet' : 'Login to see your orders'}</option>`;
      out.textContent = 'Enter an Order ID above or login to view your orders.';
      return;
    }
    sel.innerHTML = cachedTrackOrders.map(o =>
      `<option value="${o.orderId}">${o.orderId} — ₹${o.total} [${o.status}]</option>`
    ).join('');
    renderTrackDetails(cachedTrackOrders[0]);
  } catch {
    sel.innerHTML = '<option value="">Failed to load orders</option>';
  }
}

document.getElementById('openCartBtn').onclick = () => {
  renderCart();
  overlay.classList.add('open');
  cartDrawer.classList.add('open');
};
document.getElementById('checkoutBtn').onclick = startBuyFlow;
document.getElementById('openOrdersBtn').onclick = openMyOrders;
document.getElementById('openTrackBtn').onclick = openTrack;
document.getElementById('heroTrackBtn').onclick = openTrack;
document.getElementById('closeCartBtn').onclick = closeAllModals;
document.getElementById('closeAuthBtn').onclick = closeAllModals;
document.getElementById('closeProfileBtn').onclick = closeAllModals;
document.getElementById('closeAddressBtn').onclick = closeAllModals;
document.getElementById('closePayBtn').onclick = closeAllModals;
document.getElementById('closeTrackBtn').onclick = closeAllModals;
document.getElementById('closeOrdersBtn').onclick = closeAllModals;
overlay.onclick = closeAllModals;

document.getElementById('applyPromoBtn').onclick = async () => {
  const code = document.getElementById('promoInput').value.trim();
  const msgEl = document.getElementById('promoMsg');
  if (!code) return;
  const res = await fetch('/api/validate-promo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code })
  });
  const data = await res.json();
  if (!res.ok) {
    appliedPromo = null;
    msgEl.style.color = 'var(--danger)';
    msgEl.textContent = data.error;
  } else {
    appliedPromo = data;
    msgEl.style.color = 'var(--success)';
    msgEl.textContent = `Applied ${data.code} (${data.discountPercent}% OFF)`;
  }
  renderCart();
};

document.getElementById('trackSelect').onchange = (e) => {
  const order = cachedTrackOrders.find(o => o.orderId === e.target.value);
  if (order) renderTrackDetails(order);
};

document.getElementById('trackSearchBtn').onclick = async () => {
  const id = document.getElementById('trackInput').value.trim();
  const out = document.getElementById('trackResult');
  if (!id) return;
  out.textContent = 'Searching...';
  const res = await fetch(`/api/orders/${encodeURIComponent(id)}`);
  const data = await res.json();
  if (!res.ok) {
    out.innerHTML = `<span style="color:var(--danger);">${data.error}</span>`;
    return;
  }
  renderTrackDetails(data);
};

searchInput.oninput = renderProducts;

async function init() {
  const [prodData, cfg] = await Promise.all([
    fetch('/api/products').then(r => r.json()),
    fetch('/api/upi-config').then(r => r.json()).catch(() => upiConfig)
  ]);
  products = prodData;
  upiConfig = cfg;

  if (authToken) {
    const pRes = await fetch('/api/profile', { headers: authHeaders() });
    if (pRes.ok) {
      const pData = await pRes.json();
      currentUser = pData.user;
    } else {
      authToken = '';
      localStorage.removeItem('zerbaan_token');
    }
  }

  updateProfileBtn();
  renderCategories();
  renderProducts();
  saveCart();
}
init();

// === SIDEBAR MENU LOGIC ===
const sideMenu = document.getElementById('sideMenu');
const openMenuBtn = document.getElementById('openMenuBtn');
const closeMenuBtn = document.getElementById('closeMenuBtn');

function closeSideMenu() {
  if (sideMenu) sideMenu.classList.remove('open');
}

if (openMenuBtn && sideMenu) {
  openMenuBtn.onclick = () => {
    closeAllModals();
    overlay.classList.add('open');
    sideMenu.classList.add('open');
  };
  closeMenuBtn.onclick = () => {
    closeSideMenu();
    overlay.classList.remove('open');
  };
  sideMenu.querySelectorAll('.side-item').forEach(btn => {
    btn.addEventListener('click', closeSideMenu, true);
  });
  overlay.addEventListener('click', closeSideMenu);
}

// === TOP RIGHT PROFILE BUTTON ===
const topProfileBtn = document.getElementById('topProfileBtn');
const sideProfileBtn = document.getElementById('openProfileBtn');

if (topProfileBtn && sideProfileBtn) {
  topProfileBtn.onclick = () => sideProfileBtn.click();
  const syncTopProfile = () => {
    topProfileBtn.textContent = sideProfileBtn.textContent;
  };
  syncTopProfile();
  new MutationObserver(syncTopProfile).observe(sideProfileBtn, {
    childList: true,
    characterData: true,
    subtree: true
  });
}

// === WISHLIST MODAL LOGIC ===
const wishModal = document.getElementById('wishModal');
const openWishBtn = document.getElementById('openWishBtn');
const closeWishBtn = document.getElementById('closeWishBtn');
const wishBadge = document.getElementById('wishBadge');

function updateWishBadge() {
  if (wishBadge) wishBadge.textContent = wishlist.length;
}

function renderWishlist() {
  const body = document.getElementById('wishListBody');
  if (!body) return;
  const items = products.filter(p => wishlist.includes(p.id));
  if (items.length === 0) {
    body.innerHTML = '<p style="color:var(--muted); text-align:center; padding:24px 0;">Your wishlist is empty. Tap ♥ on any item to save it here.</p>';
    return;
  }
  body.innerHTML = items.map(p => `
    <div style="background:var(--bg); padding:10px; border-radius:12px; border:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:10px;">
      <div style="display:flex; align-items:center; gap:10px; min-width:0; cursor:pointer;" onclick="openQuickView(${p.id})">
        <div style="width:46px; height:46px; border-radius:10px; background:${p.gradient}; display:flex; align-items:center; justify-content:center; overflow:hidden; flex-shrink:0; font-size:1.4rem;">
          ${p.image ? `<img src="${p.image}" alt="${p.name}" style="width:100%;height:100%;object-fit:cover;">` : p.emoji}
        </div>
        <div style="min-width:0;">
          <div style="font-weight:700; font-size:0.86rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</div>
          <div style="font-size:0.8rem; color:var(--accent-2); font-weight:700;">₹${p.price}</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
        <button class="add-btn" style="padding:6px 10px; font-size:0.75rem;" onclick="addToCart('${p.id}')">+ Cart</button>
        <button type="button" style="background:none; border:none; color:var(--danger); font-size:1rem; cursor:pointer; padding:4px;" onclick="removeFromWishlist(${p.id})">✕</button>
      </div>
    </div>
  `).join('');
}

window.removeFromWishlist = (id) => {
  wishlist = wishlist.filter(x => x !== id);
  localStorage.setItem('zerbaan_wish', JSON.stringify(wishlist));
  updateWishBadge();
  renderProducts();
  renderWishlist();
  showToast('Removed from wishlist');
};

const _origToggleWish = toggleWish;
toggleWish = function(id, e) {
  _origToggleWish(id, e);
  updateWishBadge();
  if (wishModal && wishModal.classList.contains('open')) renderWishlist();
};

const _origCloseAllModals = closeAllModals;
closeAllModals = function() {
  _origCloseAllModals();
  if (wishModal) wishModal.classList.remove('open');
};

if (openWishBtn && wishModal) {
  openWishBtn.onclick = () => {
    closeAllModals();
    renderWishlist();
    overlay.classList.add('open');
    wishModal.classList.add('open');
  };
  closeWishBtn.onclick = closeAllModals;
  overlay.addEventListener('click', () => wishModal.classList.remove('open'));
}
updateWishBadge();

document.addEventListener("click", (e) => {
  const el = e.target.closest("button, a, [data-track]");
  if (!el) return;
  const label = (el.dataset.track || el.innerText || el.getAttribute("aria-label") || el.id || "button").trim().slice(0, 60);
  const payload = JSON.stringify({ event: "click", label, path: location.pathname });
  if (navigator.sendBeacon) {
    navigator.sendBeacon("/api/track", new Blob([payload], { type: "application/json" }));
  } else {
    fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
  }
});

window.buyNow = function(id) {
  addToCart(id);
  const btn = document.getElementById("openCartBtn");
  if (btn) btn.click();
};
