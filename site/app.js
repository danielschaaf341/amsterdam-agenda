"use strict";
/* Amsterdam Agenda – plain JS, no build step. Reads data/events.json + data/status.json. */

const TZ = "Europe/Amsterdam";

// ---------------------------------------------------------------- language (Dutch default, English switch in the filter sheet)
// The site's own text is written in Dutch; t() looks up the English version. Event titles/descriptions stay as the venue wrote them.
const LANG = (() => {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "en" || q === "nl") { try { localStorage.setItem("agenda.lang", JSON.stringify(q)); } catch { /* private mode */ } return q; }
  try { return JSON.parse(localStorage.getItem("agenda.lang")) === "en" ? "en" : "nl"; } catch { return "nl"; }
})();
const EN = LANG === "en";
const LOCALE = EN ? "en-GB" : "nl-NL";
const EN_TEXT = {
  // Pils (Dec 2026)
  "Nieuw in de app: een kaart met de prijs van een vaasje in heel Amsterdam. Weet jij er een? Zet hem erop.": "New in the app: a map with the price of a beer all over Amsterdam. Know one? Put it on the map.",
  "Naar de kaart": "Open the map", "Overslaan": "Skip", "Buurtcafé": "Local pub", "Bruin café": "Brown café", "Café op de hoek": "Corner bar", "Terug": "Back", "Volgende": "Next", "Aan de slag": "Let's go",
  "De kaart": "The map", "Elk prijskaartje is wat een vaasje daar kost.": "Each price tag is what a beer costs there.",
  "Nieuw": "New", "Laat zien": "Show me", "Tik op Pils": "Tap Pils", "Een kaart met de prijs van een vaasje in heel Amsterdam. Laten we de kaart samen vullen!": "A map with the price of a beer all over Amsterdam. Let's fill it in together!",
  "Tik op een prijs": "Tap a price", "Je ziet het café. Klopt de prijs nog? Eén tik.": "You see the café. Price still right? One tap.",
  "Weet jij een prijs?": "Know a price?", "Tik op een café, of op Plek toevoegen bovenin.": "Tap a café, or Add a place at the top.",
  "De goedkoopste op een rij": "The cheapest, in a row", "Kijk onder Top. Groen is goedkoop, rood is duur.": "Look under Top. Green is cheap, red is pricey.",
  "Nieuw: Pils": "New: Beer",
  "Wat kost een vaasje in jouw kroeg? Op de nieuwe Pils-kaart zie je waar het bier het goedkoopst is, en vul je zelf prijzen aan. Samen maken we hem compleet.": "What does a beer cost at your local? The new Beer map shows where it's cheapest in Amsterdam, and you can add prices yourself. Let's fill it in together.",
  "Bekijk Pils": "Open Beer",
  "Later": "Later",
  "laatst gemeld in": "last reported in",
  "misschien verouderd": "may be out of date",
  "oude prijs": "old price",
  "Bedankt! Je prijs staat op de kaart.": "Thanks! Your price is on the map.",
  "Bedankt! Je hebt de prijs bevestigd.": "Thanks! You confirmed the price.",
  "Waar ben ik?": "Where am I?",
  "Plek toevoegen": "Add a place",
  "Vaasje 25 cl · een fluitje telt naar verhouding": "Vaasje 25 cl · a fluitje counts by volume",
  "adres onbekend": "address unknown",
  "Kaart van de Pils-tab:": "Map in the Beer tab:",
  "OpenStreetMap-bijdragers": "OpenStreetMap contributors",
  "Cafés: OpenStreetMap; prijzen: bezoekers van deze site.": "Bars: OpenStreetMap; prices: visitors of this site.",
  "Top": "Top",
  "Goedkoop bier vind je hier": "Cheap beer here",
  "vaasje 25 cl · fluitje telt naar verhouding": "vaasje 25 cl · a fluitje counts by volume",
  "Net gemeld": "Just reported",
  "Verder": "More",
  "Nog niets op het bord.": "Nothing on the board yet.",
  "Tik op + en zet de eerste prijs erop.": "Tap + and put the first price up.",
  "geleden": "ago",
  "goedkoop": "cheap",
  "duur": "dear",
  "Goedkoopste pils": "Cheapest beer",
  "Een fluitje telt naar verhouding: 20 cl tegen 25 cl voor een vaasje.": "A fluitje counts by volume: 20 cl against 25 cl for a vaasje.",
  "Nog geen prijzen. Tik op + om de eerste toe te voegen.": "No prices yet. Tap + to add the first one.",
  "Kies het café, of tik een café op de kaart aan.": "Pick the bar, or tap one on the map.",
  "Café staat er niet bij? Zet het op de kaart": "Bar not listed? Put it on the map",
  "Pils": "Beer",
  "Wat kost een vaasje?": "What does a beer cost?",
  "Vaasje": "Vaasje",
  "Fluitje": "Fluitje",
  "Per liter": "Per litre",
  "In de buurt": "Nearby",
  "+ Café": "+ Bar",
  "Zoek café": "Search bar",
  "Je locatie blijft op je telefoon": "Your location stays on your phone",
  "Sorteer op": "Sort by",
  "gisteren": "yesterday",
  "1 melding": "1 report",
  "meldingen": "reports",
  "laatst": "last",
  "Klopt nog": "Still right", "Alle cafés": "All cafés", "Meer notities": "More notes", "Bedankt! Je prijs staat erop.": "Thanks! Your price is on the map.",
  "Verder": "Next",
  "Notitie achterlaten?": "Leave a note?", "Nee, klaar": "No, done", "Je naam of bijnaam": "Your name or nickname",
  "Bedankt voor je tip!": "Thanks for the tip!", "Plaatsen": "Post", "Je naam erbij?": "Add your name?", "Mag leeg blijven.": "Optional.",
  "Anoniem": "Anonymous", "Links kunnen niet in een notitie.": "Links can't go in a note.", "Andere prijs": "Different price", "Nu": "Now", "voor een": "for a", "Wat betaalde je?": "What did you pay?",
  "Opslaan": "Save", "Merk": "Brand", "Merk, bijv. Heineken": "Brand, e.g. Heineken",
  "Happy hour": "Happy hour",
  "Toegevoegd door een bezoeker": "Added by a visitor",
  "Route": "Directions",
  "Nog geen prijs. Weet jij wat een vaasje hier kost?": "No price yet. Do you know what a beer costs here?",
  "Prijzen toevoegen kan binnenkort.": "Adding prices is coming soon.",
  "Laatste meldingen": "Latest reports",
  "happy hour": "happy hour",
  "bevestigd": "confirmed",
  "Maat": "Size",
  "Prijs in euro": "Price in euros",
  "Merk (optioneel)": "Brand (optional)",
  "Wat kost het hier?": "What does it cost here?",
  "Happy hour-prijs": "Happy hour price",
  "Prijs toevoegen": "Add price",
  "Bedankt, bevestigd": "Thanks, confirmed",
  "Bedankt, opgeslagen": "Thanks, saved",
  "Even rustig aan: te veel meldingen vanaf dit netwerk. Probeer het over een uur nog eens.": "Easy now: too many reports from this network. Try again in an hour.",
  "Deze prijs heb je net al gemeld.": "You just reported this price.",
  "Die prijs kan niet kloppen (tussen € 1 en € 15).": "That price can't be right (between € 1 and € 15).",
  "Opslaan lukte niet. Probeer het later opnieuw.": "Couldn't save. Please try again later.",
  "Tik op de kaart waar het café zit.": "Tap the map where the bar is.",
  "Naam van het café": "Name of the bar",
  "Café toevoegen": "Add bar",
  "Nieuw café": "New bar",
  "Op de plek van de rode cirkel. Staat hij er al? Zoek eerst even op naam.": "At the red circle. Already on the map? Search by name first.",
  "Dat ligt buiten Amsterdam of de naam is te kort.": "That's outside Amsterdam or the name is too short.",
  "Locatie niet beschikbaar": "Location unavailable",
  "Locatie geweigerd": "Location denied",
  "Kon de prijzen niet laden. Probeer het later opnieuw.": "Couldn't load the prices. Please try again later.",
  "Goedkoopst per liter": "Cheapest per litre",
  "Goedkoopste vaasje": "Cheapest beer",
  "Geen café gevonden.": "No bar found.",
  "Nog geen prijzen hier. Tik op een café op de kaart en voeg de eerste toe.": "No prices here yet. Tap a bar on the map and add the first one.",
  "Nog geen prijzen.": "No prices yet.",
  "nog geen prijs": "no price yet",
  "Muziek": "Music", "Theater": "Theatre", "Eten": "Food", "Overig": "Other",
  "Uitverkocht": "Sold out", "Afgelast": "Cancelled", "Verplaatst": "Moved",
  "Vandaag": "Today", "Morgen": "Tomorrow", "vandaag": "today",
  "Verwijder uit favorieten": "Remove from saved", "Markeer als favoriet": "Save",
  "Tijd onbekend": "Time unknown", "Tijd nog onbekend": "Time not known yet",
  "Geen events gevonden met deze filters.": "No events match these filters.",
  "Agenda": "What's on", "Dit weekend": "This weekend", "Deze week": "This week", "Bewaard": "Saved",
  "Kaart": "Map", "Week": "Week", "Lijst": "List",
  "Je bewaarde events": "Your saved events", "Nog niets bewaard": "Nothing saved yet",
  "Alleen clubs": "Clubs only", "Zonder clubs": "No clubs", "€0 gratis": "€0 free", "Plekken": "Venues",
  "Toon op de kaart": "Show on the map", "Kon de agenda niet laden.": "Couldn't load the agenda.",
  "Kon de kaart niet laden. Probeer het later opnieuw.": "Couldn't load the map. Please try again later.",
  "uitgeschakeld": "disabled", "nooit": "never", "Filters": "Filters", "Zoeken": "Search",
  "Zoek artiest, titel, plek…": "Search artist, title, venue…", "Klaar": "Done", "Zoeken sluiten": "Close search",
  "Loopt nu": "Running now", "Spring naar dag": "Jump to day", "Vorige week": "Previous week", "Volgende week": "Next week",
  "Vorige dag": "Previous day", "Volgende dag": "Next day", "Kies dag": "Pick a day", "Periode op de kaart": "Period on the map",
  "Dag": "Day", "Toon mijn locatie (wordt niet opgeslagen)": "Show my location (not stored)", "◎ Mijn locatie": "◎ My location",
  "⤢ Pas kaart aan": "⤢ Fit map", "Kaart laden…": "Loading map…", "Sluiten": "Close", "Alle events hier →": "All events here →",
  "Weergave": "View", "Wis alles": "Clear all", "Wanneer": "When", "Periode": "Period", "Alles": "All", "Wat": "What",
  "Categorie": "Category", "Clubavonden": "Club nights", "Aan": "On", "Alleen": "Only", "Uit": "Off", "Prijs": "Price",
  "Alleen gratis of op donatie": "Only free or donation-based", "€0 Alleen gratis": "€0 Free only", "Alle plekken": "All venues",
  "Niets": "None", "Alleen ★": "Only ★", "Beeld": "Images", "Compact": "Compact", "Programma": "Programme", "Toon events": "Show events",
  "Taal": "Language", "📅 Abonneer in je agenda (iCal)": "📅 Subscribe in your calendar (iCal)", "Installeer app": "Install app",
  "Bronnen": "Sources", "Locatie": "Venue", "Bijgewerkt": "Updated", "Events": "Events", "Favoriet": "Save", "Delen": "Share",
  "Als app op je telefoon:": "As an app on your phone:", "deel-knop": "share button", "Zet op beginscherm": "Add to Home Screen",
  "App installeren": "Install app",
  // map
  "Niet beschikbaar": "Not available", "Zoeken…": "Locating…", "Jij bent hier": "You are here", "Geen toegang": "No access",
  "loopt": "running", "vaste prik": "weekly", "Geen events met deze filters.": "No events with these filters.",
  "Kon locaties niet laden.": "Couldn't load the venues.", "Niet op de kaart: ": "Not on the map: ",
};
const tr = (nl) => (EN && EN_TEXT[nl] !== undefined ? EN_TEXT[nl] : nl);
const DAY_ABBR_EN = { ma: "Mon", di: "Tue", wo: "Wed", do: "Thu", vr: "Fri", za: "Sat", zo: "Sun" };
// subtitles/prices written by our own scrapers ("Elke wo, do 12:00–14:00 · …", "gratis") read in English too
function localText(s) {
  if (!EN || !s) return s;
  return s.replace(/^Elke ([a-z, –-]+?)(?=\s+\d|\s*·|$)/, (_, d) => "Every " + d.replace(/\b(ma|di|wo|do|vr|za|zo)\b/g, (x) => DAY_ABBR_EN[x]))
    .replace(/^gratis$/i, "free").replace(/\(gratis\/donatie\)/, "(free/donation)").replace(/^donatie$/i, "donation")
    .replace(/^gratis \(donatie\)$/i, "free (donation)").replace(/^vanaf /i, "from ");
}

