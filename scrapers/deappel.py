"""de Appel (contemporary art, Tolstraat 160): performances, screenings, talks. Source: agenda HTML
cards div.teaser-event (see _cards.py). Exhibitions spanning days become kind=series."""
from __future__ import annotations

import re
from datetime import date

from ._cards import fetch_cards, parse_cards

NAME = "deappel"
VENUE = "De Appel"
HOMEPAGE = "https://www.deappel.nl/nl/events/"
SELECTOR = "div.teaser-event"


def fetch(client, today: date) -> str:
    return fetch_cards(client, HOMEPAGE, SELECTOR)


def _category(title: str, text: str) -> str:
    t = f"{title} {text[:200]}"
    if re.search(r"\bfilm|screening|vertoning", t, re.I):
        return "film"
    if re.search(r"performance", t, re.I):
        return "theatre"
    if re.search(r"talk|lezing|gesprek|conversation|lecture|reading", t, re.I):
        return "talk"
    return "other"


def parse(raw: str, today: date):
    # dates read '04.12.2026, 12:00–18:00'; long-running items ('03.10.2024–17.12.2026', archive hours)
    # start in the past and fall outside the window; online-only presentations are skipped
    return parse_cards(raw, today, NAME, VENUE, title_sel=".teaser-event__title", category_fn=_category,
                       numeric_dates=True, skip=lambda title, text: bool(re.search(r"\bonline\b", text, re.I)))
