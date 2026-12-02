"""De Roode Bioscoop (Haarlemmerplein) – small concerts, cabaret, salons and film, most nights.
Source: /programma, div.agenda-item: 'Wo 02 dec | 20:00 uur | € 18,00 | title | type' (see _cards.py)."""
from __future__ import annotations

import re
from datetime import date

from ._cards import fetch_cards, parse_cards

NAME = "roodebioscoop"
VENUE = "De Roode Bioscoop"
HOMEPAGE = "https://www.roodebioscoop.nl/programma"
SELECTOR = "div.agenda-item"


def _category(title: str, text: str) -> str | None:
    t = text.lower()
    if re.search(r"\bfoyer\b|expositie|tentoonstelling", t):
        return "other"
    if re.search(r"\bfilm\b|filmhuis|vertoning", t):
        return "film"
    if re.search(r"\bjazz\b", t):
        return "jazz"
    if re.search(r"cabaret|theater|voorstelling|kleinkunst|toneel|comedy", t):
        return "theatre"
    if re.search(r"lezing|salon|gesprek|talk|boek|literatuur", t):
        return "talk"
    return None


def fetch(client, today: date) -> str:
    return fetch_cards(client, HOMEPAGE, SELECTOR)


def parse(raw: str, today: date):
    return parse_cards(raw, today, NAME, VENUE, title_sel=".agenda-item-title", default_category="music",
                       category_fn=_category)