const CATS = { film: "Film", music: tr("Muziek"), club: "Club", talk: "Talk", theatre: tr("Theater"), jazz: "Jazz", food: tr("Eten"), other: tr("Overig") };
const STATUS = { sold_out: tr("Uitverkocht"), cancelled: tr("Afgelast"), moved: tr("Verplaatst") };
const WEEKS_AHEAD = 6;

// ---------------------------------------------------------------- storage (never trust it)
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem("agenda." + key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem("agenda." + key, JSON.stringify(value)); } catch { /* private mode */ } },
};

const URL_VIEWS = { lijst: "list", week: "week", pils: "map", kaart: "map", bewaard: "saved" };   // "map" = the Pils view (kaart: old links)
const urlParams = new URLSearchParams(location.search);

const state = {
  events: [],
  view: URL_VIEWS[urlParams.get("view")] || store.get("view", "list"),
  quick: ["all", "today", "weekend", "week"].includes(store.get("quick", "all")) ? store.get("quick", "all") : "all",
  cats: new Set(store.get("cats", [])),          // empty = all categories
  hiddenVenues: new Set(store.get("hiddenVenues", [])),
  favEvents: new Set(store.get("favEvents", [])),
  favVenues: new Set(store.get("favVenues", [])),
  search: "",
  clubMode: store.get("clubMode", "on"),          // on | only | off
  freeOnly: store.get("freeOnly", false),
  design: "beeld",
  weekOffset: 0,
  mapDay: /^\d{4}-\d{2}-\d{2}$/.test(urlParams.get("dag") || "") ? urlParams.get("dag") : null,  // null = today
  mapRange: "day",                                  // day | weekend | week
};

