"""Mediamatic (art, biotech, food; Dijksgracht). Source: events list HTML (see _cards.py).

Items: 'Performance: | Mediamatic Biotoop | <title> | 27 | Nov 2026 | 10 | Dec 2026' → ranges become series.
"""
from __future__ import annotations

import re
from datetime import date

from ._cards import apply_detail_times, fetch_cards, fetch_detail_times, parse_cards

NAME = "mediamatic"
VENUE = "Mediamatic"
HOMEPAGE = "https://www.mediamatic.net/en/events"
SELECTOR = "li.list__item"


# time on the event page for cards without one ('3 Dec 2026 19:00 -21:00')
DETAIL_TIME = '\\b\\d{1,2} [A-Z][a-z]{2} \\d{4} (\\d{1,2}:\\d{2})\\s*[-–]\\s*(\\d{1,2}:\\d{2})'


def fetch(client, today: date) -> dict:
    cards = fetch_cards(client, HOMEPAGE, SELECTOR)
    return {"cards": cards, "times": fetch_detail_times(client, _parse_cards(cards, today), DETAIL_TIME, today)}


def parse(raw, today: date):
    if isinstance(raw, str):   # old fixture format: cards only
        raw = {"cards": raw, "times": {}}
    return apply_detail_times(_parse_cards(raw["cards"], today), raw["times"])


def _parse_cards(raw: str, today: date):
    def cat(title, text):
        kind = text.split("|", 1)[0].lower()
        if re.search(r"dinner|diner|maal|food|lunch", f"{title} {kind}", re.I):
            return "food"
        if re.search(r"lecture|talk|presentation|conference|symposium", kind):
            return "talk"
        if re.search(r"performance|theat", kind):
            return "theatre"
        if re.search(r"film|screening", kind):
            return "film"
        return "other"
    # skip the permanent 'Open Daily Tours'
    return parse_cards(raw, today, NAME, VENUE, title_sel="h3", category_fn=cat,
                       skip=lambda title, text: "daily tours" in text.lower())
