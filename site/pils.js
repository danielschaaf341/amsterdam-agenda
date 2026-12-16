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
  // the map stays on Amsterdam (all cafés lie within 52.29–52.42 N, 4.79–5.04 E) plus a margin (user wish Dec 2026)
  const BOUNDS = [[52.26, 4.70], [52.45, 5.12]];
  const SIZES = { vaasje: 250, fluitje: 200 };              // ml; no pint (always cheaper per ml, user wish Dec 2026)
  const SIZE_LABEL = { vaasje: tr("Vaasje"), fluitje: tr("Fluitje") };
  const BUCKETS = [12, 14, 16, 18];                         // €/l: vaasje € 3,00 · 3,50 · 4,00 · 4,50

  let map = null, priced = null, dots = null, pickMarker = null, selMarker = null, meMarker = null, flashId = null;
  const OLD_DAYS = 365;                                      // a price older than a year is shown faded (user wish Dec 2026)
  const isOld = (iso) => iso && Date.now() - new Date(iso) > OLD_DAYS * 864e5;
  const fmtMonth = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" });
  let places = new Map();          // id -> {id, name, lat, lng, user?}
  let prices = new Map();          // id -> {vaasje?:{price,n,last}, fluitje?:…, hh: {vaasje?…}}
  let loaded = null, lastFetch = 0, addMode = false;
  let notesOn = false;             // true once the `notes` table exists in Supabase (pils/notes.sql)
  let mode = store.get("pilsMode3", "map");                 // map | list ("Top") – Pils opens on the map (user wish Dec 2026)
  let query = "";
  let showAll = store.get("pilsAll", false);                // "Alle cafés" switch: grey dots for cafés without a price (off = only prices, user wish Dec 2026)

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
        const [extra, rows, notesProbe] = await Promise.all([
          api("/pils_places?select=id,name,lat,lng").catch(() => []),
          api("/pils_prices?select=place_id,size,happy_hour,price,n,last_at"),
          api("/pils_notes?select=place_id&limit=1").then(() => true, () => false),
        ]);
        notesOn = notesProbe;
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
    throw new Error(/rate_limit/.test(msg) ? "rate" : /duplicate/.test(msg) ? "dup" : /\blink\b/.test(msg) ? "link"
      : /check constraint/.test(msg) ? "check" : "net");
  }
  const ERR = {
    rate: "Even rustig aan: te veel meldingen vanaf dit netwerk. Probeer het over een uur nog eens.",
    dup: "Deze prijs heb je net al gemeld.",
    check: "Die prijs kan niet kloppen (tussen € 1 en € 15).",
    net: "Opslaan lukte niet. Probeer het later opnieuw.",
    link: "Links kunnen niet in een notitie.",
  };

  // a café's best deal: the size (vaasje/fluitje) with the lowest price per litre, so a cheap-looking fluitje
  // doesn't beat a fair vaasje (user wish Dec 2026). Shown as the real price; "fl" marks a fluitje.
  function score(id) {
    const p = prices.get(id);
    if (!p) return null;
    let best = null;
    for (const s of Object.keys(SIZES)) if (p[s]) {
      const l = perL(p[s].price, s);
      if (!best || l < best.value) best = { value: l, liter: l, size: s, price: p[s].price, last: p[s].last,
        label: eur(p[s].price) + (s === "fluitje" ? " fl" : "") };
    }
    return best;
  }
  // cafés without a price: tiny and light (there are ~600), a bit bigger only when zoomed in; easy to tap via `tolerance`
  const bucket = (liter) => BUCKETS.filter((b) => liter >= b).length;    // 0 cheap … 4 dear

  // ------------------------------------------------------------ map
  // A calm, light base map in every theme (user wish Dec 2026): OpenFreeMap "positron" with soft blue water and
  // green parks. Without WebGL/MapLibre: OSM raster tiles, softened with a CSS filter.
  const TINT = { water: ["fill-color", "#b5dcf2"], waterway: ["line-color", "#b5dcf2"], park: ["fill-color", "#d6ecc9"],
    landcover_wood: ["fill-color", "#cfe7c2"], background: ["background-color", "#f4f4f1"] };
  function baseLayer() {
    const gl = typeof L.maplibreGL === "function" && window.maplibregl && maplibregl.supported?.() !== false;
    if (gl) {
      const layer = L.maplibreGL({ style: "https://tiles.openfreemap.org/styles/positron", interactive: false,
        attribution: "" });
      layer.once("add", () => {
        const m = layer.getMaplibreMap();
        m.once("styledata", () => { for (const [id, [prop, color]] of Object.entries(TINT)) { try { m.setPaintProperty(id, prop, color); } catch { /* layer renamed */ } } });
      });
      return layer;
    }
    $("#pils-map").classList.add("raster");
    return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 });
  }
  function initMap() {
    const box = $("#pils-map");
    box.replaceChildren();
    // attribution is shown at the bottom of the Bewaard view instead of over the map (agreed with them, Dec 2026)
    map = L.map(box, { zoomControl: false, attributionControl: false, tap: true,
      maxBounds: BOUNDS, maxBoundsViscosity: 1, minZoom: 11 }).setView(CENTER, 14);
    const where = L.control({ position: "bottomright" });
    where.onAdd = () => {
      const b = el("button", { type: "button", class: "pils-locate", "aria-label": tr("Waar ben ik?"), title: tr("Waar ben ik?") });
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener("click", () => locate(b));
      return b;
    };
    where.addTo(map);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    baseLayer().addTo(map);
    const canvas = L.canvas({ padding: 0.3, tolerance: 10 });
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
      if (!s && !q) {                  // cafés without a price: a quiet grey dot, only with the "Alle cafés" switch on
        if (!showAll) continue;
        L.circleMarker([p.lat, p.lng], { renderer: dots.options.renderer, radius: 4.5, weight: 1.5, color: "#fff",
          fillColor: "#9c958b", fillOpacity: 0.9 }).on("click", () => openPlace(p.id)).addTo(dots);
        continue;
      }
      if (!s) {
        const tag = el("span", { class: "pm pm-hit" }, el("i", { "aria-hidden": "true" }), document.createTextNode(p.name));
        L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0], html: tag }),
          title: p.name, zIndexOffset: 2000 }).on("click", () => openPlace(p.id)).addTo(dots);
        continue;
      }
      const icon = L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0],
        html: `<span class="pm b${bucket(s.liter)}${isOld(s.last) ? " old" : ""}${p.id === flashId ? " flash" : ""}">${s.label}</span>` });   // our own number, not user text
      L.marker([p.lat, p.lng], { icon, title: p.name, riseOnHover: true, zIndexOffset: 1000 - Math.round(s.liter * 10) })
        .on("click", () => openPlace(p.id)).addTo(priced);
    }
  }

  // ------------------------------------------------------------ list
  function rows() {
    const q = query.toLowerCase();
    let out = [...places.values()].filter((p) => !q || p.name.toLowerCase().includes(q)).map((p) => ({ p, s: score(p.id) }));
    if (!q) out = out.filter((r) => r.s);
    return out.sort((a, b) => (a.s ? a.s.value : 1e9) - (b.s ? b.s.value : 1e9) || a.p.name.localeCompare(b.p.name, LOCALE));
  }
  // "Top": the ten cheapest on a chalkboard, then what was just reported, then the rest (design B + D, Dec 2026)
  let feed = [], feedAt = 0;
  async function loadFeed() {
    if (!ONLINE || Date.now() - feedAt < 60e3) return;
    feedAt = Date.now();
    try { feed = await api("/pils_recent?select=place_id,size,price,happy_hour,confirm,created_at&order=created_at.desc&limit=12"); }
    catch { feed = []; }
  }
  const since = (iso) => {
    const m = Math.round((Date.now() - new Date(iso)) / 60e3);
    if (m < 60) return `${Math.max(m, 1)} min`;
    if (m < 60 * 24) return `${Math.round(m / 60)} ${EN ? "h" : "uur"}`;
    return ago(iso);
  };
  function drawList() {
    const box = $("#pils-list");
    const list = rows();
    if (query) {                                            // searching: a plain list of matching cafés
      box.replaceChildren(...(list.length ? list.slice(0, 60).map((r) => cafeRow(r.p, () => openPlace(r.p.id))) :
        [el("p", { class: "pils-empty", text: tr("Geen café gevonden.") })]));
      return;
    }
    // a plain top list (user wish Dec 2026: no chalkboard): ten cheapest, then "Net gemeld", then the rest
    const parts = [el("h2", { class: "pl-head pl-title", text: tr("Goedkoop bier vind je hier") }),
      el("p", { class: "pl-note", text: tr("Vaasje 25 cl · een fluitje telt naar verhouding") })];
    if (!list.length) parts.push(el("p", { class: "pils-empty", text: tr(ONLINE ? "Nog geen prijzen. Tik op + om de eerste toe te voegen." : "Nog geen prijzen.") }));
    else parts.push(el("div", { class: "pl-top" }, ...list.slice(0, 10).map((r, i) => plainRow(r, i + 1))));
    const recent = feed.filter((f) => places.has(f.place_id)).slice(0, 6);
    if (recent.length) parts.push(el("h2", { class: "pl-head", text: tr("Net gemeld") }), el("div", { class: "pl-feed" },
      ...recent.map((f) => el("button", { type: "button", class: "pf-item", onclick: () => openPlace(f.place_id) },
        el("b", { class: "mono", text: eur(f.price) }),
        el("span", { text: [places.get(f.place_id).name, SIZE_LABEL[f.size] || f.size, f.happy_hour ? tr("happy hour") : null,
          f.confirm ? tr("bevestigd") : null].filter(Boolean).join(" · ") }),
        el("small", { text: since(f.created_at) })))));
    if (list.length > 10) parts.push(el("h2", { class: "pl-head", text: tr("Verder") }), ...list.slice(10, 200).map((r, i) => plainRow(r, i + 11)));
    box.replaceChildren(...parts);
  }
  // a café in a search result: price in front when we have one, address under the name
  function cafeRow(p, onclick) {
    const sc = score(p.id);
    return el("button", { class: "pl-row cafe-row" + (sc ? "" : " no-price"), type: "button", onclick },
      sc ? el("span", { class: "cr-price", text: sc.label }) : null,
      el("span", { class: "pl-main" }, el("b", { text: p.name }),
        el("small", { text: p.addr || (p.user ? tr("Toegevoegd door een bezoeker") : tr("adres onbekend")) })));
  }
  function plainRow(r, rank) {
    const p = prices.get(r.p.id) || {};
    const meta = [r.s ? SIZE_LABEL[r.s.size] : tr("nog geen prijs"), r.s && isOld(r.s.last) ? tr("oude prijs") : null, r.p.addr]
      .filter(Boolean).join(" · ");
    return el("button", { class: "pl-row" + (rank && rank <= 3 ? " podium" : ""), type: "button", onclick: () => openPlace(r.p.id) },
      el("span", { class: "pl-rank", text: rank ? String(rank) : "" }),
      el("span", { class: "pl-main" }, el("b", { text: r.p.name }), el("small", { text: meta })),
      r.s ? el("span", { class: "pl-price" + (rank && rank <= 3 ? ` b${bucket(r.s.liter)}` : ""), text: r.s.label }) : null);
  }

  // ------------------------------------------------------------ café sheet
  function closeSheet() {
    $("#pils-sheet").hidden = true;
    if (pickMarker) { pickMarker.remove(); pickMarker = null; }
    if (selMarker) { selMarker.remove(); selMarker = null; }
  }
  function sheet(...kids) {
    const s = $("#pils-sheet");
    kids = kids.filter((k) => k != null && k !== false);
    const own = kids[0]?.classList?.contains("ps-head");       // the café sheet brings its own close button
    s.classList.remove("pricing");
    s.replaceChildren(...(own ? [] : [el("button", { class: "ms-close", type: "button", "aria-label": tr("Sluiten"), text: "×", onclick: closeSheet })]), ...kids);
    s.hidden = false;
    s.scrollTop = 0;
  }
  function mapsLink(p) {
    const ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
    return ios ? `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.lat},${p.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  }
  const ICON = {
    route: '<path d="M3 11 21 3l-8 18-2-8z"/>',
    share: '<path d="M12 3v12"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5H16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  function iconBtn(kind, label, props = {}) {
    const b = el(props.href ? "a" : "button", { class: "ps-ib", "aria-label": label, title: label, ...(props.href ? {} : { type: "button" }), ...props });
    b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[kind]}</svg>`;
    return b;
  }
  // a café can be shared as ?view=pils&cafe=<id>; the link opens this sheet
  async function shareCafe(p) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("view", "pils"); url.searchParams.set("cafe", p.id);
    if (navigator.share) { try { await navigator.share({ url: url.href }); } catch { /* cancelled */ } }
    else window.open("https://wa.me/?text=" + encodeURIComponent(url.href), "_blank", "noopener");
  }
  // the selected café stands out on the map: a dark tag with its price (or its name) on top of everything
  function select(p, s) {
    if (!map) return;
    if (selMarker) selMarker.remove();
    const tag = el("span", { class: "pm pm-sel" + (s ? "" : " none") }, document.createTextNode(s ? s.label : p.name));
    selMarker = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0], html: tag }),
      interactive: false, zIndexOffset: 5000, keyboard: false }).addTo(map);
  }
  // keep the café in sight above the sheet
  function focusMap(p) {
    if (!map || mode !== "map") return;
    const box = $("#pils-map").getBoundingClientRect(), sh = $("#pils-sheet").getBoundingClientRect();
    const covered = Math.max(0, box.bottom - Math.max(box.top, sh.top));
    const target = L.point(box.width / 2, Math.max(60, (box.height - covered) / 2));
    const now = map.latLngToContainerPoint([p.lat, p.lng]);
    map.panBy(now.subtract(target), { animate: true });
  }
  // the main price of a café: the normal (not happy-hour) vaasje, else the fluitje
  function mainPrice(pr) {
    for (const s of Object.keys(SIZES)) if (pr[s]) return { size: s, ...pr[s] };
    return null;
  }

  async function openPlace(id, focusPrice = false) {
    const p = places.get(id);
    if (!p) return;
    const pr = prices.get(id) || { hh: {} };
    const main = mainPrice(pr);
    select(p, score(id));
    const sub = el("p", { class: "ps-sub", text: p.addr || (p.user ? tr("Toegevoegd door een bezoeker") : "") });
    const head = el("div", { class: "ps-head" },
      el("div", { class: "ps-name" }, el("h2", { class: "ps-title", text: p.name }), sub),
      el("div", { class: "ps-icons" },
        iconBtn("route", tr("Route"), { href: mapsLink(p), target: "_blank", rel: "noopener" }),
        iconBtn("share", tr("Delen"), { onclick: () => shareCafe(p) }),
        iconBtn("close", tr("Sluiten"), { onclick: closeSheet })));
    const recent = el("details", { class: "ps-recent", hidden: true });
    const tip = el("div", { class: "ps-notes", hidden: true });          // A: latest note under the price, B: the others below
    let hero = null, acts = null, extra = null, sizeLine = null;
    if (main) {
      const old = isOld(main.last);
      sizeLine = el("span", { class: "ps-size", text: `${SIZE_LABEL[main.size].toLowerCase()} · ${SIZES[main.size] / 10} cl` });
      hero = el("div", { class: "ps-hero" + (old ? " old" : "") },
        el("b", { class: `ps-big b${bucket(perL(main.price, main.size))}`, text: eur(main.price) }), sizeLine);
      const more = [];
      for (const s of Object.keys(SIZES)) if (s !== main.size && pr[s]) more.push(`${SIZE_LABEL[s].toLowerCase()} ${eur(pr[s].price)}`);
      for (const s of Object.keys(SIZES)) if (pr.hh?.[s]) more.push(`${tr("happy hour")} ${SIZE_LABEL[s].toLowerCase()} ${eur(pr.hh[s].price)}`);
      if (old) more.unshift(`${tr("laatst gemeld in")} ${fmtMonth.format(new Date(main.last))}`);
      if (more.length) extra = el("p", { class: "ps-extra", text: more.join(" · ") });
    }
    const f = ONLINE ? form(id, main) : null;
    if (main && ONLINE) {
      acts = el("div", { class: "ps-acts" },
        el("button", { class: "ps-go", type: "button", text: tr("Klopt nog") + " ✓",
          onclick: (e) => submit(id, { size: main.size, price: main.price, happy_hour: false, confirm: true }, e.currentTarget) }),
        el("button", { class: "ps-alt", type: "button", text: tr("Andere prijs"), onclick: () => {
          hero.hidden = true; acts.hidden = true; if (extra) extra.hidden = true;
          $("#pils-sheet").classList.add("pricing");             // only the form while typing: it fits above the keyboard
          sub.textContent = `${tr("Nu")} ${eur(main.price)} ${tr("voor een")} ${SIZE_LABEL[main.size].toLowerCase()}`;
          f.hidden = false; f.querySelector(".pf-price").focus();
          requestAnimationFrame(() => focusMap(p));
        } }));
      f.hidden = true;
    }
    sheet(head, hero, extra, tip, acts,
      ONLINE ? f : el("p", { class: "ps-none", text: tr("Prijzen toevoegen kan binnenkort.") }), recent);
    requestAnimationFrame(() => focusMap(p));
    setTimeout(() => focusMap(p), 400);                     // again once a map move (shared link, search) has settled
    if (focusPrice && f) { if (!f.hidden) f.querySelector(".pf-price").focus(); else acts.querySelector(".ps-alt").click(); }
    if (ONLINE) {
      try {
        if (notesOn) loadNotes(id, tip, recent);
        const list = await api(`/pils_recent?place_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=8`);
        if (main && sizeLine) {             // brand of the latest report that names one, instead of "25 cl" (user wish Dec 2026)
          const b = list.find((r) => r.brand && r.size === main.size && !r.happy_hour)?.brand;
          if (b) sizeLine.textContent = `${SIZE_LABEL[main.size].toLowerCase()} · ${b}`;
        }
        if (list.length) {
          recent.append(el("summary", { text: tr("Laatste meldingen") }), ...list.map((r) => el("p", {
            text: [eur(r.price), (SIZE_LABEL[r.size] || r.size).toLowerCase(), r.happy_hour ? tr("happy hour") : null, r.brand,
              r.confirm ? tr("bevestigd") : null, ago(r.created_at)].filter(Boolean).join(" · ") })));
          recent.hidden = false;
        }
      } catch { /* sheet still works without the history */ }
    }
  }
  // notes (Dec 2026): the latest one as a quote under the price, older ones in a small list above "Laatste meldingen"
  async function loadNotes(id, tip, recent) {
    let list = [];
    try { list = await api(`/pils_notes?place_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=10`); } catch { return; }
    if (!list.length) return;
    const by = (n) => (n.name ? "— " + n.name : "");                  // no date (user wish Dec 2026)
    tip.replaceChildren(el("blockquote", { class: "ps-tip" }, el("span", { text: `“${list[0].body}”` }), by(list[0]) ? el("small", { text: by(list[0]) }) : null));
    tip.hidden = false;
    if (list.length > 1) {
      recent.before(el("div", { class: "ps-more-notes" }, el("h3", { text: tr("Meer notities") }),
        ...list.slice(1).map((n) => el("p", {}, el("span", { text: `“${n.body}”` }), by(n) ? el("small", { text: " " + by(n) }) : null))));
    }
  }
  // after a saved price: "Notitie achterlaten?" and then "Je naam erbij?" – both may be skipped (user wish Dec 2026)
  function askNote(id) {
    const p = places.get(id);
    const head = el("div", { class: "ps-head" },
      el("div", { class: "ps-name" }, el("h2", { class: "ps-title", text: p ? p.name : "" }), el("p", { class: "ps-sub", text: tr("Bedankt! Je prijs staat erop.") })),
      el("div", { class: "ps-icons" }, iconBtn("close", tr("Sluiten"), { onclick: closeSheet })));
    const body = el("textarea", { class: "pf-note", maxlength: "140", rows: "3", enterkeyhint: "next",
      onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!next.disabled) askName(); } },
      placeholder: "I got absolutely plastered here",                 // the user's own example text, same in both languages
      oninput: () => { count.textContent = `${body.value.length} / 140`; next.disabled = body.value.trim().length < 2; } });
    const count = el("p", { class: "pf-count", text: "0 / 140" });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const next = el("button", { class: "ps-go", type: "button", text: tr("Verder"), disabled: true, onclick: () => askName() });
    sheet(head, el("div", { class: "pils-form" }, el("h3", { text: tr("Notitie achterlaten?") }), body, count,
      el("div", { class: "ps-acts" }, el("button", { class: "ps-alt", type: "button", text: tr("Nee, klaar"), onclick: closeSheet }), next), msg));
    function askName() {
      const name = el("input", { class: "pf-brand", type: "text", maxlength: "30", autocomplete: "nickname",
        placeholder: tr("Je naam of bijnaam"), value: store.get("pilsName", ""), enterkeyhint: "send",
        onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); send(true, go); } } });
      const send = async (withName, btn) => {
        if (btn.disabled) return;
        btn.disabled = true;
        const n = withName ? name.value.trim() : "";
        if (withName) store.set("pilsName", n);
        try {
          await post("notes", { place_id: id, body: body.value.trim(), name: n || null });
          closeSheet();
          toast(tr("Bedankt voor je tip!"));
        } catch (e) { msg.textContent = tr(ERR[e.message] || ERR.net); btn.disabled = false; }
      };
      const go = el("button", { class: "ps-go", type: "button", text: tr("Plaatsen"), onclick: (e) => send(true, e.currentTarget) });
      sheet(head, el("div", { class: "pils-form" },
        el("blockquote", { class: "ps-tip" }, el("span", { text: `“${body.value.trim()}”` })),
        el("h3", { text: tr("Je naam erbij?") }), el("p", { class: "pf-hint", text: tr("Mag leeg blijven.") }), name,
        el("div", { class: "ps-acts" }, el("button", { class: "ps-alt", type: "button", text: tr("Anoniem"), onclick: (e) => send(false, e.currentTarget) }), go), msg));
      // focus within the same tap: iOS only keeps the keyboard up (and opens it) for a focus inside the user's gesture
      name.focus({ preventScroll: true });
    }
    body.focus({ preventScroll: true });
  }
  function form(id, main) {
    let size = main ? main.size : store.get("pilsSize", "vaasje");
    let hh = false;
    const seg = el("div", { class: "pf-seg", role: "radiogroup", "aria-label": tr("Maat") },
      ...Object.keys(SIZES).map((s) => el("button", { type: "button", role: "radio", "data-size": s,
        "aria-checked": String(s === size), text: SIZE_LABEL[s], title: `${SIZES[s] / 10} cl`,
        onclick: () => { size = s; store.set("pilsSize", s);
          seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.size === s))); } })));
    const valid = () => { const v = Number(price.value.replace(/[€\s]/g, "").replace(",", ".")); return v >= 1 && v <= 15 ? v : null; };
    const price = el("input", { class: "pf-price", type: "text", inputmode: "decimal", "aria-label": tr("Prijs in euro"),
      autocomplete: "off", maxlength: "6", enterkeyhint: "done", oninput: () => { btn.disabled = valid() === null; msg.textContent = ""; } });
    const hhBtn = el("button", { class: "pf-chip", type: "button", "aria-pressed": "false", text: tr("Happy hour"),
      onclick: () => { hh = !hh; hhBtn.setAttribute("aria-pressed", String(hh)); } });
    const brand = el("input", { class: "pf-brand", type: "text", maxlength: "30", placeholder: tr("Merk, bijv. Heineken"), autocomplete: "off", enterkeyhint: "done", hidden: true });
    const brandBtn = el("button", { class: "pf-chip", type: "button", text: "+ " + tr("Merk"),
      onclick: () => { brandBtn.hidden = true; brand.hidden = false; brand.focus(); } });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const btn = el("button", { class: "ps-go pf-save", type: "submit", text: tr("Opslaan"), disabled: true });
    return el("form", { class: "pils-form", onsubmit: (e) => {
      e.preventDefault();
      const v = valid();
      if (v === null) { msg.textContent = tr(ERR.check); price.focus(); return; }
      submit(id, { size, price: Math.round(v * 100) / 100, happy_hour: hh, brand: brand.value.trim() || null }, btn, msg);
    } },
      el("h3", { text: main ? tr("Wat betaalde je?") : tr("Nog geen prijs. Weet jij wat een vaasje hier kost?") }),
      el("div", { class: "pf-line" }, el("label", { class: "pf-field" }, el("span", { text: "€" }), price), seg),
      el("div", { class: "pf-chips" }, hhBtn, brandBtn), brand, btn, msg);
  }
  async function submit(id, body, btn, msg) {
    if (btn.disabled) return;
    btn.disabled = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const say = (t) => { if (msg) msg.textContent = t; else btn.textContent = t; };
    try {
      await post("reports", { place_id: id, ...body });
      say(tr(body.confirm ? "Bedankt, bevestigd" : "Bedankt, opgeslagen"));
      await refreshPlace(id).catch(() => {});
      feedAt = 0; await loadFeed();
      flashId = id;                                          // the café's price tag lights up for a moment
      drawMarkers(); if (mode === "list") drawList();
      const p = places.get(id);
      if (notesOn) askNote(id); else closeSheet();
      if (map && p && mode === "map") { map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); if (notesOn) setTimeout(() => focusMap(p), 300); }
      if (!notesOn) toast(tr(body.confirm ? "Bedankt! Je hebt de prijs bevestigd." : "Bedankt! Je prijs staat op de kaart."));
      setTimeout(() => { flashId = null; drawMarkers(); }, 4000);
    } catch (e) {
      say(tr(ERR[e.message] || ERR.net));
      btn.disabled = false;
    }
  }

  let toastTimer = null;
  function toast(text) {
    let t = $("#pils-toast");
    if (!t) { t = el("div", { id: "pils-toast", class: "pils-toast", role: "status" }); document.body.append(t); }
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }
  // optional "where am I" button: only a blue dot on the map, nothing is stored or sent
  function locate(btn) {
    if (!("geolocation" in navigator)) return;
    btn.setAttribute("aria-busy", "true");
    navigator.geolocation.getCurrentPosition((pos) => {
      btn.removeAttribute("aria-busy");
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (meMarker) meMarker.remove();
      meMarker = L.circleMarker(ll, { radius: 7, color: "#fff", weight: 2.5, fillColor: "#2563eb", fillOpacity: 1, interactive: false }).addTo(map);
      map.setView(ll, Math.max(map.getZoom(), 15));
    }, () => btn.removeAttribute("aria-busy"), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  // ------------------------------------------------------------ add a café that is missing
  function setAddMode(on) {
    addMode = on;
    $("#pils-note").textContent = on ? tr("Tik op de kaart waar het café zit.") : "";
    $("#pils-note").hidden = !on;
    if (on && mode !== "map") setMode("map");
  }
  function pickSpot(ll) {
    if (!ONLINE) return;
    setAddMode(false);
    if (pickMarker) pickMarker.remove();
    pickMarker = L.circleMarker(ll, { radius: 9, color: "#b8432c", weight: 3, fillOpacity: 0.2 }).addTo(map);
    const name = el("input", { class: "pf-brand", type: "text", maxlength: "60", placeholder: tr("Naam van het café"), required: true,
      enterkeyhint: "done", autocomplete: "off" });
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
    name.focus();
  }

  // ------------------------------------------------------------ toolbar
  function setMode(m) {
    mode = m; store.set("pilsMode3", m);
    document.querySelectorAll("#pils-mode button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === m)));
    $("#pils-map").hidden = m !== "map";
    $("#pils-list").hidden = m !== "list";
    $("#pils-search").hidden = m !== "map";
    $("#pils-all-wrap").hidden = m !== "map";                  // the top list has no search bar (user wish Dec 2026)
    if (m === "list" && query) { query = ""; $("#pils-search").value = ""; drawMarkers(); }
    if (m === "map" && map) requestAnimationFrame(() => map.invalidateSize());
    if (m === "list") { drawList(); loadFeed().then(() => mode === "list" && !query && drawList()); }
  }
  // the + in the header: pick a café (search by name) and add a price, or put a missing café on the map
  function openAdd() {
    if (!ONLINE) { sheet(el("h2", { class: "ps-title", text: tr("Prijs toevoegen") }),
      el("p", { class: "ps-none", text: tr("Prijzen toevoegen kan binnenkort.") })); return; }
    const results = el("div", { class: "pa-results" });
    const find = el("input", { class: "pf-brand", type: "search", placeholder: tr("Zoek café"), autocomplete: "off",
      enterkeyhint: "search", oninput: () => {
        const q = find.value.trim().toLowerCase();
        const hits = q.length < 2 ? [] : [...places.values()].filter((p) => p.name.toLowerCase().includes(q))
          .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q) || a.name.localeCompare(b.name, LOCALE)).slice(0, 12);
        results.replaceChildren(...hits.map((p) => cafeRow(p, () => openPlace(p.id, true))));
      } });
    sheet(el("h2", { class: "ps-title", text: tr("Prijs toevoegen") }),
      el("p", { class: "ps-sub", text: tr("Kies het café, of tik een café op de kaart aan.") }), find, results,
      el("button", { class: "ps-ok pa-new", type: "button", text: tr("Café staat er niet bij? Zet het op de kaart"),
        onclick: () => { closeSheet(); setAddMode(true); } }));
    find.focus();
  }
  let bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    $("#pils-mode").addEventListener("click", (e) => { const m = e.target.closest("button")?.dataset.mode; if (m) setMode(m); });
    const all = $("#pils-all");
    all.checked = showAll;
    all.addEventListener("change", () => { showAll = all.checked; store.set("pilsAll", showAll); drawMarkers(); });
    // Enter in the café search: close the keyboard so the map with the hits is visible
    $("#pils-search").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
    $("#pils-search").addEventListener("input", (e) => {
      query = e.target.value.trim();
      drawMarkers(); if (mode === "list") drawList();
      if (query && mode === "map") {
        const hits = [...places.values()].filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
        if (hits.length && hits.length < 40) map.fitBounds(hits.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 16 });
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeSheet(); setAddMode(false); } });
  }

  async function render() {
    bind();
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
    const shared = new URLSearchParams(location.search).get("cafe");      // a shared café link (?view=pils&cafe=<id>)
    if (shared) {
      const u = new URLSearchParams(location.search); u.delete("cafe");
      try { history.replaceState(null, "", location.pathname + (u.toString() ? "?" + u : "") + location.hash); } catch { /* file:// */ }
      const p = places.get(shared);
      if (p) { if (mode !== "map") setMode("map"); map.setView([p.lat, p.lng], 16); openPlace(shared); }
    }
  }

  // background warm-up (app.js preloadPils): cafés + prices, and the map style into the HTTP cache
  function preload() {
    load().catch(() => {});
    if (window.maplibregl) fetch("https://tiles.openfreemap.org/styles/positron").catch(() => {});
  }
  window.PilsMap = { render, preload, add: () => { if (!$("#pils-sheet").hidden && addMode) return; setAddMode(false); openAdd(); } };
})();
