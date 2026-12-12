"""Per-topic performance aggregated from real evaluations (never estimated or invented)."""
import re
from collections import defaultdict
from datetime import datetime
from typing import Iterable

WEAK_BELOW = 60.0  # overall score (0-100) under which a topic counts as "needs work"


def normalize_topic(raw: str) -> str:
    """Topic labels from the model are free text ('pandas: loading and inspecting data'); keep the stable head."""
    head = re.split(r"\s*[:–—]\s*|\s+-\s+", (raw or "").strip(), maxsplit=1)[0]
    head = re.sub(r"\s+", " ", head).strip(" .,-")
    return head[:60] or "General"


def aggregate(rows: Iterable[tuple[str, float, datetime]]) -> list[dict]:
    """rows: (raw topic, overall score 0-100, when). Returns topics sorted weakest first."""
    groups: dict[str, list[tuple[float, datetime, str]]] = defaultdict(list)
    for raw, score, when in rows:
        name = normalize_topic(raw)
        groups[name.lower()].append((score, when, name))
    out = []
    for items in groups.values():
        items.sort(key=lambda x: x[1])
        scores = [i[0] for i in items]
        out.append({
            "topic": items[-1][2],  # most recent spelling
            "attempts": len(items),
            "average": round(sum(scores) / len(scores), 1),
            "latest": round(scores[-1], 1),
            "first": round(scores[0], 1),
            "last_seen": items[-1][1],
        })
    out.sort(key=lambda t: (t["average"], -t["attempts"]))
    return out


def weak_topics(rows: Iterable[tuple[str, float, datetime]], limit: int = 5) -> list[str]:
    return [t["topic"] for t in aggregate(rows) if t["average"] < WEAK_BELOW][:limit]
