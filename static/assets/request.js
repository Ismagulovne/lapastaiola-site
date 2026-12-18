// Request and order forms. With a Web3Forms access key (data-key, set in content/settings.json → forms)
// the message is emailed to the shop directly; without one, or if sending fails, the visitor's email app
// opens with the same message filled in. Field labels come from data-l-* attributes (page language).
(() => {
  const clean = v => String(v ?? "").replace(/\r/g, "").trim().slice(0, 4000);
  // Pieces are whole numbers; items sold by the pound (unit "lb") go in half-pound steps.
  const qtyOf = (v, unit) => {
    const x = Number(v), n = unit ? Math.round(x * 2) / 2 : Math.floor(x);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 99) : 0;
  };
  const priceOf = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const money = n => "$" + n.toFixed(2);

  // Pure: builds the email subject and text from labels (d), field values and chosen items.
  function buildMessage(d, values, items) {
    d = d || {}; values = values || {};
    const lines = [["name", d.lName], ["email", d.lEmail], ["phone", d.lPhone], ["date", d.lDate], ["guests", d.lGuests]]
      .filter(([k, label]) => label && clean(values[k])).map(([k, label]) => `${label}: ${clean(values[k]).slice(0, 300)}`);
    const chosen = (Array.isArray(items) ? items : []).map(i => ({ item: clean(i && i.item), price: priceOf(i && i.price), unit: i && i.unit === "lb" ? "lb" : "", qty: qtyOf(i && i.qty, i && i.unit === "lb") })).filter(i => i.item && i.qty);
    const total = chosen.reduce((t, i) => t + i.qty * i.price, 0);
    const order = chosen.length
      ? chosen.map(i => `${i.qty}${i.unit ? " " + i.unit : ""} × ${i.item}${i.price ? ` - ${money(i.qty * i.price)}` : ""}`).join("\n") + (total ? `\n${d.lTotal || "Total"}: ${money(total)}` : "")
      : "";
    const body = [lines.join("\n"), order, clean(values.message)].filter(Boolean).join("\n\n");
    const subject = `${clean(d.topic) || "Request"} ${clean(d.from) || "from"} ${clean(values.name).slice(0, 80)}`.trim();
    return { subject, body, count: chosen.length, total };
  }

  if (typeof module === "object" && module.exports) module.exports = { buildMessage, qtyOf, priceOf };
  if (typeof document === "undefined") return;

  const today = () => { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); };
  const itemsOf = form => [...form.querySelectorAll("input.qty")].map(q => ({ item: q.dataset.item, price: q.dataset.price, unit: q.dataset.unit, qty: q.value }));
  const mailtoOf = (d, m) => `mailto:${d.to}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

  async function send(d, m, values) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ access_key: d.key, subject: m.subject, from_name: `${d.site || "Website"} website`,
          name: clean(values.name), email: clean(values.email), replyto: clean(values.email), message: m.body, botcheck: false })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error("send failed");
    } finally { clearTimeout(timer); }
  }

  document.querySelectorAll("form.request").forEach(form => {
    const d = form.dataset, btn = form.querySelector("button[type=submit]"), status = form.querySelector(".form-status");
    const qtys = [...form.querySelectorAll("input.qty")], out = form.querySelector(".order-total output");
    const date = form.querySelector("input[type=date]");
    if (date) date.min = today();

    // Order form: at least one item and a running total. The custom validity also keeps analytics
    // from counting an empty order as a lead (tag.js counts only valid submits).
    const sync = () => {
      if (!qtys.length) return;
      const m = buildMessage(d, {}, itemsOf(form));
      qtys[0].setCustomValidity(m.count ? "" : (d.lNone || "Please choose at least one item."));
      if (out) out.value = "$" + m.total.toFixed(2);
    };
    if (qtys.length) {
      const pick = new URLSearchParams(location.search).get("item");
      const row = pick && qtys.find(q => q.dataset.handle === pick);
      if (row) { row.value = "1"; row.closest(".order-row")?.classList.add("picked"); }
      form.addEventListener("input", sync);
      form.addEventListener("reset", () => setTimeout(sync));
      sync();
    }

    const show = (text, kind) => {
      if (!status) return;
      status.hidden = false; status.className = "form-status" + (kind ? " " + kind : ""); status.textContent = text || "";
    };

    form.addEventListener("submit", async e => {
      e.preventDefault();
      sync();
      if (!form.reportValidity()) return;
      const f = new FormData(form);
      const values = Object.fromEntries(["name", "email", "phone", "date", "guests", "message"].map(k => [k, f.get(k)]));
      const m = buildMessage(d, values, itemsOf(form));
      if (!d.key) { window.location.href = mailtoOf(d, m); return; }
      if (f.get("botcheck")) { form.reset(); show(d.lSent, "ok"); return; } // only bots tick the hidden box
      if (btn) btn.disabled = true;
      show(d.lSending);
      try {
        await send(d, m, values);
        form.reset(); show(d.lSent, "ok");
      } catch {
        show((d.lFailed || "") + " ", "err");
        const a = document.createElement("a");
        a.href = mailtoOf(d, m); a.textContent = d.lFallback || d.to;
        if (status) status.appendChild(a);
      } finally { if (btn) btn.disabled = false; }
    });
  });
})();
