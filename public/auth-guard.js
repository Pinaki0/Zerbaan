(function () {
  function isLoggedIn() {
    return typeof currentUser !== "undefined" && Boolean(currentUser);
  }

  function openLoginPopup() {
    const fk = document.getElementById("fkProductModal");
    if (fk) fk.remove();
    if (typeof showToast === "function") showToast("Please login first!");
    const loginBtn =
      document.getElementById("authBtn") ||
      document.getElementById("loginBtn") ||
      document.getElementById("openAuthBtn") ||
      Array.from(document.querySelectorAll("button")).find(b => /\blogin\b/i.test(b.textContent || ""));
    if (loginBtn) loginBtn.click();
    else alert("Please login first!");
  }

  document.addEventListener("click", function (e) {
    if (isLoggedIn()) return;
    const btn = e.target.closest("button");
    if (!btn) return;

    const id = btn.id || "";
    const oc = btn.getAttribute("onclick") || "";
    const txt = (btn.textContent || "").trim().toLowerCase();
    const cls = String(btn.className || "").toLowerCase();

    const isTopCartOrWish =
      Boolean(btn.querySelector("#cartBadge, #wishBadge")) ||
      /cart|wish/i.test(id);

    const isProtected =
      isTopCartOrWish ||
      id === "fkAddBtn" ||
      id === "fkBuyBtn" ||
      /addToCart|buyNow|toggleWish|wish|cart/i.test(oc) ||
      /add to cart|buy now/.test(txt) ||
      (btn.closest("#productGrid") && (cls.includes("wish") || ["♡", "♥", "❤", "🤍", "❤️"].includes(txt)));

    if (isProtected) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      openLoginPopup();
    }
  }, true);
})();
