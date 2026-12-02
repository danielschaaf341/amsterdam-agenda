#!/usr/bin/env python3
"""Open / update / close one GitHub issue about broken sources (run by the workflow after run.py).

A source that failed in FAIL_RUNS consecutive runs (status.json → fail_streak) is listed in an open issue
with label "bron-kapot"; GitHub e-mails the repo owner about new issues and comments. When nothing is
broken any more, the issue is closed with a comment. Uses the gh CLI (GH_TOKEN from the workflow).

python notify.py           # act
python notify.py --dry-run # only print what it would do
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FAIL_RUNS = 2
LABEL = "bron-kapot"
TITLE = "⚠ Bronnen kapot in de agenda"


def broken(status: dict) -> list[tuple[str, dict]]:
    return sorted(((k, v) for k, v in status.get("venues", {}).items()
                   if not v.get("disabled") and v.get("error") and v.get("fail_streak", 0) >= FAIL_RUNS),
                  key=lambda kv: kv[1].get("name", kv[0]).lower())


def body(items: list[tuple[str, dict]], generated: str) -> str:
    lines = [f"Deze bronnen zijn **{FAIL_RUNS}× of vaker op rij mislukt** (stand van {generated[:16].replace('T', ' ')}).",
             "De site toont nog hun events van de laatste geslaagde run (“(oud)” in de voettekst).", "",
             "| bron | keer op rij | laatst gelukt | fout |", "|---|---|---|---|"]
    for key, v in items:
        err = (v.get("error") or "").replace("|", "/").replace("\n", " ")[:160]
        lines.append(f"| [{v.get('name', key)}]({v.get('url', '')}) (`{key}`) | {v.get('fail_streak')} | "
                     f"{(v.get('last_success') or 'nooit')[:10]} | {err} |")
    lines += ["", "Deze issue wordt automatisch bijgewerkt en gesloten zodra alles weer werkt."]
    return "\n".join(lines)


def gh(*args: str, input_text: str | None = None) -> str:
    return subprocess.run(["gh", *args], input=input_text, text=True, capture_output=True, check=True).stdout


def main(dry: bool) -> int:
    status = json.loads((ROOT / "data" / "status.json").read_text(encoding="utf-8"))
    items = broken(status)
    if dry:
        print(body(items, status.get("generated", "")) if items else "niets kapot")
        return 0
    try:
        gh("label", "create", LABEL, "--color", "d6402b", "--description", "Een agenda-bron werkt niet", "--force")
    except subprocess.CalledProcessError:
        pass
    found = json.loads(gh("issue", "list", "--label", LABEL, "--state", "open", "--json", "number,body", "--limit", "5"))
    issue = found[0] if found else None
    if items:
        text = body(items, status.get("generated", ""))
        if not issue:
            gh("issue", "create", "--title", TITLE, "--label", LABEL, "--body-file", "-", input_text=text)
            print("issue aangemaakt")
        else:
            old_keys = {line.split("(`")[1].split("`)")[0] for line in issue["body"].splitlines() if "(`" in line}
            new_keys = {k for k, _ in items}
            gh("issue", "edit", str(issue["number"]), "--body-file", "-", input_text=text)
            if new_keys - old_keys:   # comment only when something new broke (→ a new e-mail)
                gh("issue", "comment", str(issue["number"]), "--body",
                   "Nieuw kapot: " + ", ".join(sorted(new_keys - old_keys)))
            print("issue bijgewerkt")
    elif issue:
        gh("issue", "close", str(issue["number"]), "--comment", "Alle bronnen werken weer ✔")
        print("issue gesloten")
    return 0


if __name__ == "__main__":
    sys.exit(main("--dry-run" in sys.argv))
