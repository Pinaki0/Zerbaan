(function () {
  let rzpVerified = false;

  function cleanModalUI() {
    const form = document.getElementById("payForm");
    if (!form) return;
    const utr = document.getElementById("upiUtr");
    if (utr) {
      utr.removeAttribute("required"); utr.removeAttribute("pattern"); utr.removeAttribute("minlength"); utr.removeAttribute("maxlength");
      if (utr.parentElement) utr.parentElement.style.display = "none";
    }
    const upiId = document.getElementById("upiIdLabel");
    if (upiId && upiId.parentElement) upiId.parentElement.style.display = "none";
    form.querySelectorAll("button, a").forEach(el => {
      if (el.id === "payNowBtn") return;
      if (/gpay|phonepe|paytm|upi|copy/i.test(el.textContent || "")) el.style.display = "none";
    });
    const btn = document.getElementById("payNowBtn");
    if (btn && btn.textContent.includes("UPI")) {
      btn.textContent = btn.textContent.replace(/Confirm UPI Payment/i, "Pay with Razorpay");
    }
  }
  const obs = new MutationObserver(cleanModalUI);
  window.addEventListener("load", () => {
    cleanModalUI();
    const modal = document.getElementById("payModal");
    if (modal) obs.observe(modal, { childList: true, subtree: true, attributes: true });
  });

  document.addEventListener("submit", async function (e) {
    if (e.target.id !== "payForm") return;
    if (rzpVerified) { rzpVerified = false; return; }
    e.preventDefault();
    e.stopImmediatePropagation();

    const amtText = (document.getElementById("upiAmtLabel")?.textContent || "0").replace(/[^\d.]/g, "");
    const amount = Number(amtText);
    if (!amount || amount <= 0) return alert("Invalid order amount.");

    try {
      const res = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount })
      });
      const data = await res.json();
      if (!res.ok || !data.orderId) throw new Error(data.error || "Could not start Razorpay");
      const rzp = new Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: "INR",
        name: "ZERBAAN",
        description: "Zerbaan Order Payment",
        order_id: data.orderId,
        prefill: {
          name: (typeof currentUser !== "undefined" && currentUser?.name) || "",
          email: (typeof currentUser !== "undefined" && currentUser?.email) || "",
          contact: (typeof currentUser !== "undefined" && currentUser?.phone) || ""
        },
        theme: { color: "#7c3aed" },
        handler: async function (response) { try {
          const vRes = await fetch("/api/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(response)
          });
          const vData = await vRes.json();
          if (!vData.verified) return alert("Payment verification failed!");
          const utr = document.getElementById("upiUtr");
          if (utr) utr.value = response.razorpay_payment_id;
          rzpVerified = true;
          const f = document.getElementById("payForm"); if (f) f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); } catch (err) { alert("Order save error: " + err.message); }
        }
      });
      rzp.open();
    } catch (err) {
      alert("Razorpay Error: " + err.message);
    }
  }, true);
})();