// ---------------------------------------------------------------- date helpers (all in Amsterdam time)
const fmtKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtTime = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const fmtDay = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const fmtShort = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const fmtWeekday = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "short" });
const fmtStamp = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const dayKey = (d) => fmtKey.format(d);                       // "2026-11-23"
const keyToDate = (k) => new Date(k + "T12:00:00Z");           // noon UTC: safe for weekday/format
const addDays = (k, n) => { const d = keyToDate(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (k) => (keyToDate(k).getUTCDay() + 6) % 7;     // 0 = maandag
const mondayOf = (k) => addDays(k, -weekday(k));

function todayKey() { return dayKey(new Date()); }

function quickRange(quick) {
  const t = todayKey();
  const wd = weekday(t);
  if (quick === "today") return [t, t];
  if (quick === "weekend") return wd >= 4 ? [t, addDays(t, 6 - wd)] : [addDays(t, 4 - wd), addDays(t, 6 - wd)];
  if (quick === "week") return wd === 6 ? [t, addDays(t, 7)] : [t, addDays(t, 6 - wd)];
  return null;
}

function relLabel(k) {
  const t = todayKey();
  if (k === t) return tr("Vandaag");
  if (k === addDays(t, 1)) return tr("Morgen");
  return "";
}

// ---------------------------------------------------------------- filtering
function isFav(ev) { return state.favEvents.has(ev.id) || state.favVenues.has(ev.venue); }

// Started more than 2 hours ago (and not still running per its end time) → no longer shown.
const PAST_MS = 2 * 3600e3;
function isOver(ev) {
  if (ev.kind === "series" || ev.all_day) return false;
  const now = Date.now();
  if (ev._start >= now - PAST_MS) return false;
  return !(ev.end && new Date(ev.end) > now);
}

function matches(ev, { ignoreQuick = false } = {}) {
  if (isOver(ev)) return false;
  if (state.freeOnly && !ev.free) return false;
  if (state.clubMode === "off" && ev.category === "club") return false;
  if (state.clubMode === "only" && ev.category !== "club") return false;
  if (state.cats.size && !state.cats.has(ev.category)) return false;
  if (state.hiddenVenues.has(ev.venue)) return false;
  if (state.search) {
    const hay = (ev.title + " " + ev.venue + " " + (ev.subtitle || "")).toLowerCase();
    if (!state.search.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  if (!ignoreQuick) {
    if (state.quick === "fav" && !isFav(ev)) return false;
    const range = quickRange(state.quick);
    if (range) {
      // only themed periods span days; a club night ending at 04:00 belongs to its start day
      const first = ev._day, last = ev.kind === "series" ? (ev._endDay || ev._day) : ev._day;
      if (last < range[0] || first > range[1]) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------- rendering
const $ = (sel) => document.querySelector(sel);
const tpl = $("#event-tpl");

function starButton(btn, ev) {
  const on = state.favEvents.has(ev.id);
  btn.textContent = on ? "★" : "☆";
  btn.setAttribute("aria-pressed", String(on));
  btn.setAttribute("aria-label", tr(on ? "Verwijder uit favorieten" : "Markeer als favoriet"));
  btn.dataset.id = ev.id;
}

function eventNode(ev) {
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.dataset.cat = ev.category;
  const time = node.querySelector(".ev-time");
  time.textContent = ev.all_day ? "–" : fmtTime.format(ev._start);
  if (ev.all_day) time.title = tr("Tijd onbekend");
  time.dateTime = ev.start;
  const a = node.querySelector(".ev-title");
  a.textContent = ev.title;
  a.href = ev.url;
  node.querySelector(".ev-venue").textContent = ev.venue + (state.favVenues.has(ev.venue) ? " ★" : "");
  node.querySelector(".ev-cat").textContent = CATS[ev.category] || ev.category;
  const st = node.querySelector(".ev-status");
  st.textContent = STATUS[ev.status] || "";
  st.className = "ev-status " + (ev.status || "");
  const price = ev.free && !/gratis|free|donat/i.test(ev.price || "") ? (ev.price ? `${ev.price} (gratis/donatie)` : "gratis") : ev.price;
  node.querySelector(".ev-sub").textContent = [ev.subtitle, price].filter(Boolean).map(localText).join(" · ");
  if (ev.status === "cancelled") node.classList.add("dim");
  starButton(node.querySelector(".star"), ev);
  shareButton(node.querySelector(".share"), ev);
  const img = node.querySelector(".ev-img");
  if (state.design === "beeld" || state.design === "programma") {
    if (ev.image) { img.src = ev.image; img.hidden = false; img.onerror = () => { img.hidden = true; node.classList.add("no-img"); }; }
    else node.classList.add("no-img");
  }
  return node;
}

// Share button under the star: the phone's own share sheet with just the event link;
// browsers without one (most desktops) open WhatsApp with the link.
function shareButton(btn, ev) {
  if (!btn) return;
  btn.hidden = !ev.url;
  btn.dataset.url = ev.url || "";
  btn.dataset.title = ev.title;
  btn.setAttribute("aria-label", `${tr("Delen")}: “${ev.title}”`);
}
async function shareEvent(btn) {
  const url = btn.dataset.url;
  if (navigator.share) {
    try { await navigator.share({ url }); } catch (_) { /* cancelled */ }
  } else {
    window.open("https://wa.me/?text=" + encodeURIComponent(url), "_blank", "noopener");
  }
}

function seriesCard(ev, text, label) {
  const a = document.createElement("a");
  a.className = "series-card";
  a.href = ev.url; a.target = "_blank"; a.rel = "noopener";
  a.dataset.cat = ev.category;
  if (label) {
    const l = document.createElement("span");
    l.className = "when";
    l.textContent = label;
    a.append(l);
  }
  const strong = document.createElement("strong");
  strong.textContent = ev.title;
  const small = document.createElement("small");
  small.textContent = text;
  const star = document.createElement("button");
  star.className = "star";
  starButton(star, ev);
  a.append(strong, small, star);
  return a;
}

function renderSeries() {
  const t = todayKey();
  const ignoreQuick = state.quick !== "fav";
  const running = state.events.filter((e) => e.kind === "series" && matches(e, { ignoreQuick })
    && e._day <= addDays(t, 14) && (e._endDay || e._day) >= t);
  const box = $("#series-list");
  box.replaceChildren();
  $("#series").hidden = running.length === 0;
  $("#series-count").textContent = running.length ? `${running.length} ${EN ? "series" : running.length === 1 ? "reeks" : "reeksen"}` : "";
  for (const ev of running) {
    const until = ev._endDay ? (EN ? "until " : "t/m ") + fmtShort.format(keyToDate(ev._endDay)) : "";
    const from = ev._day > t ? (EN ? "from " : "vanaf ") + fmtShort.format(keyToDate(ev._day)) + " " : "";
    box.append(seriesCard(ev, `${ev.venue} · ${from}${until}`));
  }
  $("#weekly").hidden = true;   // weekly items are now regular events per day (see expandWeekly)
}

const DAY_NAMES = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

function renderWeekly(weekly) {
  const box = $("#weekly-list");
  box.replaceChildren();
  $("#weekly").hidden = weekly.length === 0;
  $("#weekly-count").textContent = weekly.length ? `${weekly.length} × per week` : "";
  const byDay = DAY_NAMES.map(() => []);
  for (const ev of weekly) {
    const w = parseWeekly(ev);
    for (const d of w.days) byDay[d].push({ ev, ...w });
  }
  const today = weekday(todayKey());
  byDay.forEach((items, d) => {
    if (!items.length) return;
    items.sort((a, b) => a.time.localeCompare(b.time) || a.ev.title.localeCompare(b.ev.title, "nl"));
    const group = document.createElement("div");
    group.className = "wk-day" + (d === today ? " today" : "");
    const h = document.createElement("h3");
    h.textContent = DAY_NAMES[d] + (d === today ? " · vandaag" : "");
    group.append(h);
    for (const { ev, time, rest } of items) {
      const row = document.createElement("a");
      row.className = "wk-row";
      row.href = ev.url; row.target = "_blank"; row.rel = "noopener";
      row.dataset.cat = ev.category;
      const t = document.createElement("b"); t.textContent = time;
      const body = document.createElement("span");
      const title = document.createElement("span"); title.className = "wk-title"; title.textContent = ev.title;
      const meta = document.createElement("small"); meta.textContent = [ev.venue, rest].filter(Boolean).join(" · ");
      body.append(title, meta);
      const star = document.createElement("button"); star.className = "star"; starButton(star, ev);
      row.append(t, body, star);
      group.append(row);
    }
    box.append(group);
  });
}

const WEEKLY_DAYS_AHEAD = 42;
function expandWeekly(ev) {
  const w = parseWeekly(ev);
  const m = /^(\d{1,2}):(\d{2})(?:[–-](\d{1,2}):(\d{2}))?/.exec(w.time || "");
  const out = [], t = todayKey();
  for (let i = 0; i < WEEKLY_DAYS_AHEAD; i++) {
    const k = addDays(t, i);
    if (!w.days.includes(weekday(k))) continue;
    // local time on that day: build an ISO string with the Amsterdam offset of that date
    const start = m ? amsDate(k, +m[1], +m[2]) : amsDate(k, 0, 0);
    const end = m && m[3] ? amsDate(k, +m[3], +m[4]) : null;
    out.push({ ...ev, id: `${ev.id}@${k}`, kind: "event", weekly: true, all_day: !m,
      start: start.toISOString(), end: end ? end.toISOString() : null,
      _start: start, _day: k, _endDay: null });
  }
  return out;
}
// Date for local Amsterdam wall-clock time hh:mm on day k (CET +1 / CEST +2, taken from that day's noon)
function amsDate(k, h, mi) {
  const offset = Number(fmtTime.format(new Date(`${k}T12:00:00Z`)).split(":")[0]) - 12;
  const [y, mo, d] = k.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - offset, mi));
}

// "Elke wo, do, vr, za 12:00–14:00 · Café Gilde" → label "wo–za 12:00–14:00", rest "Café Gilde", firstDay 2
const DAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];
function parseWeekly(ev) {
  const m = /^Elke ([a-z, ]+?)\s+(\d{1,2}:\d{2}(?:[–-]\d{1,2}:\d{2})?)\s*(?:·\s*(.*))?$/.exec(ev.subtitle || "");
  if (!m) {
    const t = fmtTime.format(ev._start);
    return { days: [weekday(ev._day)], firstDay: weekday(ev._day), time: t, label: `${DAYS[weekday(ev._day)]} ${t}`, rest: ev.subtitle || "" };
  }
  const days = m[1].split(/,\s*/).map((d) => DAYS.indexOf(d.trim())).filter((d) => d >= 0).sort((a, b) => a - b);
  // compress consecutive days: [0,1,2,3,4,5] → "ma–za"; [4,5] → "vr, za"
  const parts = [];
  for (let i = 0; i < days.length; ) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    parts.push(j - i >= 2 ? `${DAYS[days[i]]}–${DAYS[days[j]]}` : days.slice(i, j + 1).map((d) => DAYS[d]).join(", "));
    i = j + 1;
  }
  return { days, firstDay: days[0] ?? 7, time: m[2], label: `${parts.join(", ")} ${m[2]}`, rest: m[3] || "" };
}

function renderList() {
  const list = $("#list");
  const days = new Map();
  const saved = state.view === "saved";
  for (const ev of state.events) {
    if (saved ? !state.favEvents.has(ev.id) || isOver(ev) : (ev.kind !== "event" && ev.kind !== undefined || !matches(ev))) continue;
    if ((ev.kind === "series" ? (ev._endDay || ev._day) : ev._day) < todayKey()) continue;   // the list starts today
    if (!days.has(ev._day)) days.set(ev._day, []);
    days.get(ev._day).push(ev);
  }
  const frag = document.createDocumentFragment();
  let count = 0;
  for (const [k, evs] of days) {
    const sec = document.createElement("section");
    sec.className = "day";
    sec.id = "d-" + k;
    const h = document.createElement("h2");
    const rel = relLabel(k);
    if (rel) { const r = document.createElement("span"); r.className = "rel"; r.textContent = rel; h.append(r); }
    const label = document.createElement("span");
    label.textContent = fmtDay.format(keyToDate(k));
    const n = document.createElement("span");
    n.className = "n"; n.textContent = evs.length;
    h.append(label, n);
    sec.append(h);
    let untimedShown = false;
    for (const ev of evs) {
      if (ev.all_day && !untimedShown && evs.some((e) => !e.all_day)) {
        const sub = document.createElement("h3");
        sub.className = "untimed"; sub.textContent = tr("Tijd nog onbekend");
        sec.append(sub);
        untimedShown = true;
      }
      sec.append(eventNode(ev));
    }
    frag.append(sec);
    count += evs.length;
  }
  list.replaceChildren(frag);
  renderDayStrip([...days.keys()]);
  if (!count) list.innerHTML = saved
    ? (EN ? '<p class="empty">Nothing saved yet.<br>Tap ☆ on an event to keep it here.</p>'
          : '<p class="empty">Nog niets bewaard.<br>Tik op ☆ bij een event om het hier te bewaren.</p>')
    : `<p class="empty">${tr("Geen events gevonden met deze filters.")}</p>`;
  $("#summary").textContent = `${count} event${count === 1 ? "" : "s"}`;
}

function renderDayStrip(keys) {
  const strip = $("#daystrip");
  strip.replaceChildren();
  const t = todayKey();
  for (const k of keys.slice(0, 42)) {
    const b = document.createElement("button");
    const d = keyToDate(k);
    b.innerHTML = `<small>${k === t ? tr("vandaag") : fmtWeekday.format(d)}</small><b>${d.getUTCDate()}</b>`;
    b.addEventListener("click", () => {
      const sec = document.getElementById("d-" + k);
      if (!sec) return;
      const top = sec.getBoundingClientRect().top + window.scrollY - document.querySelector(".top").offsetHeight - 52;
      window.scrollTo({ top, behavior: "smooth" });
    });
    strip.append(b);
  }
}

function setDesign(name) {
  const ok = ["beeld", "compact", "programma"]; // beeld default; compact + programma (unslop variant, Dec 2026) as options
  state.design = ok.includes(name) ? name : "beeld";
  document.documentElement.dataset.design = state.design;
  document.querySelectorAll("#design-panel button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.design === state.design)));
  store.set("design", state.design);
}

function renderWeek() {
  const t = todayKey();
  const monday = addDays(mondayOf(t), 7 * state.weekOffset);
  const sunday = addDays(monday, 6);
  $("#week-label").textContent = `${fmtShort.format(keyToDate(monday))} – ${fmtShort.format(keyToDate(sunday))}`;
  $("#prev-week").disabled = state.weekOffset <= 0;
  $("#next-week").disabled = state.weekOffset >= WEEKS_AHEAD - 1;
  const grid = $("#week-grid");
  grid.replaceChildren();
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const k = addDays(monday, i);
    const col = document.createElement("div");
    col.className = "wday" + (k === t ? " today" : "");
    const h = document.createElement("h3");
    h.textContent = fmtShort.format(keyToDate(k));
    col.append(h);
    for (const ev of state.events) {
      if (ev._day !== k || (ev.kind && ev.kind !== "event") || !matches(ev, { ignoreQuick: state.quick !== "fav" })) continue;
      const a = document.createElement("a");
      a.className = "wev" + (isFav(ev) ? " fav" : "") + (ev.status === "cancelled" ? " dim" : "");
      a.dataset.cat = ev.category;
      a.href = ev.url; a.target = "_blank"; a.rel = "noopener";
      const b = document.createElement("b"); b.textContent = (ev.all_day ? "–" : fmtTime.format(ev._start)) + (STATUS[ev.status] ? " · " + STATUS[ev.status] : "");
      const ti = document.createElement("div"); ti.textContent = ev.title;
      const v = document.createElement("span"); v.textContent = ev.venue;
      a.append(b, ti, v);
      col.append(a);
      count++;
    }
    grid.append(col);
  }
  $("#summary").textContent = `${count} event${count === 1 ? "" : "s"} ${EN ? "this week" : "deze week"}`;
  const todayCol = grid.querySelector(".today");
  if (todayCol && grid.scrollWidth > grid.clientWidth) grid.scrollLeft = todayCol.offsetLeft - 16;
}

function renderVenues() {
  const counts = new Map();
  for (const ev of state.events) counts.set(ev.venue, (counts.get(ev.venue) || 0) + 1);
  const names = [...counts.keys()].sort((a, b) => a.localeCompare(b, LOCALE));
  const ul = $("#venue-list");
  ul.replaceChildren();
  for (const name of names) {
    const li = document.createElement("li");
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = !state.hiddenVenues.has(name); cb.dataset.venue = name;
    const span = document.createElement("span"); span.textContent = name;
    const c = document.createElement("span"); c.className = "count"; c.textContent = counts.get(name);
    label.append(cb, span, c);
    const star = document.createElement("button");
    star.className = "star"; star.dataset.favVenue = name;
    const on = state.favVenues.has(name);
    star.textContent = on ? "★" : "☆";
    star.setAttribute("aria-pressed", String(on));
    star.setAttribute("aria-label", EN ? (on ? "Remove " : "Mark ") + name + " as favourite venue" : (on ? "Verwijder " : "Markeer ") + name + " als favoriete locatie");
    li.append(label, star);
    ul.append(li);
  }
  const hidden = names.filter((n) => state.hiddenVenues.has(n)).length;
  const btn = $("#venue-btn");
  btn.textContent = EN ? (hidden ? `${names.length - hidden} of ${names.length} venues ›` : `All ${names.length} venues ›`)
    : hidden ? `${names.length - hidden} van ${names.length} plekken ›` : `Alle ${names.length} plekken ›`;
  btn.classList.toggle("active", hidden > 0);
}

function renderCats() {
  const box = $("#cats");
  box.replaceChildren();
  for (const [key, label] of Object.entries(CATS)) {
    if (!state.events.some((e) => e.category === key)) continue;
    const b = document.createElement("button");
    b.dataset.cat = key;
    b.className = state.cats.has(key) ? "on" : "";
    b.setAttribute("aria-pressed", String(state.cats.has(key)));
    const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = "var(--c)";
    b.append(dot, label);
    box.append(b);
  }
}

function render() {
  document.querySelectorAll(".tabbar button[data-view]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === state.view)));
  document.documentElement.dataset.view = state.view;
  document.querySelectorAll("#quick button").forEach((b) => b.classList.toggle("on", b.dataset.quick === activeQuick()));
  document.querySelectorAll(".club-mode button[data-club]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.club === state.clubMode)));
  $("#free-btn").setAttribute("aria-pressed", String(state.freeOnly));
  $("#list").hidden = state.view !== "list" && state.view !== "saved";
  $("#week").hidden = state.view !== "week";
  $("#map-view").hidden = state.view !== "map";
  syncURL();
  renderChrome();
  if (state.view === "map") { markPilsSeen(); renderMapView(); return; }
  if (state.view === "saved") { $("#series").hidden = true; $("#weekly").hidden = true; renderList(); return; }
  renderSeries();
  if (state.view === "list") renderList(); else renderWeek();
}

// ---------------------------------------------------------------- header title, tab bar, filter badge
const PERIOD_TITLE = { all: "Agenda", today: "Vandaag", weekend: "Dit weekend", week: "Deze week", fav: "Bewaard" };
function activeFilterCount() {
  return state.cats.size + (state.clubMode !== "on" ? 1 : 0) + (state.freeOnly ? 1 : 0) + (state.hiddenVenues.size ? 1 : 0);
}
function visibleCount() {
  return state.events.filter((ev) => (!ev.kind || ev.kind === "event") && matches(ev)).length;
}
function renderChrome() {
  const h1 = tr(state.view === "saved" ? "Bewaard" : state.view === "map" ? "Pils" : state.view === "week" ? "Week"
    : PERIOD_TITLE[state.quick] || "Agenda");
  $("#top-h1").textContent = h1;
  $("#top-sub").textContent = state.view === "map" ? tr("Wat kost een vaasje?") : state.view === "saved"
    ? tr(state.favEvents.size ? "Je bewaarde events" : "Nog niets bewaard") : fmtDay.format(keyToDate(todayKey()));
  const n = activeFilterCount();
  const badge = $("#filter-badge");
  badge.hidden = !n; badge.textContent = n;
  // one quiet line under the title with the active filters, each removable
  const box = $("#active-filters");
  box.replaceChildren();
  const pill = (label, onClear) => {
    const b = document.createElement("button"); b.className = "af"; b.textContent = label + " ×";
    b.addEventListener("click", () => { onClear(); render(); }); box.append(b);
  };
  for (const c of state.cats) pill(CATS[c] || c, () => { state.cats.delete(c); store.set("cats", [...state.cats]); renderCats(); });
  if (state.clubMode !== "on") pill(tr(state.clubMode === "only" ? "Alleen clubs" : "Zonder clubs"), () => { state.clubMode = "on"; store.set("clubMode", "on"); });
  if (state.freeOnly) pill(tr("€0 gratis"), () => { state.freeOnly = false; store.set("freeOnly", false); });
  if (state.hiddenVenues.size) pill(tr("Plekken"), () => { state.hiddenVenues.clear(); store.set("hiddenVenues", []); renderVenues(); });
  if (state.search) pill(`“${state.search}”`, () => { state.search = ""; $("#search").value = ""; });
  box.hidden = !box.childElementCount || state.view === "saved" || state.view === "map";
  $("#filter-tab").hidden = $("#search-btn").hidden = state.view === "map";   // agenda filters don't apply to Pils
  $("#pils-plus").hidden = state.view !== "map";
  $("#map-credits").hidden = state.view !== "saved";   // map attribution lives here, not over the map (agreed with them, Dec 2026)
  const done = $("#fs-done");
  if (state.view === "map") done.textContent = tr("Toon op de kaart");
  else { const c = visibleCount(); done.textContent = `${EN ? "Show" : "Toon"} ${c} event${c === 1 ? "" : "s"}`; }
}

function openSheet(open) {
  const sheet = $("#filter-sheet");
  sheet.style.transform = "";
  sheet.hidden = !open;
  $("#sheet-backdrop").hidden = !open;
  $("#filter-tab").setAttribute("aria-expanded", String(open));
  document.documentElement.classList.toggle("sheet-open", open);
  if (open) { sheet.classList.remove("in"); void sheet.offsetWidth; sheet.classList.add("in"); }
}

// swipe the sheet down to close it (phone): from the grab bar/title, or from the list when scrolled to the top
function bindSheetSwipe() {
  const sheet = $("#filter-sheet"), body = sheet.querySelector(".fs-body");
  let y0 = null, dy = 0, t0 = 0;
  sheet.addEventListener("touchstart", (e) => {
    if (body.contains(e.target) && body.scrollTop > 0) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0; t0 = Date.now();
    sheet.classList.add("dragging");
  }, { passive: true });
  sheet.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (dy > 0) { sheet.style.transform = `translateY(${dy}px)`; if (e.cancelable) e.preventDefault(); }
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    sheet.classList.remove("dragging");
    if (dy > 110 || (dy > 40 && Date.now() - t0 < 250)) {
      sheet.style.transform = "translateY(110%)";
      setTimeout(() => openSheet(false), 180);
    } else sheet.style.transform = "";
    y0 = null; dy = 0;
  };
  sheet.addEventListener("touchend", end);
  sheet.addEventListener("touchcancel", end);
}

// which period chip is lit: on the map the chips drive the map's day/range
function activeQuick() {
  if (state.view !== "map" || state.quick === "fav") return state.quick;
  if (state.mapRange !== "day") return state.mapRange;
  return (state.mapDay || todayKey()) === todayKey() ? "today" : "all";
}

function syncURL() {
  const p = new URLSearchParams(location.search);
  const name = Object.keys(URL_VIEWS).find((k) => URL_VIEWS[k] === state.view);
  if (state.view === "list") p.delete("view"); else p.set("view", name);
  p.delete("lang");                                     // the choice is remembered; keep URLs clean
  if (state.view === "map" && state.mapRange === "day" && state.mapDay) p.set("dag", state.mapDay); else p.delete("dag");
  const qs = p.toString();
  try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash); } catch { /* file:// */ }
}

// ---------------------------------------------------------------- Pils view (Leaflet + pils.js load on first use).
// The old event map (map.js) is kept on branch bewaard/eventkaart-2026-12.
const CDN = "https://cdnjs.cloudflare.com/ajax/libs/";
const MAP_ASSETS = [
  ["css", CDN + "leaflet/1.9.4/leaflet.css", "sha512-Zcn6bjR/8RZbLEpLIeOwNtzREBAJnUKESxces60Mpoj+2okopSAcSUIUOseddDm0cxnGQzxIR7vJgsLZbdLE3w=="],
  ["css", CDN + "maplibre-gl/4.7.1/maplibre-gl.css", "sha512-6AYkNPc8EvA9WwC0CvbRQHWpK1zV1+QeW+lVBfYqN2zTfG9IfWMRMyUDOw6GdF5US0poI/C/pz8tkiL+nfmYHg=="],
  ["js", CDN + "leaflet/1.9.4/leaflet.js", "sha512-BwHfrr4c9kmRkLw6iXFdzcdWV/PGkVgiIyIWLLlTSXzWQzxuSg4DiQUCpauz/EWjgk5TYQqX/kvn9pG1NpYfqg=="],
  // calm light base map: OpenFreeMap vector tiles (no key) drawn by MapLibre inside Leaflet; pils.js falls back to OSM raster
  ["js", CDN + "maplibre-gl/4.7.1/maplibre-gl.js", "sha512-x8Bt/82VRs91xVTqHDpQ1t8c4qit3QCRbo9BVqnUsyw5yKqzvL4BAgcz7R34BDCiCwx9ypXPTnxPaNnazQz1ag==", true],
  ["js", "vendor/leaflet-maplibre-gl.js", null, true],
  ["js", "pils/config.js", null],
  ["js", "pils.js", null],
];
let mapReady = null;
function loadAsset([kind, url, sri]) {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind === "css" ? "link" : "script");
    if (kind === "css") { el.rel = "stylesheet"; el.href = url; } else { el.src = url; el.async = false; }
    if (sri) { el.integrity = sri; el.crossOrigin = "anonymous"; el.referrerPolicy = "no-referrer"; }
    el.onload = resolve; el.onerror = () => reject(new Error("kon " + url + " niet laden"));
    document.head.append(el);
  });
}
function loadMapAssets() {
  if (!mapReady) {
    // scripts in order (leaflet before markercluster before map.js), styles in parallel
    mapReady = Promise.all(MAP_ASSETS.filter((a) => a[0] === "css").map((a) => loadAsset(a).catch(() => {})))
      .then(() => MAP_ASSETS.filter((a) => a[0] === "js").reduce((p, a) => p.then(() => loadAsset(a)
        .catch((err) => { if (!a[3]) throw err; console.warn(err); })), Promise.resolve()));   // a[3]: optional
    mapReady.catch((err) => {
      console.error(err);
      $("#pils-map").innerHTML = `<p class="map-loading">${tr("Kon de kaart niet laden. Probeer het later opnieuw.")}</p>`;
      mapReady = null;
    });
  }
  return mapReady;
}
function renderMapView() {
  loadMapAssets().then(() => window.PilsMap && window.PilsMap.render()).catch(() => {});
}
// Warm Pils up in the background once the agenda is on screen (user wish Dec 2026): the map scripts, cafés, prices
// and map style are then ready by the time someone taps the Pils tab. Skipped with data saver on.
function preloadPils() {
  if (navigator.connection && navigator.connection.saveData) return;
  const go = () => { if (!mapReady) loadMapAssets().then(() => window.PilsMap && window.PilsMap.preload && window.PilsMap.preload()).catch(() => {}); };
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 3000 }) : go()), 1500);
}

