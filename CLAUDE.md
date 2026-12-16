# Amsterdam Agenda

Personal site that collects events from favourite Amsterdam venues into one calendar.
Python scrapers → `data/events.json` (+ `status.json`, `events.ics`) → static Dutch site in `site/`
→ GitHub Pages, refreshed **daily** by `.github/workflows/update.yml` (~06:00 Europe/Amsterdam; user wish Dec 2026).

## Layout

```
scrapers/            one module per venue (+ shared helpers starting with "_")
  base.py            Event schema, date/category helpers, parse_ics, is_run/run_span
  http.py            polite Client: UA, 1.5 s delay per host, 6 h disk cache, Playwright render()
  _koepel.py         shared: The Movies + Filmhallen (/fk-feed/agenda JSON)
  _peppered.py       shared: Bellevue, Kleine Komedie, Frascati (Playwright, BunnyCDN JS check)
  _weticket.py       shared: WeTicket storefront RSS feeds (Skatecafé, Garage Noord, Ingang, Bitterzoet)
  _radar.py          shared: one Radar group per venue (Vrankrijk, Joe's Garage, Molli Chaoot, MKZ)
  _stager.py         shared: Stager shop JSON-LD (Nachbar, Radion, Splendor, Cinetol) – check a venue's ticket
                     links for '<org>.stager.co/shop/<shop>' first: full agenda with exact times
  _nuxt.py           evaluates Nuxt `window.__NUXT__` payloads with node (Rialto, ITA)
  _tribe.py          shared: WordPress 'The Events Calendar' iCal feeds (Comedy Café, Maloe Melo)
  _cards.py          generic HTML 'cards' parser (date/time/price/status from card text; Orgelpark, Pllek, …);
                     fetch_detail_times/apply_detail_times: time from the event page for date-only cards
                     (venue-specific regex, e.g. Westergas 'Tijd: 23:00 - 05:00', Mediamatic '3 Dec 2026 19:00 -21:00')
recurring.json       hand-edited weekly items (food nights at places without an agenda, e.g. De Sering)
overrides.json       per-event corrections (category/title/status/hide…) applied by run.py – see QA.md
QA.md                daily quality-check procedure (scheduled Claude task)
venues.json          map coordinates per venue name (venues / aliases / not_on_map) – see "Map view"
instagram/           accounts.json (who to follow), fetch.py (official Graph API 'Business Discovery',
                     run by workflows/instagram.yml daily → branch instagram-inbox), PROCESS.md (daily cloud
                     Claude task reads posters → events.json), events.json (read by scrapers/instagram.py);
                     BROWSER_TASK.md = alternative: weekly task in the user's own logged-in Chrome
run.py               runs all scrapers, validates, dedupes, keeps 6 weeks, writes data/
ics.py               writes data/events.ics
build.py             assembles _site/ (site/ + data) for GitHub Pages
site/                index.html, style.css, app.js, pils.js (lazy) + pils/ – plain JS, no build step, Dutch UI
pils/                Pilskaart backend: schema.sql (Supabase), fetch_places.py (OSM seed), README.md
tests/fixtures/      one raw sample per venue (exactly what fetch() returned)
RECON.md             data-source research per venue (method, difficulty, quirks)
```

## Commands

```bash
python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -m pytest -q                               # parsers vs fixtures (fast, offline)
python run.py                                     # all scrapers (~4–5 min, uses .cache/)
python run.py --only melkweg --save-fixtures -v   # one venue, refresh its fixture
python build.py && (cd _site && python -m http.server 8000)   # preview the site
```
Playwright: pinned `playwright==1.63.0` (matches the preinstalled Chromium here). In CI the
workflow runs `playwright install --with-deps chromium`. `_nuxt.py` needs `node` on PATH.

## Event schema (`scrapers/base.py: Event`)

