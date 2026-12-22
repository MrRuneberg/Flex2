"""Index same-format AniList prequels and sequels. No title-based season guessing."""

from pathlib import Path
import json

path = Path("src/data/library.json")
lib = json.loads(path.read_text())
lib.setdefault("captured", round(path.stat().st_mtime * 1000))
records = {s["id"]: s for s in lib["catalog"]}
links = []
for id in lib["details"]:
    top = json.loads((Path("public/catalog") / f"{id}.json").read_text())
    if top["format"] not in ["TV", "TV_SHORT", "ONA"]:
        continue
    group = {id}
    for edge in top["relations"]["edges"]:
        nxt = edge["node"]
        if (
            edge["relationType"] not in ["SEQUEL", "PREQUEL"]
            or nxt.get("isAdult")
            or nxt.get("type") != "ANIME"
            or nxt["format"] != top["format"]
        ):
            continue
        records.setdefault(nxt["id"], nxt)
        group.add(nxt["id"])
    for chain in links.copy():
        if group.intersection(chain):
            group.update(chain)
            links.remove(chain)
    if len(group) > 1:
        links.append(group)
lib["series"] = [sorted(g) for g in links]
lib["catalog"] = list(records.values())
path.write_text(json.dumps(lib, ensure_ascii=False, separators=(",", ":")))
print("Indexed", len(lib["series"]), "AniList season groups")