function renderStatus(status, generated) {
  const tbody = $("#status-table tbody");
  tbody.replaceChildren();
  const entries = Object.values(status.venues || {}).sort((a, b) => a.name.localeCompare(b.name, LOCALE));
  const failed = entries.filter((v) => v.error);
  const disabled = entries.filter((v) => v.disabled);
  for (const v of entries) {
    const row = document.createElement("tr");
    if (v.error) { row.className = "fail"; row.title = v.error; }
    const name = document.createElement("td");
    const a = document.createElement("a"); a.href = v.url; a.textContent = v.name; a.target = "_blank"; a.rel = "noopener";
    a.style.color = "inherit"; a.style.fontWeight = "400";
    name.append(a);
    const upd = document.createElement("td");
    if (v.disabled) {
      upd.textContent = tr("uitgeschakeld") + (v.reason ? ` (${v.reason})` : "");
    } else {
      upd.textContent = (v.error ? (EN ? "⚠ failed · last ok " : "⚠ mislukt · laatst ok ") : "") + (v.last_success ? fmtStamp.format(new Date(v.last_success)) : tr("nooit"));
    }
    const n = document.createElement("td");
    n.textContent = v.disabled ? "–" : v.error ? (v.stale ? `${v.events} (${EN ? "old" : "oud"})` : "–") : v.events;
    row.append(name, upd, n);
    tbody.append(row);
  }
  const when = generated ? tr("Bijgewerkt") + " " + fmtStamp.format(new Date(generated)) : "";
  const active = entries.length - disabled.length;
  $("#status-summary").textContent = `${when} · ${active - failed.length}/${active} ${EN ? "sources ok" : "bronnen ok"}` +
    (failed.length ? ` · ⚠ ${EN ? "failed" : "mislukt"}: ${failed.map((f) => f.name).join(", ")}` : "");
}

