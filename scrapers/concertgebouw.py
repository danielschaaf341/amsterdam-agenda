"""Het Concertgebouw. Source: server-rendered cards on /concerten-en-tickets?page=N (15 per page):
h3 title + <time datetime="2026-12-02T11:30:00.000Z" class="c-card-event-and-series__time"> (UTC) + link.
fetch() keeps only the card HTML per page; ~6 pages cover the 6-week window.
"""
from __future__ import annotations

import re
from datetime import date
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from .base import Event, clean, local, make_id, parse_iso

NAME = "concertgebouw"
VENUE = "Het Concertgebouw"
HOMEPAGE = "https://www.concertgebouw.nl/concerten-en-tickets"
MAX_PAGES = 6


def _card(time_el):
    el = time_el
    for _ in range(10):
        el = el.parent
        if el is None:
            return None
        if el.find("h3") and el.find("a", href=True):
            return el
    return None


def fetch(client, today: date) -> list[str]:
    pages, seen = [], set()
    for n in range(1, MAX_PAGES + 1):
        soup = BeautifulSoup(client.get_text(HOMEPAGE + (f"?page={n}" if n > 1 else "")), "html.parser")
        cards = []
        for t in soup.select("time.c-card-event-and-series__time[datetime]"):
            c = _card(t)
            if c is not None and id(c) not in seen:
                seen.add(id(c))
                a, h3 = c.find("a", href=True), c.find("h3")
                # minimal card: keeps the fixture small but still carries status words like 'uitverkocht'
                mini = BeautifulSoup("<div></div>", "html.parser")
                div = mini.div
                div.append(mini.new_tag("time", attrs={"datetime": t["datetime"], "class": "c-card-event-and-series__time"}))
                h = mini.new_tag("h3"); h.string = clean(h3.get_text(" ")); div.append(h)
                div.append(mini.new_tag("a", href=a["href"]))
                p = mini.new_tag("p"); p.string = clean(c.get_text(" "))[:300]; div.append(p)
                cards.append(str(div))
        if not cards:
            break
        pages.append("\n".join(cards))
    if not pages:
        raise RuntimeError("no concert cards on Concertgebouw agenda")
    return pages


def parse(raw: list[str], today: date) -> list[Event]:
    out, ids = [], set()
    for page in raw:
        for card in BeautifulSoup(page, "html.parser").find_all(recursive=False):
            t = card.select_one("time.c-card-event-and-series__time[datetime]")
            h3 = card.find("h3")
            a = card.find("a", href=True)
            if not (t and h3 and a):
                continue
            start = local(parse_iso(t["datetime"].replace(".000Z", "+00:00").replace("Z", "+00:00")))
            title = clean(h3.get_text(" "))
            url = urljoin(HOMEPAGE, a["href"])
            eid = make_id(NAME, f"{a['href'].rstrip('/').rsplit('/', 1)[-1]}-{start:%Y%m%d%H%M}")
            if eid in ids:
                continue
            ids.add(eid)
            text = clean(card.get_text(" "))
            out.append(Event(
                id=eid, title=title, venue=VENUE, start=start, url=url,
                category="jazz" if re.search(r"\bjazz\b", text, re.I) else "music",
                price="gratis" if re.search(r"\bgratis\b", title, re.I) else None,
                status="sold_out" if re.search(r"\buitverkocht\b", text, re.I) else
                "cancelled" if re.search(r"\b(geannuleerd|afgelast)\b", text, re.I) else "normal",
            ))
    return out
