"""Splendor (musicians' collective, Nieuwe Uilenburgerstraat) – a concert almost every night.
Source: their Stager ticket shop JSON-LD (see _stager.py); the site's agenda links to it."""
from __future__ import annotations

from datetime import date

from ._stager import fetch_shop, parse_shop

NAME = "splendor"
VENUE = "Splendor"
HOMEPAGE = "https://splendor.stager.co/shop/default"


def fetch(client, today: date) -> list[dict]:
    return fetch_shop(client, HOMEPAGE)


def parse(raw: list[dict], today: date):
    return parse_shop(raw, NAME, VENUE, club=False, default_category="music")
