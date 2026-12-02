"""Bitterzoet (Spuistraat 2) – concerts and club nights, seven days a week.

bitterzoet.com answers 403 and Ticketswap/Bandsintown block bots, but the venue's own ticket shop
bitterzoet.weticket.io links a public WeTicket RSS feed of upcoming events → see _weticket.py.
Concerts that Paradiso also lists are merged by run.py's cross-source dedupe.
"""
from __future__ import annotations

from datetime import date

from ._weticket import feed_url, parse_feed

NAME = "bitterzoet"
VENUE = "Bitterzoet"
HOMEPAGE = "https://bitterzoet.weticket.io/"
FEED = feed_url("019e1cb6-ef30-7b15-b930-b3372013b381")


def fetch(client, today: date) -> str:
    return client.get_text(FEED)


def parse(raw: str, today: date):
    return parse_feed(raw, NAME, VENUE)
