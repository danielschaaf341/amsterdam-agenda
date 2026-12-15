"use strict";
/* Pilskaart – what does a vaasje cost, in every café in Amsterdam. Crowd-sourced, no accounts.
   Loaded on first use by app.js (after Leaflet + pils/config.js) and uses its globals: tr, EN, LOCALE, store, $.
   Cafés: site/pils/places.json (one-off OpenStreetMap seed, pils/fetch_places.py) + cafés added by visitors.
   Prices: Supabase (pils/schema.sql) – anyone may add, nobody may change or delete; the owner hides rows afterwards.
   Everything visitors typed is shown with textContent only. */
(function () {
  const CFG = window.PILS_CONFIG || {};
  const API = (CFG.api || "").replace(/\/$/, "");
  const ONLINE = Boolean(API);
  const CENTER = [52.3702, 4.8952];
  const SIZES = { vaasje: 250, fluitje: 200 };              // ml; no pint (always cheaper per ml, user wish Dec 2026)
  const SIZE_LABEL = { vaasje: tr("Vaasje"), fluitje: tr("Fluitje") };
  const BUCKETS = [12, 14, 16, 18];                         // €/l: vaasje € 3,00 · 3,50 · 4,00 · 4,50
  const NEAR_M = 1200;

  let map = null, priced = null, dots = null, meMarker = null, pickMarker = null;
  let places = new Map();          // id -> {id, name, lat, lng, user?}
  let prices = new Map();          // id -> {vaasje?:{price,n,last}, fluitje?:…, hh: {vaasje?…}}
  let loaded = null, lastFetch = 0, me = null, addMode = false;
  let mode = store.get("pilsMode", "map");                  // map | list
  let sort = store.get("pilsSort", "vaasje");                // vaasje | liter
  let query = "";

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.filter((k) => k != null && k !== false));
    return n;
  };
  const eur = (x) => "€ " + Number(x).toFixed(2).replace(".", ",");
  const perL = (x, size) => x / SIZES[size] * 1000;
  const fmtDate = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
  const ago = (iso) => {
    const d = Math.floor((Date.now() - new Date(iso)) / 864e5);
    return d <= 0 ? tr("vandaag") : d === 1 ? tr("gisteren") : fmtDate.format(new Date(iso));
  };
  const dist = (a, b) => {                                  // metres, good enough inside one city
    const k = Math.PI / 180, x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k;
    return Math.round(Math.sqrt(x * x + y * y) * 6371000);
  };
  const fmtDist = (m) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;

  // ------------------------------------------------------------ data
  function headers(extra = {}) {
    const h = { ...extra };
    if (CFG.key) { h.apikey = CFG.key; h.Authorization = "Bearer " + CFG.key; }
    return h;
  }
  async function api(path) {
    const res = await fetch(API + path, { headers: headers(), cache: "no-store" });
    if (!res.ok) throw new Error(res.status + " " + path);
    return res.json();
  }
  function addPrices(rows) {
    for (const r of rows) {
      if (!SIZES[r.size]) continue;
      const p = prices.get(r.place_id) || { hh: {} };
      (r.happy_hour ? p.hh : p)[r.size] = { price: Number(r.price), n: r.n, last: r.last_at };
      prices.set(r.place_id, p);
    }
  }
  async function load(force = false) {
    if (loaded && !force && Date.now() - lastFetch < 60e3) return loaded;
    loaded = (async () => {
      if (!places.size) {
        const seed = await (await fetch("pils/places.json", { cache: "no-cache" })).json();
        for (const p of seed.places) places.set(p.id, p);
      }
      if (ONLINE) {
        const [extra, rows] = await Promise.all([
          api("/pils_places?select=id,name,lat,lng").catch(() => []),
          api("/pils_prices?select=place_id,size,happy_hour,price,n,last_at"),
        ]);
        for (const p of extra) places.set(p.id, { ...p, user: true });
        prices = new Map(); addPrices(rows);
      }
      lastFetch = Date.now();
    })();
    loaded.catch(() => { loaded = null; });
    return loaded;
  }
  async function refreshPlace(id) {
    const rows = await api(`/pils_prices?place_id=eq.${encodeURIComponent(id)}&select=place_id,size,happy_hour,price,n,last_at`);
    prices.delete(id); addPrices(rows);
  }
  async function post(table, body) {
    const res = await fetch(API + "/" + table, {
      method: "POST", body: JSON.stringify(body),
      headers: headers({ "Content-Type": "application/json", Prefer: "return=minimal" }),
    });
    if (res.ok) return;
    let msg = "";
    try { msg = (await res.json()).message || ""; } catch { /* not json */ }
    throw new Error(/rate_limit/.test(msg) ? "rate" : /duplicate/.test(msg) ? "dup" : /check constraint/.test(msg) ? "check" : "net");
  }
  const ERR = {
    rate: "Even rustig aan: te veel meldingen vanaf dit netwerk. Probeer het over een uur nog eens.",
    dup: "Deze prijs heb je net al gemeld.",
    check: "Die prijs kan niet kloppen (tussen € 1 en € 15).",
    net: "Opslaan lukte niet. Probeer het later opnieuw.",
  };

  // what one café scores in the current sort: vaasje price, or the cheapest €/l of the sizes we know
  function score(id) {
    const p = prices.get(id);
    if (!p) return null;
    if (sort === "vaasje") return p.vaasje ? { value: p.vaasje.price, label: eur(p.vaasje.price), liter: perL(p.vaasje.price, "vaasje"), size: "vaasje" } : null;
    let best = null;
    for (const s of Object.keys(SIZES)) if (p[s]) {
      const l = perL(p[s].price, s);
      if (!best || l < best.value) best = { value: l, label: `${eur(l).replace(",00", "")}/l`, liter: l, size: s };
    }
    return best;
  }
  const bucket = (liter) => BUCKETS.filter((b) => liter >= b).length;    // 0 cheap … 4 dear

  // ------------------------------------------------------------ map
  const isDark = () => /dark/.test(getComputedStyle(document.documentElement).colorScheme || "");
  function initMap() {
    const box = $("#pils-map");
    box.replaceChildren();
    box.classList.toggle("dark", isDark());
    map = L.map(box, { zoomControl: true, tap: true }).setView(CENTER, 14);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' + (EN ? " contributors" : "-bijdragers"),
    }).addTo(map);
    const canvas = L.canvas({ padding: 0.3 });
    dots = L.layerGroup().addTo(map);
    priced = L.layerGroup().addTo(map);
    dots.options.renderer = canvas;
    map.on("click", (e) => { if (addMode) pickSpot(e.latlng); });
    map.on("contextmenu", (e) => pickSpot(e.latlng));                     // long press on phones
    map.on("zoomend", () => box.classList.toggle("far", map.getZoom() < 14));
    box.classList.toggle("far", map.getZoom() < 14);
    window.addEventListener("resize", () => map && map.invalidateSize());
  }
  function drawMarkers() {
    if (!map) return;
    dots.clearLayers(); priced.clearLayers();
    const q = query.toLowerCase();
    for (const p of places.values()) {
      if (q && !p.name.toLowerCase().includes(q)) continue;
      const s = score(p.id);
      if (!s) {
        L.circleMarker([p.lat, p.lng], { renderer: dots.options.renderer, radius: 5, weight: 1.5, color: "#fff",
          fillColor: "#8a847a", fillOpacity: 0.9 }).on("click", () => openPlace(p.id)).addTo(dots);
        continue;
      }
      const icon = L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0],
        html: `<span class="pm b${bucket(s.liter)}">${s.label}</span>` });          // label is our own number, not user text
      L.marker([p.lat, p.lng], { icon, title: p.name, riseOnHover: true, zIndexOffset: 1000 - Math.round(s.liter * 10) })
        .on("click", () => openPlace(p.id)).addTo(priced);
    }
  }

  // ------------------------------------------------------------ list
  function rows() {
    const q = query.toLowerCase();
    let out = [...places.values()].filter((p) => !q || p.name.toLowerCase().includes(q))
      .map((p) => ({ p, s: score(p.id), d: me ? dist(me, p) : null }));
    if (!q) out = out.filter((r) => r.s);
    if (me && !q) {
      let near = out.filter((r) => r.d <= NEAR_M);
      if (near.length < 5) near = out.filter((r) => r.d <= NEAR_M * 2);
      out = near;
    }
    return out.sort((a, b) => (a.s ? a.s.value : 1e9) - (b.s ? b.s.value : 1e9) || (a.d ?? 0) - (b.d ?? 0)
      || a.p.name.localeCompare(b.p.name, LOCALE));
  }
  function drawList() {
    const box = $("#pils-list");
    const list = rows();
    box.replaceChildren();
    const head = me && !query ? (EN ? `Cheapest within ${fmtDist(list.length && list.at(-1).d > NEAR_M ? NEAR_M * 2 : NEAR_M)}`
      : `Goedkoopst binnen ${fmtDist(list.length && list.at(-1).d > NEAR_M ? NEAR_M * 2 : NEAR_M)}`)
      : tr(sort === "liter" ? "Goedkoopst per liter" : "Goedkoopste vaasje");
    box.append(el("h2", { class: "pl-head", text: head }));
    if (!list.length) {
      box.append(el("p", { class: "pils-empty", text: tr(query ? "Geen café gevonden." :
        ONLINE ? "Nog geen prijzen hier. Tik op een café op de kaart en voeg de eerste toe." : "Nog geen prijzen.") }));
      return;
    }
    list.slice(0, 200).forEach((r, i) => {
      const p = prices.get(r.p.id) || {};
      const sizeTxt = r.s ? (sort === "liter" ? `${SIZE_LABEL[r.s.size]} ${eur(p[r.s.size].price)}` : SIZE_LABEL.vaasje) : tr("nog geen prijs");
      const meta = [sizeTxt, r.s && p[r.s.size] ? ago(p[r.s.size].last) : null, r.d != null ? fmtDist(r.d) : null].filter(Boolean).join(" · ");
      box.append(el("button", { class: "pl-row", type: "button", onclick: () => openPlace(r.p.id) },
        el("span", { class: "pl-rank", text: r.s ? String(i + 1) : "" }),
        el("span", { class: "pl-main" }, el("b", { text: r.p.name }), el("small", { text: meta })),
        r.s ? el("span", { class: `pl-price b${bucket(r.s.liter)}`, text: r.s.label }) : null));
    });
  }

  // ------------------------------------------------------------ café sheet
  function closeSheet() { $("#pils-sheet").hidden = true; if (pickMarker) { pickMarker.remove(); pickMarker = null; } }
  function sheet(...kids) {
    const s = $("#pils-sheet");
    s.replaceChildren(el("button", { class: "ms-close", type: "button", "aria-label": tr("Sluiten"), text: "×", onclick: closeSheet }), ...kids);
    s.hidden = false;
    s.scrollTop = 0;
  }
  function mapsLink(p) {
    const ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
    return ios ? `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.lat},${p.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  }
  function priceRows(p, id) {
    const out = [];
    for (const [hh, set] of [[false, p], [true, p.hh || {}]]) for (const s of Object.keys(SIZES)) {
      const v = set[s];
      if (!v) continue;
      const n = v.n === 1 ? tr("1 melding") : `${v.n} ${tr("meldingen")}`;
      out.push(el("div", { class: "ps-row" + (hh ? " hh" : "") },
        el("span", { class: "ps-size", text: (hh ? tr("Happy hour") + " · " : "") + SIZE_LABEL[s] }),
        el("b", { class: "ps-price", text: eur(v.price) }),
        el("small", { text: `${n} · ${tr("laatst")} ${ago(v.last)} · ${eur(perL(v.price, s)).replace(",00", "")}/l` }),
        ONLINE && !hh ? el("button", { class: "ps-ok", type: "button", text: tr("Klopt nog"),
          onclick: (e) => submit(id, { size: s, price: v.price, happy_hour: false, confirm: true }, e.currentTarget) }) : null));
    }
    return out;
  }
  async function openPlace(id) {
    const p = places.get(id);
    if (!p) return;
    if (map) map.panTo([p.lat, p.lng], { animate: true });
    const pr = prices.get(id) || {};
    const rowsEl = priceRows(pr, id);
    const recent = el("div", { class: "ps-recent" });
    sheet(
      el("h2", { class: "ps-title", text: p.name }),
      el("p", { class: "ps-sub" },
        el("span", { text: p.user ? tr("Toegevoegd door een bezoeker") : "OpenStreetMap" }),
        document.createTextNode(" · "),
        el("a", { href: mapsLink(p), target: "_blank", rel: "noopener", text: tr("Route") })),
      rowsEl.length ? el("div", { class: "ps-prices" }, ...rowsEl)
        : el("p", { class: "ps-none", text: tr("Nog geen prijs. Weet jij wat een vaasje hier kost?") }),
      ONLINE ? form(id) : el("p", { class: "ps-none", text: tr("Prijzen toevoegen kan binnenkort.") }),
      recent);
    if (ONLINE) {
      try {
        const list = await api(`/pils_recent?place_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=6`);
        if (list.length) recent.append(el("h3", { text: tr("Laatste meldingen") }), ...list.map((r) => el("p", {
          text: [eur(r.price), SIZE_LABEL[r.size] || r.size, r.happy_hour ? tr("happy hour") : null, r.brand,
            r.confirm ? tr("bevestigd") : null, ago(r.created_at)].filter(Boolean).join(" · ") })));
      } catch { /* sheet still works without the history */ }
    }
  }
  function form(id) {
    let size = store.get("pilsSize", "vaasje");
    const chips = el("div", { class: "pf-sizes", role: "radiogroup", "aria-label": tr("Maat") },
      ...Object.keys(SIZES).map((s) => el("button", { type: "button", role: "radio", "data-size": s,
        "aria-checked": String(s === size), text: `${SIZE_LABEL[s]} ${SIZES[s] / 10} cl`,
        onclick: (e) => { size = s; store.set("pilsSize", s);
          chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.size === s))); } })));
    const price = el("input", { class: "pf-price", type: "text", inputmode: "decimal", placeholder: "3,60",
      "aria-label": tr("Prijs in euro"), autocomplete: "off", maxlength: "6" });
    const hh = el("input", { type: "checkbox" });
    const brand = el("input", { class: "pf-brand", type: "text", maxlength: "30", placeholder: tr("Merk (optioneel)"), autocomplete: "off" });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const btn = el("button", { class: "pf-go", type: "submit", text: tr("Prijs toevoegen") });
    const f = el("form", { class: "pils-form", onsubmit: (e) => {
      e.preventDefault();
      const v = Number(price.value.replace(/[€\s]/g, "").replace(",", "."));
      if (!(v >= 1 && v <= 15)) { msg.textContent = tr(ERR.check); price.focus(); return; }
      submit(id, { size, price: Math.round(v * 100) / 100, happy_hour: hh.checked, brand: brand.value.trim() || null }, btn, msg);
    } },
      el("h3", { text: tr("Wat kost het hier?") }), chips,
      el("div", { class: "pf-line" }, el("span", { class: "pf-euro", text: "€" }), price, btn),
      el("label", { class: "pf-hh" }, hh, document.createTextNode(" " + tr("Happy hour-prijs"))),
      brand, msg);
    return f;
  }
  async function submit(id, body, btn, msg) {
    if (btn.disabled) return;
    btn.disabled = true;
    const say = (t) => { if (msg) msg.textContent = t; else btn.textContent = t; };
    try {
      await post("reports", { place_id: id, ...body });
      say(tr(body.confirm ? "Bedankt, bevestigd" : "Bedankt, opgeslagen"));
      await refreshPlace(id).catch(() => {});
      drawMarkers(); if (mode === "list") drawList();
      setTimeout(() => openPlace(id), 900);
    } catch (e) {
      say(tr(ERR[e.message] || ERR.net));
      btn.disabled = false;
    }
  }

  // ------------------------------------------------------------ add a café that is missing
  function setAddMode(on) {
    addMode = on;
    $("#pils-add").setAttribute("aria-pressed", String(on));
    $("#pils-note").textContent = on ? tr("Tik op de kaart waar het café zit.") : "";
    $("#pils-note").hidden = !on;
    if (on && mode !== "map") setMode("map");
  }
  function pickSpot(ll) {
    if (!ONLINE) return;
    setAddMode(false);
    if (pickMarker) pickMarker.remove();
    pickMarker = L.circleMarker(ll, { radius: 9, color: "#b8432c", weight: 3, fillOpacity: 0.2 }).addTo(map);
    const name = el("input", { class: "pf-brand", type: "text", maxlength: "60", placeholder: tr("Naam van het café"), required: true });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const btn = el("button", { class: "pf-go", type: "submit", text: tr("Café toevoegen") });
    sheet(el("h2", { class: "ps-title", text: tr("Nieuw café") }),
      el("p", { class: "ps-sub", text: tr("Op de plek van de rode cirkel. Staat hij er al? Zoek eerst even op naam.") }),
      el("form", { class: "pils-form", onsubmit: async (e) => {
        e.preventDefault();
        const n = name.value.trim();
        if (n.length < 2) { name.focus(); return; }
        const id = "u-" + (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)),
          (b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0")).join(""));
        btn.disabled = true;
        try {
          await post("places", { id, name: n, lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) });
          places.set(id, { id, name: n, lat: ll.lat, lng: ll.lng, user: true });
          if (pickMarker) { pickMarker.remove(); pickMarker = null; }
          drawMarkers(); openPlace(id);
        } catch (err) {
          msg.textContent = tr(err.message === "check" ? "Dat ligt buiten Amsterdam of de naam is te kort." : ERR[err.message] || ERR.net);
          btn.disabled = false;
        }
      } }, name, btn, msg));
    setTimeout(() => name.focus(), 50);
  }

  // ------------------------------------------------------------ toolbar
  function setMode(m) {
    mode = m; store.set("pilsMode", m);
    document.querySelectorAll("#pils-mode button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === m)));
    $("#pils-map").hidden = m !== "map";
    $("#pils-list").hidden = m !== "list";
    if (m === "map" && map) requestAnimationFrame(() => map.invalidateSize());
    if (m === "list") drawList();
  }
  function setSort(s) {
    sort = s; store.set("pilsSort", s);
    document.querySelectorAll("#pils-sort button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.sort === s)));
    drawMarkers(); if (mode === "list") drawList();
  }
  function locate() {
    const btn = $("#pils-near");
    if (!("geolocation" in navigator)) { btn.textContent = tr("Locatie niet beschikbaar"); return; }
    btn.setAttribute("aria-busy", "true");
    navigator.geolocation.getCurrentPosition((pos) => {
      btn.removeAttribute("aria-busy");
      me = { lat: pos.coords.latitude, lng: pos.coords.longitude };       // stays in this page, never sent anywhere
      btn.setAttribute("aria-pressed", "true");
      if (meMarker) meMarker.remove();
      if (map) {
        meMarker = L.circleMarker([me.lat, me.lng], { radius: 7, color: "#fff", weight: 2, fillColor: "#2563eb", fillOpacity: 1 }).addTo(map);
        map.setView([me.lat, me.lng], 15);
      }
      setMode("list");
    }, () => { btn.removeAttribute("aria-busy"); btn.textContent = tr("Locatie geweigerd"); }, { enableHighAccuracy: true, timeout: 10000 });
  }
  let bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    $("#pils-mode").addEventListener("click", (e) => { const m = e.target.closest("button")?.dataset.mode; if (m) setMode(m); });
    $("#pils-sort").addEventListener("click", (e) => { const s = e.target.closest("button")?.dataset.sort; if (s) setSort(s); });
    $("#pils-near").addEventListener("click", () => {
      if (me) { me = null; $("#pils-near").setAttribute("aria-pressed", "false"); if (meMarker) { meMarker.remove(); meMarker = null; } drawList(); return; }
      locate();
    });
    $("#pils-add").addEventListener("click", () => setAddMode(!addMode));
    $("#pils-search").addEventListener("input", (e) => {
      query = e.target.value.trim();
      drawMarkers(); if (mode === "list") drawList();
      if (query && mode === "map") {
        const hits = [...places.values()].filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
        if (hits.length && hits.length < 40) map.fitBounds(hits.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 16 });
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeSheet(); setAddMode(false); } });
    $("#pils-add").hidden = !ONLINE;
  }

  async function render() {
    bind();
    setSort(sort);
    try { await load(); } catch (e) {
      console.error(e);
      $("#pils-note").hidden = false;
      $("#pils-note").textContent = tr("Kon de prijzen niet laden. Probeer het later opnieuw.");
    }
    if (!map) initMap();
    setMode(mode);
    drawMarkers();
    if (mode === "list") drawList();
    requestAnimationFrame(() => map.invalidateSize());
  }

  window.PilsMap = { render };
})();
