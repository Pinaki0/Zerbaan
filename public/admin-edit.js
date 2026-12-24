(function () {
  async function openEditModal(id) {
    const data = await api("/api/admin/products");
    const p = (data.products || []).find(x => String(x.id) === String(id));
    if (!p) return alert("Product not found");

    const old = document.getElementById("zbEditModal");
    if (old) old.remove();

    const m = document.createElement("div");
    m.id = "zbEditModal";
    m.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.8);display:flex;align-items:center;justify-content:center;padding:14px;";
    m.innerHTML = `
      <div style="background:#0f172a;color:#f8fafc;width:100%;max-width:420px;border-radius:14px;padding:16px;border:1px solid #334155;max-height:90vh;overflow-y:auto;">
        <h3 style="margin:0 0 12px;">Edit Product</h3>
        <input id="edTitle" value="${(p.title || "").replace(/"/g, "&quot;")}" placeholder="Title" style="width:100%;margin-bottom:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
        <input id="edPrice" type="number" value="${p.price ?? ""}" placeholder="Price" style="width:100%;margin-bottom:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
        <input id="edCat" value="${(p.category || "").replace(/"/g, "&quot;")}" placeholder="Category" style="width:100%;margin-bottom:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
        <input id="edSizes" value="${Array.isArray(p.sizes) ? p.sizes.join(", ") : ""}" placeholder="S, M, L, XL" style="width:100%;margin-bottom:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
        <input id="edStock" type="number" value="${p.stock ?? 10}" placeholder="Stock" style="width:100%;margin-bottom:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">
        <textarea id="edDesc" rows="3" placeholder="Description..." style="width:100%;margin-bottom:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;">${p.description || ""}</textarea>
        <div id="edThumbs" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;"></div>
        <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">+ Add More Pictures (select 1 or more)</label>
        <input id="edImg" type="file" accept="image/*" multiple style="width:100%;margin-bottom:12px;color:#cbd5e1;">
        <div style="display:flex;gap:8px;">
          <button id="edSave" style="flex:1;padding:10px;border:none;border-radius:8px;background:#38bdf8;color:#0f172a;font-weight:700;">Update</button>
          <button id="edCancel" style="flex:1;padding:10px;border:1px solid #475569;border-radius:8px;background:#1e293b;color:#fff;">Cancel</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    let keepImgs = Array.isArray(p.images) && p.images.length ? [...p.images] : (p.imageUrl ? [p.imageUrl] : []);
    function drawThumbs() {
      const box = m.querySelector("#edThumbs");
      box.innerHTML = keepImgs.map((u, idx) => `<div style="position:relative;"><img src="${u}" style="width:54px;height:54px;object-fit:cover;border-radius:6px;border:1px solid #334155;"><button type="button" data-rm="${idx}" style="position:absolute;top:-5px;right:-5px;width:18px;height:18px;border:none;border-radius:50%;background:#ef4444;color:#fff;font-size:11px;line-height:1;">×</button></div>`).join("");
      box.querySelectorAll("button[data-rm]").forEach(b => b.onclick = () => { keepImgs.splice(Number(b.dataset.rm), 1); drawThumbs(); });
    }
    drawThumbs();
    m.querySelector("#edCancel").onclick = () => m.remove();
    m.querySelector("#edSave").onclick = async () => {
      const btn = m.querySelector("#edSave");
      btn.disabled = true; btn.textContent = "Saving...";
      const files = Array.from(m.querySelector("#edImg").files || []);
      const imagesData = await Promise.all(files.map(f => new Promise(res => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.readAsDataURL(f);
      })));
      await api("/api/admin/products/" + id, {
        method: "PUT",
        body: JSON.stringify({
          title: m.querySelector("#edTitle").value,
          price: m.querySelector("#edPrice").value,
          category: m.querySelector("#edCat").value,
          sizes: m.querySelector("#edSizes").value,
          stock: m.querySelector("#edStock").value,
          description: m.querySelector("#edDesc").value,
          existingImages: keepImgs,
          imagesData
        })
      });
      m.remove();
      if (typeof loadProducts === "function") loadProducts();
    };
  }

  function addEditButtons() {
    const box = document.getElementById("productsList");
    if (!box) return;
    box.querySelectorAll("button").forEach(delBtn => {
      const oc = delBtn.getAttribute("onclick") || "";
      const match = oc.match(/['"]([^'"]+)['"]/);
      if (!match || delBtn.previousElementSibling?.classList.contains("zb-edit-btn")) return;
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "zb-edit-btn";
      editBtn.textContent = "Edit";
      editBtn.style.cssText = "margin-right:6px;padding:6px 10px;border:none;border-radius:8px;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;";
      editBtn.onclick = () => openEditModal(match[1]);
      delBtn.parentNode.insertBefore(editBtn, delBtn);
    });
  }

  const obs = new MutationObserver(addEditButtons);
  window.addEventListener("load", () => {
    const box = document.getElementById("productsList");
    if (box) obs.observe(box, { childList: true, subtree: true });
    addEditButtons();
  });
})();