// ---------------------------------------------------------------- events
function toggleFavEvent(id) {
  state.favEvents.has(id) ? state.favEvents.delete(id) : state.favEvents.add(id);
  store.set("favEvents", [...state.favEvents]);
  render();
}

// Static text in index.html: elements marked data-t (text), data-t-html, data-t-aria, data-t-title, data-t-ph (placeholder)
function applyLanguage() {
  document.documentElement.lang = LANG;
  if (!EN) return;
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = tr(el.textContent.trim()); });
  document.querySelectorAll("[data-t-aria]").forEach((el) => el.setAttribute("aria-label", tr(el.getAttribute("aria-label"))));
  document.querySelectorAll("[data-t-title]").forEach((el) => { el.title = tr(el.title); });
  document.querySelectorAll("[data-t-ph]").forEach((el) => { el.placeholder = tr(el.placeholder); });
  const tplRoot = document.querySelector("#event-tpl").content;
  tplRoot.querySelectorAll("[data-t-aria]").forEach((el) => el.setAttribute("aria-label", tr(el.getAttribute("aria-label"))));
  tplRoot.querySelectorAll("[data-t-title]").forEach((el) => { el.title = tr(el.title); });
}

function setLanguage(lang) {
  if (lang === LANG) return;
  try { localStorage.setItem("agenda.lang", JSON.stringify(lang)); } catch { /* private mode */ }
  const p = new URLSearchParams(location.search);
  p.delete("lang");
  const qs = p.toString();
  location.replace(location.pathname + (qs ? "?" + qs : "") + location.hash);   // reload: dates, labels and the map in the new language
}

