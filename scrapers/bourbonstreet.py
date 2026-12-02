"""Bourbon Street (blues & live music club, Leidsebuurt) – a band every night.

Source: the agenda page /shows/ (only the current week is published), div.agenda-item: 'Thu | 3 | December' + h3.agenda-title + '23:00 - 03:00'
(see _cards.py). The page shows the coming weeks; each night is one event.
"""
from __future__ import annotations

import re
from datetime import date

from ._cards import fetch_cards, parse_cards

NAME = "bourbonstreet"
VENUE = "Bourbon Street"
HOMEPAGE = "https://www.bourbonstreet.nl/shows/"
SELECTOR = "div.agenda-item"


def fetch(client, today: date) -> str:
    return fetch_cards(client, HOMEPAGE, SELECTOR)


def parse(raw: str, today: date):
    return parse_cards(raw, today, NAME, VENUE, title_sel=".agenda-title",
                       category_fn=lambda t, text: "jazz" if re.search(r"\bjazz\b", f"{t} {text[:200]}", re.I) else "music")
