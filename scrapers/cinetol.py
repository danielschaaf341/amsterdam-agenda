"""Cinetol (concerts, club nights, film, Tolstraat). Source: their Stager ticket shop JSON-LD."""
from __future__ import annotations

from datetime import date

from ._stager import fetch_shop, parse_shop

NAME = "cinetol"
VENUE = "Cinetol"
HOMEPAGE = "https://cinetol.stager.co/shop/cinetol-tickets"


def fetch(client, today: date) -> list[dict]:
    return fetch_shop(client, HOMEPAGE)


def parse(raw: list[dict], today: date):
    return parse_shop(raw, NAME, VENUE, club=True, default_category="music")
