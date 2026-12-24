(function () {
  let cachedProducts = [];
  async function loadProducts() {
    try {
      const r = await fetch("/api/products?t=" + Date.now(), { cache: "no-store" });
      const d = await r.json();
      cachedProducts = Array.isArray(d) ? d : (d.products || []);
    } catch (_) {}
  }
  loadProducts();

  function getReviews(id) {
    try { return JSON.parse(localStorage.getItem("zb_rev_" + id) || "[]"); }
    catch (_) { return []; }
  }
  function saveReview(id, rev) {
    const list = getReviews(id);
    list.unshift(rev);
    localStorage.setItem("zb_rev_" + id, JSON.stringify(list));
  }
  function openFlipkartView(p) {
    const old = document.getElementById("fkProductModal");
    if (old) old.remove();

    const price = Number(p.price) || 0;
    const oldPrice = Number(p.oldPrice) || Math.round(price * 1.25);
    const off = oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
    const sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes : ["S", "M", "L", "XL"];
    let selectedSize = sizes[0];
    const imgs = Array.isArray(p.images) && p.images.length ? p.images : ((p.image || p.imageUrl) ? [p.image || p.imageUrl] : []);
    const img = imgs[0] || "";

    const modal = document.createElement("div");
    modal.id = "fkProductModal";
    modal.style.cssText = "position:fixed;inset:0;z-index:9999;background:#0b0f19;color:#f8fafc;overflow-y:auto;padding-bottom:76px;font-family:inherit;";

    let html = `
      <div style="position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:12px;padding:12px 16px;background:rgba(11,15,25,0.95);border-bottom:1px solid #1e293b;">
        <button id="fkBackBtn" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;">←</button>
        <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.name || p.title || "Product"}</div>
      </div>
      <div style="background:#111827;text-align:center;padding:16px;">
        ${img ? `<img src="${img}" id="fkMainImg" style="width:100%;max-height:360px;object-fit:contain;border-radius:12px;">` : `<div style="height:240px;display:flex;align-items:center;justify-content:center;font-size:48px;">🛍️</div>`}
      <div id="fkGallery" style="display:flex;gap:8px;justify-content:center;margin-top:10px;overflow-x:auto;"></div></div>
      <div style="padding:16px;">
        <div style="font-size:12px;color:#94a3b8;text-transform:uppercase;">${p.category || "Zerbaan"} • ${p.badge || "New"}</div>
        <h2 style="margin:6px 0 8px;font-size:20px;">${p.name || p.title || "Product"}</h2>
        <div style="display:inline-flex;align-items:center;gap:6px;background:#16a34a;color:#fff;padding:3px 8px;border-radius:6px;font-size:13px;font-weight:600;">★ ${p.rating || 4.8}</div>
        <div style="margin:14px 0;display:flex;align-items:baseline;gap:10px;">
          <span style="font-size:24px;font-weight:700;">₹${price}</span>
          <span style="color:#64748b;text-decoration:line-through;font-size:15px;">₹${oldPrice}</span>
          ${off ? `<span style="color:#22c55e;font-weight:600;font-size:15px;">${off}% off</span>` : ""}
        </div>
        <div style="margin:16px 0;">
          <div style="font-size:13px;color:#cbd5e1;margin-bottom:8px;">Select Size</div>
          <div id="fkSizes" style="display:flex;gap:8px;flex-wrap:wrap;">
            ${sizes.map((s, i) => `<button type="button" data-size="${s}" style="padding:8px 14px;border-radius:8px;border:1px solid ${i === 0 ? "#38bdf8" : "#334155"};background:${i === 0 ? "#0c4a6e" : "#1e293b"};color:#fff;">${s}</button>`).join("")}
          </div>
        </div>`;
    html += `
        <div style="border-top:1px solid #1e293b;padding-top:14px;margin-top:14px;">
          <h3 style="margin:0 0 8px;font-size:16px;">Product Details</h3>
          <p style="margin:0;color:#cbd5e1;font-size:14px;line-height:1.5;">${p.desc || p.description || "Premium quality product curated by Zerbaan."}</p>
          <ul style="margin:10px 0 0;padding-left:18px;color:#94a3b8;font-size:13px;line-height:1.7;">
            <li>In Stock: ${p.stock ?? 10} units</li>
            <li>Direct UPI & Cash on Delivery available</li>
            <li>7-day easy replacement</li>
          </ul>
        </div>
        <div style="border-top:1px solid #1e293b;padding-top:14px;margin-top:16px;">
          <h3 style="margin:0 0 10px;font-size:16px;">Ratings & Reviews</h3>
          <div id="fkReviewList"></div>
          <form id="fkReviewForm" style="margin-top:12px;display:flex;flex-direction:column;gap:8px;">
            <input id="fkRevName" placeholder="Your name" required style="padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
            <select id="fkRevStars" style="padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
              <option value="5">★★★★★ (5)</option>
              <option value="4">★★★★☆ (4)</option>
              <option value="3">★★★☆☆ (3)</option>
            </select>
            <textarea id="fkRevText" placeholder="Write a review..." rows="2" required style="padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;"></textarea>
            <button type="submit" style="padding:10px;border:none;border-radius:8px;background:#38bdf8;color:#0f172a;font-weight:700;">Post Review</button>
          </form>
        </div>
      </div>
      <div style="position:fixed;bottom:0;left:0;right:0;display:flex;gap:8px;padding:10px 14px;background:#0f172a;border-top:1px solid #1e293b;">
        <button id="fkAddBtn" style="flex:1;padding:13px;border:1px solid #475569;border-radius:10px;background:#1e293b;color:#fff;font-weight:700;">Add to Cart</button>
        <button id="fkBuyBtn" style="flex:1;padding:13px;border:none;border-radius:10px;background:#f59e0b;color:#0f172a;font-weight:700;">Buy Now</button>
      </div>`;
    modal.innerHTML = html;
    document.body.appendChild(modal);
    function renderReviews() {
      const box = modal.querySelector("#fkReviewList");
      const revs = getReviews(p.id);
      box.innerHTML = revs.length ? revs.map(r => `
        <div style="background:#111827;padding:10px;border-radius:8px;margin-bottom:8px;border:1px solid #1e293b;">
          <div style="font-size:13px;font-weight:600;">${r.name} <span style="color:#22c55e;">★ ${r.stars}</span></div>
          <div style="font-size:13px;color:#cbd5e1;margin-top:4px;">${r.text}</div>
        </div>`).join("") : `<div style="color:#64748b;font-size:13px;">No reviews yet. Be the first!</div>`;
    }
    renderReviews();

    modal.querySelector("#fkBackBtn").onclick = () => modal.remove();
    // fkGalleryInit
    const gal = modal.querySelector("#fkGallery");
    if (gal && imgs.length > 1) {
      imgs.forEach((u, i) => {
        const th = document.createElement("img");
        th.src = u;
        th.style.cssText = "width:58px;height:58px;object-fit:cover;border-radius:8px;cursor:pointer;border:2px solid " + (i === 0 ? "#38bdf8" : "#334155");
        th.onclick = () => {
          const main = modal.querySelector("#fkMainImg");
          if (main) main.src = u;
          gal.querySelectorAll("img").forEach(x => x.style.borderColor = "#334155");
          th.style.borderColor = "#38bdf8";
        };
        gal.appendChild(th);
      });
    }

    modal.querySelector("#fkSizes").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-size]");
      if (!btn) return;
      selectedSize = btn.dataset.size;
      modal.querySelectorAll("#fkSizes button").forEach(b => { b.style.borderColor = "#334155"; b.style.background = "#1e293b"; });
      btn.style.borderColor = "#38bdf8"; btn.style.background = "#0c4a6e";
    });
    modal.querySelector("#fkReviewForm").onsubmit = (e) => {
      e.preventDefault();
      saveReview(p.id, { name: modal.querySelector("#fkRevName").value.trim(), stars: modal.querySelector("#fkRevStars").value, text: modal.querySelector("#fkRevText").value.trim() });
      e.target.reset(); renderReviews();
    };
    modal.querySelector("#fkAddBtn").onclick = () => { if (typeof addToCart === "function") addToCart(String(p.id), selectedSize); modal.remove(); };
    modal.querySelector("#fkBuyBtn").onclick = () => { if (typeof addToCart === "function") addToCart(String(p.id), selectedSize); modal.remove(); const c = document.getElementById("openCartBtn"); if (c) c.click(); };
  }

  document.addEventListener("click", async (e) => {
    const grid = document.getElementById("productGrid");
    if (!grid || !grid.contains(e.target) || e.target.closest("button")) return;
    const card = e.target.closest("#productGrid > *");
    if (!card) return;
    if (!cachedProducts.length) await loadProducts();
    const match = card.innerHTML.match(/addToCart\(['"]([^'"]+)['"]\)/);
    const prod = cachedProducts.find(x => String(x.id) === String(match && match[1])) || cachedProducts[0];
    if (prod) openFlipkartView(prod);
  });
})();
