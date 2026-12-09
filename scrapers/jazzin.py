"""jazzin.amsterdam – jazz aggregator (Bimhuis, Kompaszaal, Zaal 100, Café de Pianist, Splendor, ...).

Source: the Next.js RSC payload on the homepage (`self.__next_f.push([1, "..."])` chunks) contains
clean event objects {calendar, title, date, time, venue, site, price, address, id, end_date, ...}.
The event's venue is the real venue (not 'jazzin'). ~1 month ahead.
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime, time

from .base import Event, clean, collapse_recurring, local, make_id, parse_hhmm

NAME = "jazzin"
VENUE = "jazzin.amsterdam"
HOMEPAGE = "https://jazzin.amsterdam/"
# venues that have their own scraper → skip here to avoid near-duplicates with different titles
OWN_SCRAPER_VENUES = {"melkweg", "occii", "de nieuwe anita", "paradiso", "tolhuistuin", "bitterzoet",
                      "ot301", "de balie", "felix meritis", "rode hoed", "de rode hoed", "pakhuis de zwijger",
                      "splendor", "badhuistheater", "mike's badhuistheater", "nachbar", "skatecafe", "garage noord",
                      "mezrab", "de brakke grond", "brakke grond", "carré", "koninklijk theater carré", "radion",
                      "lofi", "thuishaven", "vrankrijk", "joe's garage", "tolhuistuin", "mkz", "molli chaoot",
                      "theater de richel", "theatercafé de richel", "de richel", "bimhuis",
                      "maloe melo", "comedy café", "comedy cafe", "het concertgebouw", "concertgebouw",
                      "waterhole", "bourbon street", "marktkantine", "q-factory", "cinetol",
                      "de roode bioscoop", "roode bioscoop"}
# spelling variants seen in the feed
VENUE_ALIASES = {"theatercafé de richel": "Theater De Richel", "theater de richel": "Theater De Richel",
                 "cafe rivièra": "Café Rivièra", "café rivièra": "Café Rivièra"}


def fetch(client, today: date) -> str:
    return client.get_text(HOMEPAGE)


def _rsc_text(html: str) -> str:
    chunks = re.findall(r'self\.__next_f\.push\(\[1,\s*("(?:[^"\\]|\\.)*")\]\)', html)
    return "".join(json.loads(c) for c in chunks)


def extract_events(html: str) -> list[dict]:
    text = _rsc_text(html)
    dec = json.JSONDecoder()
    out, seen = [], set()
    for m in re.finditer(r'\{"calendar":"jazz', text):
        try:
            obj, _ = dec.raw_decode(text, m.start())
        except ValueError:
            continue
        if obj.get("id") in seen or not obj.get("date"):
            continue
        seen.add(obj.get("id"))
        out.append(obj)
    return out


DANCE_CLASS = re.compile(r"\b(classes|crash course|dansles|les en vrijdansen|dance class)\b", re.I)


def _category(title: str) -> str:
    # Zaal 100 lists its restaurant nights here ('Restaurant: Yayang' on Wednesdays) → food
    if re.match(r"\s*(restaurant|eetcaf[eé]|volkskeuken|voku)\b", title, re.I):
        return "food"
    # Kompaszaal lists swing dance lessons ('Kick-Off Weekly Classes', 'Lindy Hop Crash Course')
    if DANCE_CLASS.search(title) and not re.search(r"\b(concert|live)\b", title, re.I):
        return "other"
    return "jazz"


def parse(raw: str, today: date) -> list[Event]:
    out = []
    seen: set[str] = set()
    for o in extract_events(raw):
        venue = clean(o.get("venue")) or VENUE
        if venue.casefold() in OWN_SCRAPER_VENUES:
            continue
        venue = VENUE_ALIASES.get(venue.casefold(), venue)
        d = date.fromisoformat(o["date"][:10])
        try:
            t = parse_hhmm(o.get("time") or "")
        except ValueError:
            t = None
        start = local(datetime.combine(d, t or time(0, 0)))
        end = None
        if o.get("end_date"):
            try:
                end = local(datetime.combine(date.fromisoformat(o["end_date"][:10]), time(23, 59)))
            except ValueError:
                end = None
        title = clean(o.get("title"))
        if len(re.sub(r"[^\w]", "", title)) < 2:
            # jazzin sometimes has '?' as title; the venue link usually carries it: '/event/30-11-2026-goeie-zin/'
            slug = (o.get("site") or "").rstrip("/").rsplit("/", 1)[-1]
            slug = re.sub(r"^\d{1,2}-\d{1,2}-\d{4}-|-\d+$", "", slug).replace("-", " ").strip()
            if len(slug) < 2 or re.fullmatch(r"[\d ]+", slug):
                continue
            title = slug[:1].upper() + slug[1:]
        price = clean(str(o.get("price") or "")) or None
        if price and re.fullmatch(r"\d+(?:[.,]\d{1,2})?", price) and price not in ("0",):
            price = f"€ {price.replace('.', ',')}"   # jazzin sometimes gives a bare number ('10')
        status = ("cancelled" if re.search(r"cancel|afgelast", title, re.I)
                  else "sold_out" if re.search(r"sold ?out|uitverkocht", title, re.I) else "normal")
        # 'Henny Vonk - UITVERKOCHT' → the status says it; keep the title (and so the id) stable
        title = re.sub(r"\s*[-–|:(]*\s*\b(sold ?out|uitverkocht)\b\s*[!)]*\s*$", "", title, flags=re.I) or title
        eid = make_id(NAME, venue, start.isoformat(), title)
        if eid in seen:          # jazzin sometimes lists the same gig twice
            continue
        seen.add(eid)
        out.append(Event(
            # jazzin renumbers its events now and then (all ids changed on 2026-12-05), which
            # orphaned overrides → id from venue + start + title instead of the native id
            id=eid,
            title=title,
            subtitle=None,  # address omitted: the venue name is enough on a phone
            venue=venue,
            start=start,
            end=end if end and end > start else None,
            all_day=t is None,
            url=o.get("site") or HOMEPAGE,
            # Zaal 100 lists its restaurant nights here ('Restaurant: Yayang' on Wednesdays) → food
            category=_category(title),
            status=status,
            price="gratis" if price and price.lower() in ("free", "gratis", "€0", "0") else price,
        ))
    return collapse_recurring(out, NAME)
