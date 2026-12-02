"""Build the public example index used to validate a request before quota admission."""

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUESTIONS = ROOT / "site/practice/questions"
INDEX = ROOT / "supabase/functions/coach-turn/catalog.json"


def catalog_entry(question):
    # The browser uses its lossless JSON serializer for published 64-bit integer cases.
    words = [[item["input"], item["output"]] for item in question["examples"]]
    cases = [[row["input"], row["expected"]] for row in question["cases"]]
    raw = json.dumps([words, cases], ensure_ascii=False, separators=(",", ":")).encode()
    return {
        "version": hashlib.sha256(raw).hexdigest(),
        "count": len(question["cases"]),
        "pair": [
            i
            for i, case in enumerate(question["cases"])
            if question["id"] == "0002-peak-signal-window" and case["input"][1] == 2
        ],
    }


def build_index():
    questions = (json.loads(path.read_bytes()) for path in sorted(QUESTIONS.glob("*.json")))
    return {question["id"]: catalog_entry(question) for question in questions}


if __name__ == "__main__":
    INDEX.write_text(json.dumps(build_index(), indent=2) + "\n", encoding="utf-8")
