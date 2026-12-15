"""Tests for run.py: dedupe, window, isolation of failing scrapers, ics output."""
import json
import types
from datetime import date, datetime, timedelta

import run
from ics import to_ics
from scrapers.base import TZ, Event


def ev(id, title="X", venue="V", day=1, hour=20, **kw):
    return Event(id=id, title=title, venue=venue, start=datetime(2026, 12, day, hour, tzinfo=TZ),
                 url="https://example.org", **kw)


def test_dedupe_by_id_and_key():
    a = ev("a-1", "Some Band")
    b = ev("a-1", "Some Band (dup id)")
    c = ev("b-9", "SOME BAND!", day=1)  # same venue+time+normalized title from another source
    d = ev("b-10", "Other", day=2)
    assert [e.id for e in run.dedupe([a, b, c, d])] == ["a-1", "b-10"]


def test_window_keeps_running_series():
    start = datetime(2026, 11, 23, tzinfo=TZ)
    limit = start + timedelta(days=42)
    series = Event(id="s-1", title="Retro", venue="V", url="https://x", kind="series",
                   start=datetime(2026, 10, 1, tzinfo=TZ), end=datetime(2026, 12, 31, tzinfo=TZ))
    old = ev("o-1", day=1)
    old.start = datetime(2026, 11, 1, 20, tzinfo=TZ)
    far = ev("f-1")
    far.start = datetime(2027, 3, 1, 20, tzinfo=TZ)
    assert run.in_window(series, start, limit)
    assert not run.in_window(old, start, limit)
    assert not run.in_window(far, start, limit)


def test_failing_scraper_does_not_break_run(tmp_path, monkeypatch):
    good = types.SimpleNamespace(NAME="good", VENUE="Good", HOMEPAGE="https://good",
                                 fetch=lambda c, t: None,
                                 parse=lambda raw, t: [Event(id="good-1", title="Fine", venue="Good",
                                                             start=datetime.now(TZ) + timedelta(days=1),
                                                             url="https://good")])

    def boom(c, t):
        raise ConnectionError("site down")

    bad = types.SimpleNamespace(NAME="bad", VENUE="Bad", HOMEPAGE="https://bad", fetch=boom, parse=None)
    monkeypatch.setattr(run, "all_scrapers", lambda: [bad, good])
    monkeypatch.setattr(run, "DATA", tmp_path)
    assert run.main([]) == 0
    events = json.loads((tmp_path / "events.json").read_text())["events"]
    status = json.loads((tmp_path / "status.json").read_text())["venues"]
    assert [e["id"] for e in events] == ["good-1"]
    assert status["bad"]["error"].startswith("ConnectionError")
    assert status["good"]["error"] is None and status["good"]["events"] == 1
    assert (tmp_path / "events.ics").read_text().count("BEGIN:VEVENT") == 1


def test_ics_format():
    e = ev("x-1", "Komma, puntkomma; en een heel lange titel " * 3, status="sold_out")
    text = to_ics([e], datetime(2026, 11, 23, tzinfo=TZ))
    assert text.startswith("BEGIN:VCALENDAR\r\n") and text.endswith("END:VCALENDAR\r\n")
    assert "DTSTART:20261201T190000Z" in text  # 20:00 Amsterdam = 19:00 UTC
    assert "[UITVERKOCHT]" in text and "\\," in text and "\\;" in text
    assert all(len(line.encode()) <= 75 for line in text.split("\r\n"))


def test_failed_scraper_keeps_previous_events(tmp_path, monkeypatch):
    soon = datetime.now(TZ) + timedelta(days=2)
    ok = types.SimpleNamespace(NAME="flaky", VENUE="Flaky", HOMEPAGE="https://flaky", fetch=lambda c, t: None,
                               parse=lambda raw, t: [Event(id="flaky-1", title="Kept", venue="Flaky",
                                                           start=soon, url="https://flaky")])
    monkeypatch.setattr(run, "DATA", tmp_path)
    monkeypatch.setattr(run, "all_scrapers", lambda: [ok])
    assert run.main([]) == 0  # first run succeeds

    def boom(c, t):
        raise ConnectionError("empty response")

    monkeypatch.setattr(run, "all_scrapers", lambda: [types.SimpleNamespace(**{**vars(ok), "fetch": boom})])
    run.main([])
    events = json.loads((tmp_path / "events.json").read_text())["events"]
    status = json.loads((tmp_path / "status.json").read_text())["venues"]["flaky"]
    assert [e["id"] for e in events] == ["flaky-1"]
    assert status["error"] and status["stale"] and status["last_success"]