function bind() {
  applyLanguage();
  document.querySelectorAll(".lang-pick button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === LANG)));
  document.querySelector(".lang-pick").addEventListener("click", (e) => {
    const l = e.target.closest("button")?.dataset.lang;
    if (l) setLanguage(l);
  });
  document.querySelector(".tabbar").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const v = b.dataset.view;
    if (!v) return;
    if (v === state.view) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    state.view = v; store.set("view", v); render(); window.scrollTo({ top: 0 });
  });
  $("#filter-tab").addEventListener("click", () => openSheet($("#filter-sheet").hidden));
  $("#pils-plus").addEventListener("click", () => { renderMapView(); mapReady && mapReady.then(() => window.PilsMap.add()); });
  bindSheetSwipe();
  $("#sheet-backdrop").addEventListener("click", () => openSheet(false));
  $("#fs-done").addEventListener("click", () => { openSheet(false); window.scrollTo({ top: 0 }); });
  $("#fs-reset").addEventListener("click", () => {
    state.cats.clear(); state.clubMode = "on"; state.freeOnly = false; state.hiddenVenues.clear();
    if (state.quick !== "fav") state.quick = "all";
    store.set("quick", "all");
    state.mapRange = "day";
    store.set("cats", []); store.set("clubMode", "on"); store.set("freeOnly", false); store.set("hiddenVenues", []);
    renderCats(); renderVenues(); render();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") openSheet(false); });
  $("#search-btn").addEventListener("click", () => {
    const row = $("#search-row"); row.hidden = !row.hidden;
    $("#search-btn").setAttribute("aria-expanded", String(!row.hidden));
    if (!row.hidden) $("#search").focus();
  });
  $("#search-close").addEventListener("click", () => {
    $("#search-row").hidden = true; $("#search-btn").setAttribute("aria-expanded", "false"); $("#search").blur();
  });
  $("#quick").addEventListener("click", (e) => {
    const q = e.target.closest("button")?.dataset.quick;
    if (!q) return;
    if (state.view === "map" && q !== "fav") {
      if (state.quick === "fav") state.quick = "all";
      if (q === "today") { state.mapRange = "day"; state.mapDay = null; }
      else if (q === "all") state.mapRange = "day";
      else state.mapRange = state.mapRange === q ? "day" : q;
      render();
      return;
    }
    state.quick = state.quick === q ? "all" : q;
    store.set("quick", state.quick);
    if (state.view === "week") state.weekOffset = 0;
    render();
  });
  document.querySelector("#design-panel").addEventListener("click", (e) => {
    const d = e.target.closest("button")?.dataset.design;
    if (!d) return;
    setDesign(d); render();
  });
  setDesign(new URLSearchParams(location.search).get("design") || store.get("design", "beeld"));
  $("#free-btn").addEventListener("click", () => {
    state.freeOnly = !state.freeOnly; store.set("freeOnly", state.freeOnly); render();
  });
  document.querySelector(".club-mode").addEventListener("click", (e) => {
    const mode = e.target.closest("button")?.dataset.club;
    if (!mode) return;
    state.clubMode = mode; store.set("clubMode", mode); render();
  });
  $("#cats").addEventListener("click", (e) => {
    const c = e.target.closest("button")?.dataset.cat;
    if (!c) return;
    state.cats.has(c) ? state.cats.delete(c) : state.cats.add(c);
    store.set("cats", [...state.cats]);
    renderCats(); render();
  });
  let t;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => { state.search = e.target.value.trim().toLowerCase(); render(); }, 150);
  });
  $("#venue-btn").addEventListener("click", () => {
    const panel = $("#venue-panel");
    panel.hidden = !panel.hidden;
    $("#venue-btn").setAttribute("aria-expanded", String(!panel.hidden));
  });
  $("#venue-list").addEventListener("change", (e) => {
    const name = e.target.dataset.venue;
    if (!name) return;
    e.target.checked ? state.hiddenVenues.delete(name) : state.hiddenVenues.add(name);
    store.set("hiddenVenues", [...state.hiddenVenues]);
    renderVenues(); render();
  });
  $("#venue-list").addEventListener("click", (e) => {
    const name = e.target.closest("button")?.dataset.favVenue;
    if (!name) return;
    state.favVenues.has(name) ? state.favVenues.delete(name) : state.favVenues.add(name);
    store.set("favVenues", [...state.favVenues]);
    renderVenues(); render();
  });
  document.querySelector(".venue-actions").addEventListener("click", (e) => {
    const mode = e.target.closest("button")?.dataset.venues;
    if (!mode) return;
    const all = [...new Set(state.events.map((ev) => ev.venue))];
    if (mode === "all") state.hiddenVenues.clear();
    if (mode === "none") state.hiddenVenues = new Set(all);
    if (mode === "fav") state.hiddenVenues = new Set(all.filter((v) => !state.favVenues.has(v)));
    store.set("hiddenVenues", [...state.hiddenVenues]);
    renderVenues(); render();
  });
  document.body.addEventListener("click", (e) => {
    const share = e.target.closest(".share[data-url]");
    if (share) { e.preventDefault(); e.stopPropagation(); shareEvent(share); return; }
    const star = e.target.closest(".star[data-id]");
    if (!star) return;
    e.preventDefault(); e.stopPropagation();
    toggleFavEvent(star.dataset.id);
  });
  $("#prev-week").addEventListener("click", () => { state.weekOffset = Math.max(0, state.weekOffset - 1); render(); });
  $("#next-week").addEventListener("click", () => { state.weekOffset = Math.min(WEEKS_AHEAD - 1, state.weekOffset + 1); render(); });

  const sr = $("#series");
  sr.open = store.get("seriesOpen", false);
  sr.addEventListener("toggle", () => store.set("seriesOpen", sr.open));

  // keep sticky day headers just below the sticky filter bar
  const header = document.querySelector(".top");
  const setH = () => document.documentElement.style.setProperty("--header-h", header.offsetHeight + "px");
  if ("ResizeObserver" in window) new ResizeObserver(setH).observe(header); else setH();

  // installable app: offline cache + install button where the browser offers one (Android/Chrome)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("service worker", err));
  }
  let installEvent = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); installEvent = e; $("#install-btn").hidden = false;
  });
  $("#install-btn").addEventListener("click", async () => {
    if (!installEvent) return;
    installEvent.prompt(); await installEvent.userChoice; installEvent = null; $("#install-btn").hidden = true;
  });
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) $("#install-tip").hidden = true;

  // subscribe link: webcal:// opens the calendar app on phones
  if (location.protocol === "https:") {
    $("#ics-link").href = "webcal://" + location.host + location.pathname.replace(/[^/]*$/, "") + "events.ics";
  }
}