| field | type | notes |
|---|---|---|
| `id` | str, required | `<module NAME>-<native id>`; stable across runs (use `make_id`) |
| `title` | str, required | clean text (use `clean()`), no "SOLD OUT" prefixes |
| `venue` | str, required | real venue name (Paradiso module yields Paradiso/Tolhuistuin/Bitterzoet/…) |
| `start` | aware datetime | Europe/Amsterdam; serialised as ISO 8601 with offset |
| `end` | datetime \| None | optional; must be ≥ start |
| `category` | `film \| music \| club \| talk \| theatre \| jazz \| food \| other` | food = dinners, volkskeukens, eetcafé nights |
| `url` | str, required | event page (fallback: agenda page) |
| `status` | `normal \| sold_out \| cancelled \| moved` | waiting list counts as sold_out |
| `price` | str \| None | display text, e.g. `€ 15` or `€ 10,75–€ 25,00`, `gratis` |
| `image` | str \| None | absolute URL |
| `kind` | `event \| series \| weekly` | **series** = themed period/run spanning `start..end` ("Loopt nu" banner, all-day in ics); **weekly** = fixed recurring item, `subtitle` says when ("Vaste prik" row, not in ics) |
| `all_day` | bool | only the date is known (start is 00:00); site shows "–" |
| `free` | bool | free or donation-based entry; set centrally in run.py by `base.is_free()` (price "gratis"/€0/free/donation, or "gratis", "vrije toegang", "op donatie", "pay what you can" in title/subtitle). Site: "€0 Gratis" toggle |
| `subtitle` | str \| None | company / support act / series name / hall |
| `source` | str | set by run.py = module NAME |

Validation (`Event.validate`) runs in run.py; invalid events are dropped with a warning.

## Ground rules / user preferences

- **Cinemas: no regular screenings.** Only specials (previews, Q&A, intro, live broadcasts, marathons,
  double bills, late-night) and themed periods as `kind="series"` (e.g. Filmhallen "Nineties",
  Rialto Shaw Brothers, Eye retrospectives). Filmhuis Cavia is all curated → everything counts.
- Theatre/film **runs** (many performances close together, `is_run`) → one series; monthly recurring
  shows stay individual events. Skip performances at other locations (tours). Exception: **ITA lists
  every performance** (user wish, `ita.GROUP_RUNS = False`).
- **Food** is its own category. Repeating food items (lunch/dinner/eetcafé) → `collapse_recurring` →
  kind="weekly". Places without an agenda but with fixed food nights go in `recurring.json`.