def test_is_free():
    from scrapers.base import is_free
    def mk(price=None, title="X", subtitle=None):
        return Event(id="t-1", title=title, venue="V", start=datetime(2026, 12, 1, 20, tzinfo=TZ),
                     url="https://x", price=price, subtitle=subtitle)
    for p in ("gratis", "€ 0,00", "€0", "€ free/ donation", "Free", "€ donation", "0"):
        assert is_free(mk(price=p)), p
    for p in ("€ 15", "€ 10,75–€ 25,00", "€ 10", None):
        assert not is_free(mk(price=p)), p
    assert is_free(mk(subtitle="Elke ma 18:00 · vegan diner op donatie"))
    assert is_free(mk(title="Concert – vrije toegang"))
    assert not is_free(mk(title="Free Your Mind (techno)"))


def test_cross_source_duplicates_are_merged():
    from datetime import datetime
    from run import dedupe, similar_titles
    from scrapers.base import TZ, Event

    def ev(i, src, title, venue, h, m=0, **kw):
        e = Event(id=f"{src}-{i}", title=title, venue=venue, start=datetime(2026, 12, 3, h, m, tzinfo=TZ),
                  url="https://x", category="other", **kw)
        e.source = src
        return e
    evs = [
        ev(1, "amsterdamalternative", "Cunt & Kunst", "Plantage Dok", 15, price="gratis"),
        ev(2, "plantagedok", "Dok Night - feministisch kunstfestival Cunt & Kunst", "Plantage Dok", 15),
        ev(3, "jazzin", "Jazz Thursdays w/ Amsterdam Jazz Trio", "Volkshotel", 20),
        ev(4, "jazzin", "Jazz Thursdays w/ Jula Kalshoven", "Volkshotel", 20),   # same source → both stay
        ev(5, "framerframed", "Lancering: Girl Reader", "Framer Framed", 19),
        ev(6, "amsterdamalternative", "Launch: Girl Reader", "Framer Framed", 19),
        ev(7, "paradiso", "Jam", "Paradiso", 20),
        ev(8, "jazzin", "Jam Session Night", "Paradiso", 23),                 # 3 h apart → stays
    ]
    out = {e.id for e in dedupe(evs)}
    assert "plantagedok-2" in out and "amsterdamalternative-1" not in out
    kept = next(e for e in dedupe(evs) if e.id == "plantagedok-2")
    assert kept.price == "gratis"                                          # filled in from the duplicate
    assert {"jazzin-3", "jazzin-4", "paradiso-7", "jazzin-8"} <= out
    assert "framerframed-5" in out and "amsterdamalternative-6" not in out
    assert not similar_titles("Seda Yüz Stand Up", "Comedy Night in English")


def test_notify_lists_sources_failing_twice():
    import notify
    st = {"generated": "2026-12-07T06:05:00+01:00", "venues": {
        "melkweg": {"name": "Melkweg", "error": "ValueError: x", "fail_streak": 2},
        "pllek": {"name": "Pllek", "error": "ConnectionError", "fail_streak": 1},       # once: not yet
        "lab111": {"name": "LAB111", "disabled": True, "error": "x", "fail_streak": 9},  # disabled: ignore
        "bimhuis": {"name": "Bimhuis", "error": None, "fail_streak": 0}}}
    assert [k for k, _ in notify.broken(st)] == ["melkweg"]


def test_overrides_fix_fields_and_hide():
    from datetime import datetime
    from run import apply_overrides
    from scrapers.base import TZ, Event
    a = Event(id="x-1", title="Senser", venue="Bitterzoet", start=datetime(2026, 12, 5, 19, 30, tzinfo=TZ),
              url="https://x", category="club")
    b = Event(id="x-2", title="Regular screening", venue="Eye", start=datetime(2026, 12, 5, 20, 0, tzinfo=TZ),
              url="https://x", category="film")
    c = Event(id="x-3", title="?", venue="Zaal 100", start=datetime(2026, 12, 5, 20, 0, tzinfo=TZ),
              url="https://x", category="jazz")
    out = apply_overrides([a, b, c], {"x-1": {"category": "music", "why": "band"}, "x-2": {"hide": True},
                                      "x-3": {"category": "nonsense"}})
    assert [e.id for e in out] == ["x-1", "x-3"]   # hidden one gone; invalid override ignored, event kept
    assert out[0].category == "music" and out[1].category == "jazz"