// ---------------------------------------------------------------- one-time "what's new" tour (Dec 2026: the Pils tab)
// Shown once to everyone who opens the app after this update (remembered in localStorage); the Pils tab keeps a small
// dot until it has been opened once. Four short cards with a small picture each, tap "Volgende" or swipe (user wish
// Dec 2026: show how it works, but little to read). To announce something new later: change ANNOUNCE and TOUR.
const ANNOUNCE = "pils-tour-2";   // "2": NIEUW card + spotlight on the Pils tab first
function markPilsSeen() {
  store.set("pilsVisited", true);
  document.querySelector('.tabbar button[data-view="map"]')?.classList.remove("is-new");
}
// pictures are our own fixed markup (no visitor text), built with tr() for the language
const tag = (cls, text) => `<span class="tt-tag ${cls}">${text}</span>`;
const TOUR = [
  { h: "De kaart", t: "Elk prijskaartje is wat een vaasje daar kost.",
    pic: () => `<div class="tt-map"><i class="tt-canal"></i><i class="tt-canal two"></i>
      ${tag("g a", "€ 2,80")}${tag("y b", "€ 3,50")}${tag("r c", "€ 4,60")}${tag("o d", "€ 3,90")}<i class="tt-dot e"></i><i class="tt-dot f"></i><i class="tt-dot g2"></i></div>` },
  { h: "Tik op een prijs", t: "Je ziet het café. Klopt de prijs nog? Eén tik.",
    pic: () => `<div class="tt-map short">${tag("y b sel", "€ 3,50")}<i class="tt-finger"></i></div>
      <div class="tt-sheet"><b class="tt-big">€ 3,50</b><span class="tt-small">${tr("Vaasje").toLowerCase()} · Heineken</span>
      <div class="tt-btns"><span class="tt-beer">${tr("Klopt nog")} ✓</span><span class="tt-out">${tr("Andere prijs")}</span></div></div>` },
  { h: "Weet jij een prijs?", t: "Tik op een café, of op Plek toevoegen bovenin.",
    pic: () => `<div class="tt-top"><span class="tt-plus">+ ${tr("Plek toevoegen")}</span></div>
      <div class="tt-sheet"><div class="tt-field">€ <b>3,70</b><i class="tt-caret"></i></div><span class="tt-beer wide">${tr("Opslaan")}</span></div>` },
  { h: "De goedkoopste op een rij", t: "Kijk onder Top. Groen is goedkoop, rood is duur.",
    pic: () => `<div class="tt-seg"><span>${tr("Kaart")}</span><span class="on">${tr("Top")}</span></div>
      <ol class="tt-list"><li><span>${tr("Buurtcafé")}</span>${tag("g", "€ 2,60")}</li><li><span>${tr("Bruin café")}</span>${tag("g", "€ 2,90")}</li>
      <li><span>${tr("Café op de hoek")}</span>${tag("y", "€ 3,40")}</li></ol>` },
];
// step 1: a card with a big NIEUW; "Laat zien" puts a spotlight on the Pils tab; tapping it opens the map, where the
// tour cards explain the buttons (user wish Dec 2026). Already on Pils: the tour starts right away.
function announce() {
  const tab = document.querySelector('.tabbar button[data-view="map"]');
  if (!store.get("pilsVisited", false) && tab) tab.classList.add("is-new");
  if (store.get("announce", "") === ANNOUNCE) return;
  const box = document.createElement("div");
  box.className = "announce intro";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "announce-title");
  const beer = `<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M5 11h22l-2.6 25.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8z" fill="#e8a325"/>
    <path d="M5 11h22l-.5 5H5.5z" fill="#f3c35a" opacity=".7"/><path d="M9 16v17M14 16v18" stroke="#fff" stroke-width="1.4" opacity=".45" stroke-linecap="round"/>
    <path d="M4 12c-1.6-2.6.4-6 3.4-5.6C8.6 3 12.6 2.2 15 4.6c2.2-2.6 6.6-2.4 8 .6 3-.6 5.6 2.2 4.4 5.2C26.6 13 4.8 13.6 4 12z" fill="#fffaf0" stroke="#e9dcc0" stroke-width="1"/>
    <path d="M5 11h22l-2.6 25.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8z" fill="none" stroke="#c9861a" stroke-width="1.2"/></svg>`;
  box.innerHTML = `<div class="intro-top"><span class="intro-new"></span><span class="intro-beers">${beer}${beer}${beer}</span></div><h2 id="announce-title"></h2><p></p>
    <div class="announce-actions"><button class="announce-later" type="button"></button><button class="announce-go" type="button"></button></div>`;
  box.querySelector(".intro-new").textContent = tr("Nieuw");
  box.querySelector("h2").textContent = tr("Goedkoop bier vind je hier");
  box.querySelector("p").textContent = tr("Een kaart met de prijs van een vaasje in heel Amsterdam. Laten we de kaart samen vullen!");
  const later = box.querySelector(".announce-later"), go = box.querySelector(".announce-go");
  later.textContent = tr("Later"); go.textContent = tr("Laat zien");
  const hide = () => { box.classList.remove("in"); setTimeout(() => box.remove(), 250); };
  later.addEventListener("click", () => { store.set("announce", ANNOUNCE); hide(); });
  go.addEventListener("click", () => { hide(); if (state.view === "map" || !tab) startTour(); else spotlight(tab); });
  document.body.append(box);
  requestAnimationFrame(() => box.classList.add("in"));
}
// step 2: dim everything except the Pils tab, with a pulsing ring and "Tik op Pils"
function spotlight(tab) {
  const layer = document.createElement("div");
  layer.className = "spot";
  layer.innerHTML = `<div class="spot-ring"></div><div class="spot-bubble"></div>`;
  layer.querySelector(".spot-bubble").textContent = tr("Tik op Pils");
  const place = () => {
    const r = tab.getBoundingClientRect(), pad = 6;
    Object.assign(layer.querySelector(".spot-ring").style, { left: r.left - pad + "px", top: r.top - pad + "px",
      width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    const bub = layer.querySelector(".spot-bubble");
    bub.style.left = r.left + r.width / 2 + "px";
    bub.style.bottom = window.innerHeight - r.top + 18 + "px";
  };
  place();
  window.addEventListener("resize", place);
  layer.addEventListener("click", () => {             // anywhere: the tab is what we point at, and there is no other way out
    window.removeEventListener("resize", place);
    layer.remove();
    tab.click();
    setTimeout(startTour, 700);                      // let the map appear first
  });
  document.body.append(layer);
  requestAnimationFrame(() => layer.classList.add("in"));
}
// step 3: four short cards on the map, tap "Volgende" or swipe
function startTour() {
  const onPils = state.view === "map";
  let i = 0;
  const box = document.createElement("div");
  box.className = "announce tour";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "tour-title");
  box.innerHTML = `<div class="tour-pic" aria-hidden="true"></div><h2 id="tour-title"></h2><p></p>
    <div class="tour-foot"><div class="tour-dots">${TOUR.map(() => "<i></i>").join("")}</div>
    <div class="announce-actions"><button class="announce-later" type="button"></button><button class="announce-go" type="button"></button></div></div>`;
  const pic = box.querySelector(".tour-pic"), h = box.querySelector("h2"), t = box.querySelector("p");
  const later = box.querySelector(".announce-later"), go = box.querySelector(".announce-go");
  const show = (n) => {
    i = Math.max(0, Math.min(TOUR.length - 1, n));
    const step = TOUR[i];
    pic.innerHTML = step.pic();
    h.textContent = tr(step.h); t.textContent = tr(step.t);
    box.querySelectorAll(".tour-dots i").forEach((d, k) => d.classList.toggle("on", k === i));
    later.textContent = i === 0 ? tr("Overslaan") : tr("Terug");
    go.textContent = i < TOUR.length - 1 ? tr("Volgende") : onPils ? tr("Aan de slag") : tr("Naar de kaart");
  };
  const close = () => { store.set("announce", ANNOUNCE); box.classList.remove("in"); setTimeout(() => box.remove(), 250); };
  go.addEventListener("click", () => {
    if (i < TOUR.length - 1) return show(i + 1);
    close();
    if (!onPils) { state.view = "map"; store.set("view", "map"); render(); window.scrollTo({ top: 0 }); }
  });
  later.addEventListener("click", () => (i === 0 ? close() : show(i - 1)));
  let x0 = null;                                       // swipe left/right
  box.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1));
  });
  show(0);
  document.body.append(box);
  requestAnimationFrame(() => box.classList.add("in"));
}