- Radar (squat.net) city-wide is declined by the user; per-venue Radar groups are fine (`_radar.py`,
  used for Vrankrijk and Joe's Garage, whose own sites show that same agenda). Don't use DJGuide (blocks automated access on
  purpose). Instagram only through the official Graph API with the user's own token (`instagram/`) –
  never scraping services, fake logins or browser tricks. For small clubs, look for a ticket shop with a feed first:
  `<name>.weticket.io` exposes `api.weticket.io/storefront/organizations/<uuid>/events.xml`;
  `<name>.stager.co/shop/<name>` has schema.org Event JSON-LD; WordPress "The Events Calendar" sites
  have `?post_type=tribe_events&ical=1`. Ticketswap is resale and answers bots with 403 (checked Dec 2026) – not used.
- **Never bypass bot protection** (Cloudflare Turnstile, "One moment, please…" pages, stealth tricks,
  UA spoofing to dodge blocks). The client raises `BlockedError` on such pages. A plain headless
  browser that passes a JS check (BunnyCDN `/csq/`) is fine. If a site blocks us: set `ENABLED = False`
  + `DISABLED_REASON`, document it in RECON.md and tell the user (Kriterion → Filmvandaag; LAB111 off).
- Be polite: use `Client` (identifying UA, delay, cache); keep request counts low (~230 per daily run,
  a handful per site). Instagram: official Graph API only (token in GitHub secrets IG_TOKEN/IG_USER_ID,
  permissions incl. instagram_manage_insights – without it business_discovery gives '(#10)').
- One scraper failing must never break the run – just raise; run.py logs it into status.json and keeps
  that source's events from the previous run (footer shows "(oud)"). Empty responses are retried twice (10 s, 30 s); the workflow rebases + retries its data push so the fallback data is never lost.

## How to add a venue ("add venue X")

1. **Recon** (record in RECON.md table): look for, in this order: iCal/RSS or a public JSON API
   (page source, `wp-json`, `/fk-feed/`, Next `__NEXT_DATA__`/RSC, Nuxt `__NUXT__`, XHRs via
   Playwright) → JSON-LD → plain HTML → Playwright. Check bot protection with a plain request first.
2. **Module** `scrapers/<name>.py` (file name == `NAME`):
   ```python
   NAME = "venuename"          # id prefix + status key
   VENUE = "Display Name"      # default venue name
   HOMEPAGE = "https://…"      # shown in the footer
   # ENABLED = False; DISABLED_REASON = "…"   (optional)

   def fetch(client, today: date):        # network only; return str | list | dict (JSON-able)
       return client.get_json(URL)        # or get_text / post_json / render(url, wait_selector=…)

   def parse(raw, today: date) -> list[Event]:   # pure: no network, deterministic for a given today
       ...
   ```
   Keep `fetch()` output small (trim HTML to the relevant part) – it becomes the fixture.
   Reuse helpers: `clean`, `make_id`, `parse_iso(…, assume_local=)`, `local`, `infer_year`,
   `month_number` (NL/EN), `parse_hhmm`, `guess_category`, `parse_ics`, `is_run`, `run_span`.
   For yearless dates use `infer_year` (or weekday matching like `nieuweanita.resolve_date`).
3. **Fixture + test**: `python run.py --only <name> --save-fixtures -v`, then add `test_<name>` to
   `tests/test_venues.py` with a few concrete assertions (title, exact start, category, status).
   `tests/test_all_scrapers.py` automatically checks the module contract against the fixture.
   Fixture date is fixed: `FIXTURE_DATE = 2026-11-23` in `tests/conftest.py` – if you refresh
   fixtures on another day, update it and the dated assertions.
4. **Run & check**: `python -m pytest -q`, `python run.py --only <name>`, inspect `data/events.json`
   (counts per category/status, times in local time, no regular cinema screenings, no duplicates),
   `python build.py` and look at the site on a phone-sized viewport.
5. If the venue is also covered by an aggregator (jazzin), add it to `jazzin.OWN_SCRAPER_VENUES`.
6. Update the RECON.md table (method, difficulty, notes) and commit.

## Site filters

"Loopt nu" (kind=series) is collapsed by default (state remembered). **Weekly items (kind=weekly) are shown as a
normal event on every day they run** (app.js `expandWeekly`, 6 weeks ahead, user wish Dec 2026: "Eten" must list
all food places on each day) – there is no separate "Vaste prik" list any more. Days/time are parsed from the
subtitle "Elke wo, do 12:00–14:00 · …" – keep that format in scrapers and recurring.json. Don't add a weekly
item that an aggregator already lists per day (Zaal 100: jazzin has wo/do separately → recurring.json only ma).
**Layout (user choice Dec 2026, mix of sketches A and C)**: slim header (date + title that names the current
view/period, a **Filters button** with badge = number of active filters – in every view –, 🔍 opens the search row,
removable pills for active filters), **bottom tab bar** Lijst · Week · Pils · Bewaard (own view `?view=bewaard`:
only starred events from today on, filters don't apply; floating pill ≥ 900 px), and a **filter sheet** (swipe
down to close on phones) with Wanneer, Wat, Clubavonden, Prijs, Plekken, Weergave and a live "Toon N events"
button. All filter choices incl. Wanneer are remembered (localStorage). Design: **beeld** (default),
**compact** or **programma** (`?design=`, remembered). Programma = the unslopped variant (made with the unslop
plugin by @heydamir, CC BY 4.0): warm paper/ink chrome, mono time column, category dot, posters carry the colour; its CSS
is one block at the end of style.css – Beeld and Compact stay untouched. The list starts today (past days of yesterday's data are hidden).
Per day, timed events come first; date-only events (all_day) follow under a small "Tijd nog onbekend" heading
(user wish Dec 2026: they cluttered the top of each day). Better still: get the time from the source – many
venue pages show it (see `_cards.fetch_detail_times`, Lofi via its Weeztix shop JSON).
**Language switch** (user wish Dec 2026): filter sheet → "Taal · Language" (Nederlands / English, remembered,
`?lang=en`). The site's own text is written in Dutch and translated by `tr()` via `EN_TEXT` in app.js (also used by
map.js); static text in index.html is marked `data-t` / `data-t-aria` / `data-t-title` / `data-t-ph`. Switching reloads
the page (dates via Intl `en-GB`). Event titles/descriptions stay as the venue wrote them; `localText()` only translates
our own "Elke wo, do …" subtitles and "gratis". New UI text: write it in Dutch and add the English to `EN_TEXT`.
Quick periods, categories, venues (+ ★ favourites), search, a **"€0 Gratis" toggle** (combines with
everything, remembered) and a **club switch** (Aan / Alleen / Uit,
stored in localStorage). `guess_category` only says "club" for real club words (clubnacht, DJ, techno…),
not for a bare "club" (Club Amsterdam Klezmer, book club).

## Pils (tab 3, replaced the event map Dec 2026)

Crowd-sourced beer prices: "what does a vaasje cost in every café in Amsterdam" (user idea Dec 2026; the event
map was hardly used – it is kept on branch `bewaard/eventkaart-2026-12` to restore). `?view=pils` (old `?view=kaart`
links land here too; internal view id stays "map"). `app.js` lazy-loads Leaflet 1.9.4 + `site/pils/config.js` +
`site/pils.js` – in the background ~1.5 s after the agenda shows (`preloadPils`, also cafés/prices/map style; skipped with data saver), so the tab opens fast. Agenda filters/search are hidden in this view. Details and setup: `pils/README.md`.
- Cafés: `site/pils/places.json` (~770; OSM amenity=bar|pub|biergarten|nightclub + craft=brewery with a name, plus
  the agenda's own venues from venues.json – Pllek, Paradiso, … are often tagged restaurant/theatre in OSM – with
  id "u-"+uuid5; seeded by `pils/fetch_places.py`, OSM addr:* → "addr"; ODbL attribution) + cafés visitors add
  (Supabase `places`). The header button reads "+ Plek toevoegen".
- Prices: Supabase (`pils/schema.sql`): anyone may INSERT (no accounts), nobody may update/delete; the owner sets
  `hidden = true` afterwards. Sizes vaasje 25 cl (default) and fluitje 20 cl only – no pint (always cheaper per ml).
  Price € 1–15, happy-hour flag, optional brand, "Klopt nog" = a confirming report. Limits in a trigger: 20/hour per
  IP hash, same café+size once per 10 min, 5 new cafés/hour. Map/list show `pils_prices` = median (percentile_disc)
  of the last 10 visible reports per café/size within 18 months. Ranking/colour use price per litre of the café's best
  size (so a fluitje counts by volume) but show the real price ("fl" = fluitje); no per-litre toggle, no "nearby"
  (user wish Dec 2026). Colour buckets in €/l: < 12, 14, 16, 18, ≥ 18. Adding = the "+" in the header (search a
  café → price form; "Café staat er niet bij?" → tap the map; long-press works too).
- `site/pils/config.js` holds the REST base + public anon key (safe to publish); empty = read-only cafés.
  The update workflow pings the API daily so the free project doesn't pause.
- Visitor text (café names, brands) is only ever set with textContent.
- Typing on phones (app.js `fixViewport`): while the keyboard is open (`html.kb-open`, `--kb`, `--vvh` from visualViewport)
  the café/filter sheets sit on top of the keyboard and the focused field scrolls into view; the tab bar hides.
  Fields focus inside the tap (iOS only opens the keyboard then); Enter: price/brand → Opslaan, note → name, name → Plaatsen,
  café search → closes the keyboard. While a new price is typed (`.pricing`) notes/recent reports hide so the form fits.
- Design (Dec 2026, unslop direction A + B/D): calm light base map in every theme = OpenFreeMap "positron" vector
  tiles drawn by MapLibre GL 4.7.1 inside Leaflet (`site/vendor/leaflet-maplibre-gl.js`, vendored) with blue water /
  green parks, locked to Amsterdam + margin (`BOUNDS` in pils.js, minZoom 11; user wish Dec 2026); fallback OSM raster with a CSS filter. Flat white price tags, price text in the bucket colour, no legend; cafés without a price are quiet grey
  dots, shown only with the "Alle cafés" switch next to Kaart/Top (off by default, remembered as pilsAll; search still finds every café) (user wish Dec 2026); search hits get a name tag. Prices older than a year are faded ("laatst gemeld in
  <maand>"). Café sheet (Dec 2026): half height, the café gets a dark tag on the map and is panned above the sheet; big price in the bucket colour + 'vaasje · <brand of the latest report>' (else '25 cl'), no counts/ranking; buttons 'Klopt nog ✓' / 'Andere prijs' in a soft beer yellow (no black); the form (price field, Vaasje/Fluitje switch, Happy hour + '+ Merk' chips, Opslaan disabled until a valid amount) is open at once for cafés without a price; route/share/close icons; share link ?view=pils&cafe=<id>. After a report: the price tag flashes and the sheet asks "Notitie achterlaten?" (placeholder "I got absolutely plastered here", ≤ 140 chars, no links) then "Je naam erbij?" (optional, remembered as pilsName) – both skippable; notes live in Supabase `notes` (pils/notes.sql, also in schema.sql; insert-only, 10/hour per IP hash, one per café per 10 min, view `pils_notes`); the café sheet shows the latest note as a quote under the price and the others under "Meer notities", with name but no date. Until the table exists (`notesOn` probe) the note step is skipped and a toast is shown instead. Optional ◎ button shows the phone's location as a dot
  (nothing stored). A one-time intro (app.js `ANNOUNCE`, remembered in localStorage): a card with a big NIEUW → "Laat zien" dims the page and puts a pulsing spotlight + "Tik op Pils" on the Pils tab → the map opens and four short tour cards with a small picture each explain it (map, tap a price, add a price, Top; Volgende or swipe; `TOUR`). Already on Pils: the tour starts at once and a dot on the
  Pils tab until it has been opened.
  Pils opens on the map (user wish Dec 2026); the second segment "Top" is a plain ranked list "Goedkoop bier vind je
  hier" (ten cheapest with address, colour only on the podium prices; the chalkboard was dropped), "Net gemeld"
  (latest reports), then the rest. The search bar only shows on the map. No attribution over the map: it sits at the bottom of the Bewaard view
  (`#map-credits`, agreed with them by the user), and the agenda footer is hidden in the Pils view.

`venues.json` (venue coordinates) is still kept up to date for the agenda data (`unmapped_venues`), but no view
shows it any more.

## App, share link, dedupe, notifications

- **Not indexed** (user wish Dec 2026): `<meta name="robots" content="noindex, nofollow">` in index.html
  (a robots.txt would not work: Pages serves the site under /amsterdam-agenda/, not the domain root).
- **Installable app (PWA)**: `site/manifest.webmanifest`, `site/icons/`, `site/sw.js` (network-first for
  same-origin files, cached copy offline; map tiles/fonts are not cached by us). Footer shows install tips
  (+ an install button where the browser fires `beforeinstallprompt`). Bump `CACHE` in sw.js only when the
  cache layout changes – content updates arrive anyway (network-first).
- **Share button**: the standard share icon under each event's ☆ (list + map sheet; side by side in compact)
  opens the phone's share sheet (`navigator.share({url})` – only the link, no pre-written message); without
  Web Share (most desktops) it opens WhatsApp (`wa.me/?text=<url>`). User wish Dec 2026. The Spotify/YouTube
  listen links were removed on request.
- **Past events**: events that started > 2 h ago are hidden (`isOver` in app.js) unless their `end` is still
  ahead; series and all-day items stay for the whole day.
- **Dedupe** (`run.py: dedupe`): exact duplicates, then cross-source merges: same venue (incl. venues.json
  aliases), same day, ≤ 90 min apart, `similar_titles()`. The venue's own scraper beats `AGGREGATORS`
  (jazzin, amsterdamalternative, instagram); price/image/subtitle are filled in from the dropped copy.
  Two items from the **same** source are never merged (matinee + evening shows).
- **Broken-source notification**: status.json keeps `fail_streak` per source; `notify.py` (workflow step,
  `GH_TOKEN`) opens one issue labelled `bron-kapot` when a source failed ≥ 2 runs in a row, comments when
  a new one breaks, closes it when all work again. `python notify.py --dry-run` prints the text.
- `MAY_BE_EMPTY = True` on a module: 0 events is not an error (small venues with empty agendas).
- **Quality check** (QA.md): `overrides.json` corrections per event id are applied after every scrape
  (`run.apply_overrides`; invalid ones are ignored, `hide` drops the event). Every event carries `added`
  (first-seen date); the daily Claude task reviews events added since `_last_review`. Systematic errors are
  fixed in scrapers/base rules instead. Venues marked "buiten Amsterdam" in venues.json are dropped.

## Quirks worth remembering

- jazzin renumbered all its events on 2026-12-05 → jazzin ids are a hash of venue + start + title
  (not the native id), so overrides keep working; exact repeats in its feed are dropped.
- De Balie `vo.date_time_raw` says `+00:00` but is local time → `parse_iso(…, assume_local=True)`.
- Melkweg `isPublished: false` means "ticket sale closed" (sold out/cancelled), not hidden.
- Paradiso GraphQL: `site=paradisoNederlands`, paginate with `searchAfter` = last `sort`;
  public token from paradiso.nl JS (use approved by the user).
- De Nieuwe Anita homepage grid is unreliable → REST list + detail pages (weekday pins the year).
- Peppered theatres list tour dates elsewhere; `data-event-start` on order buttons is exact.
- Rialto 'verwacht' programs are placeholders (00:00, location "Onbekend.") → not events.
- jazzin's De Richel data was wrong (invented café nights, duplicate titles) → `richel.py` (WP REST
  `evenementen` + detail pages for time/price); De Richel is in `jazzin.OWN_SCRAPER_VENUES`.
- Melkweg serves GitHub Actions an empty 200 page → `melkweg.URLS` tries /en/ and no-www too, then falls back
  to `snapshots/melkweg.json` (≤ 3 days old), which the daily Claude task writes with
  `python -m scrapers.melkweg --snapshot` (Melkweg doesn't block the cloud session).
- Workflow guard: GitHub starts cron jobs hours late; scheduled runs proceed unless data/events.json was
  already generated today (Amsterdam). Quote step names that contain a colon (YAML!).
- Lofi's JSON-LD has dates only; times come from its Weeztix shop: `weeztix.shop/<code>` 302 →
  `shop.weeztix.com/<uuid>` → public JSON `shop.api.openticket.tech/<uuid>/data` (`Client.redirect_target`).
- Boom Chicago sells via FareHarbor (JS widget, no open feed) → its dated specials stay date-only.
- '23:59' starts (Nachbar, Paradiso, Melkweg club nights) are the venues' own notation for "from midnight".
- Radar descriptions: only clear phrases count as free ("donation", "free entry"); "collecting
  DONATIONS for …" (plural, a donation drive) does not.
