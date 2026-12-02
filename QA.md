# Daily quality check (scheduled Claude task, after the Instagram step)

Goal: every event on the site has the right **category**, a clean **title**, the right **status**, and
no duplicates or wrong items (regular cinema screenings, events elsewhere, non-events). Quality first.

## What to review

`data/events.json` → events with `added` later than `overrides.json → _last_review` (new since the last
check). Print them compactly per source:
`id | date time | category | kind | status | title | subtitle | venue | price`.
Glance over the rest of each touched source too when something looks systematically off.

## How to judge (only from the event itself – title, subtitle, price, venue; open the event URL when unsure)

- **category**: film | music | club | talk | theatre | jazz | food | other (see CLAUDE.md). Typical slips:
  aggregators (jazzin, amsterdamalternative) put everything under their default; workshops/markets/quizzes
  are `other`; dinner shows with a band can stay music/jazz, community dinners are `food`; a DJ night or
  party is `club`, a concert with a band at 19:30 is `music`; comedy/cabaret/kleinkunst is `theatre`;
  readings/lezingen/salons/podcasts are `talk`; screenings incl. Q&A are `film`.
- **title**: no "UITVERKOCHT:", "(sold out)", ticket-shop noise, emoji walls, ALL-CAPS only when it is the
  act's name; keep the act's own spelling.
- **status**: sold out / cancelled / moved when the title, subtitle or event page says so.
- **duplicates**: same event twice (same source twice, or the same event at a sister venue) → hide the
  copy, keep the one from the venue's own scraper.
- **not wanted**: regular cinema screenings (CLAUDE.md ground rules), events outside Amsterdam, private
  hire, online-only, "save the date" placeholders → hide.

## How to fix

1. **One event** → `overrides.json → events["<id>"] = {<field>: <value>, "why": "…", "by": "qa YYYY-MM-DD",
   "was": {<old values>}}` or `{"hide": true, "why": …}`. Never invent facts (no guessed times/prices).
2. **Same mistake repeatedly from one source** → fix the scraper rule (with a test in tests/), like the
   Westergas hall → category rule or the "house" genre rule in `base.guess_category`. If the fix is not
   obvious, list it in the report instead.
3. `python -m pytest -q` and `python run.py --only <changed sources>` (or the full run) must pass;
   check the log line "applied N overrides".
4. Set `_last_review` to today, `git checkout -- data/`, commit (`QA <date>: N fixes`) and push.

## Report (Dutch, short)

Number of new events reviewed, fixes per kind (category / title / status / hidden), rule fixes made,
and anything you were unsure about (with link) so the user can decide.