async function load() {
  bind();
  try {
    const [evRes, stRes] = await Promise.all([fetch("data/events.json", { cache: "no-cache" }), fetch("data/status.json", { cache: "no-cache" })]);
    const data = await evRes.json();
    const loaded = data.events.map((ev) => {
      const s = new Date(ev.start);
      return { ...ev, _start: s, _day: dayKey(s), _endDay: ev.end ? dayKey(new Date(ev.end)) : null };
    });
    // fixed weekly items (Zaal 100 restaurant, Community Kitchen, voku's…) become one event per day they run,
    // so they show up in the day lists, the week, the map and under "Eten" (user wish Dec 2026)
    state.events = loaded.filter((ev) => ev.kind !== "weekly").concat(loaded.filter((ev) => ev.kind === "weekly").flatMap(expandWeekly))
      // per day: timed events first, events without a known time at the end of that day
      .sort((a, b) => a._day.localeCompare(b._day) || (a.all_day ? 1 : 0) - (b.all_day ? 1 : 0) || a._start - b._start);
    if (stRes.ok) renderStatus(await stRes.json(), data.generated);
  } catch (err) {
    $("#list").innerHTML = `<p class="empty">${tr("Kon de agenda niet laden.")}</p>`;
    console.error(err);
    return;
  }
  renderCats();
  renderVenues();
  render();
  setTimeout(announce, 700);
  preloadPils();
}

load();

// ---------------------------------------------------------------- iOS viewport fix
// After the keyboard closes, iOS (above all the installed app) sometimes keeps the layout viewport short, so the
// fixed tab bar floats mid-screen with the page showing below it. --kb-gap pushes the bottom bars back down to the
// real screen edge; --tabbar-h lets the café sheet sit exactly on top of the tab bar (no strip of map between).
(function fixViewport() {
  const vv = window.visualViewport, root = document.documentElement, tb = document.querySelector(".tabbar");
  const set = () => {
    const gap = vv && vv.scale <= 1.01 ? Math.max(0, Math.round(vv.height + vv.offsetTop - window.innerHeight)) : 0;
    root.style.setProperty("--kb-gap", gap + "px");
    // keyboard open: lift the bottom sheets above it and fit them in the visible part, so you see what you type
    const kb = vv && vv.scale <= 1.01 ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const typing = kb > 80 && document.activeElement && document.activeElement.matches("input, textarea");
    root.classList.toggle("kb-open", !!typing);
    root.style.setProperty("--kb", (typing ? kb : 0) + "px");
    if (vv) root.style.setProperty("--vvh", Math.round(vv.height) + "px");
    if (tb && tb.offsetHeight) root.style.setProperty("--tabbar-h", tb.offsetHeight + "px");
  };
  if (vv) { vv.addEventListener("resize", set); vv.addEventListener("scroll", set); }
  window.addEventListener("resize", set);
  window.addEventListener("orientationchange", () => setTimeout(set, 300));
  document.addEventListener("focusout", (e) => {
    if (!e.target.matches || !e.target.matches("input, textarea")) return;
    // nudge iOS into restoring the full viewport, then measure again
    setTimeout(() => { window.scrollTo(window.scrollX, window.scrollY); set(); }, 100);
    setTimeout(set, 500);
  });
  // focusing a field in a sheet: once the keyboard is up, scroll that field into view inside the sheet
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!t.matches || !t.matches("input:not([type=checkbox]), textarea") || !t.closest(".map-sheet, .filter-sheet")) return;
    setTimeout(set, 50);
    setTimeout(() => { set(); t.scrollIntoView({ block: "center", behavior: "smooth" }); }, 350);
  });
  if (tb && window.ResizeObserver) new ResizeObserver(set).observe(tb);
  set();
})();