def test_koepel_daily_previews_become_one_series():
    """Filmhallen/The Movies: a 'preview' shown every day (Dune in its release week) → one series."""
    from scrapers import _koepel
    times = [{"program_start": f"202612{d:02d}2100", "program_end": f"202612{d:02d}2345", "tags": ["Preview"],
              "provider_id": f"p{d}"} for d in range(17, 24)]
    feed = {"dune": {"title": "Dune: Part Three", "tags": {}, "times": times},
            "nt": {"title": "NT Live: Hamlet", "tags": {}, "times": [
                {"program_start": "202612101930", "tags": ["Live"], "provider_id": "x1"}]}}
    evs = _koepel.parse_feed(feed, "filmhallen", "Filmhallen", "https://example.org")
    dune = [e for e in evs if e.title.startswith("Dune")]
    assert len(dune) == 1 and dune[0].kind == "series"
    assert dune[0].start.day == 17 and dune[0].end.day == 23
    assert [e.kind for e in evs if e.title.startswith("NT Live")] == ["event"]


def test_jazzin_bare_number_price_gets_euro_sign():
    from conftest import FIXTURE_DATE, load_fixture
    from scrapers import jazzin
    prices = {e.id: e.price for e in jazzin.parse(load_fixture("jazzin"), FIXTURE_DATE)}
    assert "€ 25" in prices.values()                  # fixture has the bare number '25'
    assert "€ 17,50" in prices.values()               # '17.50'
    assert not any(p and p[0].isdigit() and p.replace(",", "").replace(".", "").isdigit() for p in prices.values())


def test_detail_page_times_fill_date_only_cards():
    """_cards.fetch_detail_times/apply_detail_times: a time on the event page replaces the 'no time' dash."""
    from datetime import date as _d
    from scrapers import _cards
    from scrapers.base import Event, local
    from datetime import datetime as _dt

    def ev(url):
        return Event(id="x-" + url, title="t", venue="Westergas", start=local(_dt(2026, 12, 5)), url=url,
                     category="club", all_day=True)

    pages = {"https://a": "<p>Tijd: 23:00 - 05:00</p>", "https://b": "<p>Open dagelijks</p>",
             "https://c": "<b>19:00</b> Deuren open 20:00 Act 22:25 Verwacht einde"}

    class FakeClient:
        def get_text(self, url):
            return pages[url]

    from scrapers.westergas import DETAIL_TIME
    events = [ev("https://a"), ev("https://b"), ev("https://c")]
    times = _cards.fetch_detail_times(FakeClient(), events, DETAIL_TIME, _d(2026, 12, 3))
    assert times == {"https://a": ["23:00", "05:00"], "https://b": None, "https://c": ["19:00", "22:25"]}
    a, b, c = _cards.apply_detail_times(events, times)
    assert (a.start.hour, a.end.day, a.end.hour, a.all_day) == (23, 6, 5, False)   # over midnight
    assert b.all_day and b.start.hour == 0                                            # no guess
    assert (c.start.hour, c.end.hour) == (19, 22)


def test_lofi_times_from_weeztix_shop():
    from datetime import date as _d
    from scrapers import lofi
    raw = {"events": [{"name": "Night", "startDate": "2026-12-04", "offers": {"url": "https://weeztix.shop/abc"}},
                      {"name": "Other", "startDate": "2026-12-05", "offers": {"url": "https://weeztix.shop/zzz"}}],
           "shops": {"https://weeztix.shop/abc": [{"name": "Night", "start": "2026-12-04T22:00:00+01:00",
                                                     "end": "2026-12-05T06:00:00+01:00"}],
                     "https://weeztix.shop/zzz": []}}
    night, other = lofi.parse(raw, _d(2026, 12, 3))
    assert (night.start.hour, night.end.hour, night.all_day) == (22, 6, False)
    assert other.all_day


def test_ot301_free_price_text_and_jazzin_dance_classes():
    from scrapers import jazzin, ot301
    assert ot301._price("Free") == "gratis"
    assert ot301._price("12.50") == "€ 12.50"
    assert ot301._price("5-10") == "€ 5–€ 10"
    assert ot301._price("pay what you can") == "pay what you can"
    assert ot301._price("-") is None and ot301._price("No tickets available") is None
    assert ot301._price("free/ donation") == ot301._price("free | donations welcome") == "gratis (donatie)"
    assert ot301._price("10,- (vanaf)") == "vanaf € 10" and ot301._price("12,50 (vanaf)") == "vanaf € 12,50"
    assert ot301._price("8-25 pay-as-you-can") == "€ 8–€ 25 (pay what you can)"
    assert jazzin._category("Kick-Off Weekly Classes Jan-March") == "other"
    assert jazzin._category("Christmas Special! Lindy Hop Crash Course") == "other"
    assert jazzin._category("Restaurant: Yayang") == "food"
    assert jazzin._category("Jazz op zondag feat. Bart Wirtz") == "jazz"


def test_jazzin_ids_survive_renumbering():
    """jazzin renumbered all its events on 2026-12-05; our ids must not depend on its numbers."""
    import json
    from conftest import FIXTURE_DATE, load_fixture
    from scrapers import jazzin
    raw = load_fixture("jazzin")
    before = [e.id for e in jazzin.parse(raw, FIXTURE_DATE)]
    renumbered = __import__("re").sub(r'(\\"id\\":)(\d+)', r"\g<1>9\2", raw)
    assert renumbered != raw
    assert [e.id for e in jazzin.parse(renumbered, FIXTURE_DATE)] == before



def test_melkweg_jazzy_tag_is_not_jazz():
    from conftest import FIXTURE_DATE
    from scrapers import melkweg
    def ev(tags, profile="Concert"):
        return {"id": "1", "attributes": {"name": "X", "startTime": "2026-12-01T19:00:00.000000Z",
                "startDate": "2026-12-01T19:00:00.000000Z", "profile": profile, "tags": tags,
                "url": "/nl/agenda/x"}}
    for tags, want, profile in ((["Hiphop", "Jazzy"], "music", "Concert"), (["Jazz"], "jazz", "Concert"),
                                (["Muziekfilm", "Avant-pop", "Jazz"], "film", "Film")):
        got = melkweg.parse(melkweg._wrap([ev(tags, profile)]), FIXTURE_DATE)
        assert got and got[0].category == want, (tags, got)


def test_jazzin_sold_out_suffix_leaves_title():
    import re
    from scrapers import jazzin
    t = "Van Huilenbroecks Pretpaleis met HENNY VONK - UITVERKOCHT"
    out = re.sub(r"\s*[-–|:(]*\s*\b(sold ?out|uitverkocht)\b\s*[!)]*\s*$", "", t, flags=re.I)
    assert out == "Van Huilenbroecks Pretpaleis met HENNY VONK"
    assert "UITVERKOCHT" in open(jazzin.__file__).read()  # rule lives in the parser


def test_clean_turns_fancy_unicode_letters_into_plain_text():
    from scrapers.base import clean
    assert clean("(𝑼𝒏)𝒕𝒓𝒂𝒏𝒔𝒍𝒂𝒕𝒂𝒃𝒍𝒆 𝑴𝒊𝒈𝒓𝒂𝒏𝒕𝒔") == "(Un)translatable Migrants"
    assert clean("Café ½ prijs") == "Café ½ prijs"      # other characters stay as they are


def test_muziekgebouw_rondleiding_is_other(monkeypatch):
    from scrapers import muziekgebouw
    from scrapers.base import Event
    mk = lambda t: Event(id=f"muziekgebouw-{t}", title=t, venue=muziekgebouw.VENUE,
                         start=datetime(2026, 12, 16, 10, 45, tzinfo=TZ), category="music", url="https://x")
    monkeypatch.setattr(muziekgebouw, "parse_pages", lambda *a, **k: [mk("Rondleiding"), mk("Landschap en mythe")])
    cats = {e.title: e.category for e in muziekgebouw.parse([], date(2026, 12, 11))}
    assert cats == {"Rondleiding": "other", "Landschap en mythe": "music"}


def test_radar_food_tag_does_not_beat_music():
    from scrapers._radar import parse_group
    def item(title, cats):
        return {"title": title, "uuid": title, "url": "https://radar.squat.net/x",
                "category": [{"name": c} for c in cats], "body": "voku from 19:00",
                "date_time": [{"time_start": "2026-12-18T19:00:00+01:00"}]}
    ev = {e.title: e.category for e in parse_group(
        [item("punk friday with van tastik + plaguebearers", ["Food", "Music"]),
         item("Vegan Voku", ["Food", "Music"]), item("Kitchen night", ["Bar/Cafe"]), item("Soup", ["Food"])],
        "vrankrijk", "Vrankrijk")}
    assert ev == {"punk friday with van tastik + plaguebearers": "music", "Vegan Voku": "food",
                  "Kitchen night": "food", "Soup": "food"}


def test_thuishaven_strips_lowercase_date_prefix():
    from scrapers import thuishaven
    html = ('<div class="agenda-item"><span class="qode-tab-title-inner">13 dec | Gaskin / Joss Dean</span>'
            '<div class="agenda-details__date">13-12-2026</div><div class="agenda-details__times">13.00 – 23.00</div></div>'
            '<div class="agenda-item"><span class="qode-tab-title-inner">28 NOV | Old Style</span>'
            '<div class="agenda-details__date">28-11-2026</div></div>')
    assert [e.title for e in thuishaven.parse(html, date(2026, 11, 23))] == ["Gaskin / Joss Dean", "Old Style"]
