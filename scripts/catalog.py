"""Refresh the small, keyless AniList cold-start cache. Python 3.11+, curl, Pillow."""

import concurrent.futures as futures, io, json, re, subprocess, time
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

root = Path("public")
for folder in ("art", "catalog", "stills"):
    (root / folder).mkdir(parents=True, exist_ok=True)
Path("src/data").mkdir(parents=True, exist_ok=True)
now = datetime.now(timezone.utc)
season = ["WINTER", "SPRING", "SUMMER", "FALL"][(now.month - 1) // 3]
hero = [113415, 101922, 154587, 171018, 16498]
staples = hero + [
    151807,
    127230,
    145064,
    21,
    11061,
    1735,
    1535,
    21459,
    20958,
    1,
    21507,
    136804,
    110277,
    178788,
    142329,
    166240,
    129874,
    110349,
    164212,
    137822,
    20954,
    99426,
    104578,
    151970,
    161645,
    11757,
    21087,
    120377,
    153518,
    110349,
    11061,
    101759,
    140439,
    20464,
    116589,
    269,
    176496,
    16424,
    154965,
    11061,
    140883,
    116674,
    132405,
    101925,
    16498,
    11061,
    100166,
]
core = "id type isAdult title{english romaji native} synonyms description format status episodes duration averageScore genres startDate{year month day} season seasonYear bannerImage coverImage{extraLarge large color} trailer{id site} nextAiringEpisode{episode airingAt}"
extra = (
    "characters(perPage:12,sort:[ROLE,RELEVANCE]){edges{node{name{full} image{large}} voiceActors(language:JAPANESE){name{full} languageV2 image{large}}}} streamingEpisodes{title thumbnail} airingSchedule(perPage:50){nodes{airingAt episode}} relations{edges{relationType node{"
    + core
    + "}}} recommendations(perPage:12,sort:RATING_DESC){nodes{mediaRecommendation{"
    + core
    + "}}}"
)


def curl(url, *args):
    return subprocess.check_output(
        ["curl", "-fLsS", "--compressed", "--max-time", "28", url, *args], stderr=subprocess.DEVNULL
    )


def ani(query):
    for n in range(3):
        try:
            result = json.loads(
                curl(
                    "https://graphql.anilist.co",
                    "-H",
                    "Content-Type: application/json",
                    "--data-raw",
                    json.dumps({"query": "query { " + query + " }"}),
                )
            )
            if result.get("data"):
                return result["data"]
            print(str(result)[:200])
            break
        except Exception as e:
            if n == 0:
                print("AniList request delayed", str(e)[:90], flush=True)
            time.sleep(4 + n * 4)
    return {}


def save(path, raw):
    path.write_text(json.dumps(raw, ensure_ascii=False, separators=(",", ":")))


def image(item):
    url, path, maxw = item
    if path.exists():
        return True
    if not url or not url.startswith("https:"):
        return False
    try:
        pic = Image.open(io.BytesIO(curl(url))).convert("RGB")
        if pic.width < 100:
            return False
        if maxw:
            pic.thumbnail((maxw, maxw * 2), Image.Resampling.LANCZOS)
        pic.save(path, "WEBP", quality=92 if not maxw else 86, method=4)
        return True
    except Exception:
        return False


def page(sort, per=38):
    return f"Page(perPage:{per}){{media(isAdult:false,type:ANIME,{sort}){{{core}}}}}"


feeds = {}
catalog = {}
genres = []


def add(name, items):
    feeds[name] = []
    for s in items:
        if s["isAdult"] or s.get("type") != "ANIME":
            continue
        catalog[s["id"]] = s
        feeds[name].append(s["id"])


params = {
    "featured": "id_in:" + str(list(dict.fromkeys(staples))),
    "trending": "sort:TRENDING_DESC,status_in:[FINISHED,RELEASING],popularity_greater:240000",
    "seasonal": f"sort:POPULARITY_DESC,season:{season},seasonYear:{now.year}",
    "browse": "sort:POPULARITY_DESC",
    "new": "sort:START_DATE_DESC,status_in:[FINISHED,RELEASING],popularity_greater:3000",
}
a = ani("GenreCollection " + " ".join([k + ":" + page(v, 50) for k, v in list(params.items())[:3]]))
genres = [g for g in a.get("GenreCollection", []) if g != "Hentai"]
b = ani(" ".join([k + ":" + page(v, 50) for k, v in list(params.items())[3:]]))
for k, v in params.items():
    data = (a | b).get(k) or ani("res:" + page(v, 50)).get("res", {})
    add(k, data.get("media", []))
if not catalog:
    raise RuntimeError("Cannot refresh AniList cache")
feeds.pop("featured", None)
# Showcase a mix of genres from the current trending pool before continuing in rank order.
highlights = [151807, 127230, 154587, 21, 16498, 101922, 161645, 11061, 97940]
feeds["trending"] = list(
    dict.fromkeys([i for i in highlights if i in feeds["trending"]] + feeds["trending"])
)
feeds["recommended"] = list(
    dict.fromkeys(feeds["trending"][9:16] + feeds["seasonal"][8:] + feeds["trending"][:9])
)
print("Trending:", [(i, catalog[i]["title"]["english"]) for i in feeds["trending"][:21]], flush=True)
print("Season:", season, now.year, "records", len(catalog), "genres", genres, flush=True)
posters = list(catalog)
banners = list(
    dict.fromkeys(
        hero + feeds["trending"][:22] + feeds["browse"][:24] + feeds["seasonal"][:18] + feeds["new"][:16]
    )
)
details = list(
    dict.fromkeys(
        hero
        + feeds["trending"][:8]
        + feeds["browse"][:6]
        + [151807, 127230, 145064, 16498, 154587, 171018, 110277, 129874]
    )
)
photos = [(catalog[i]["coverImage"]["extraLarge"], root / f"art/p{i}.webp", 460) for i in posters] + [
    (catalog[i]["bannerImage"], root / f"art/b{i}.webp", 0) for i in banners if i in catalog
]
with futures.ThreadPoolExecutor(10) as pool:
    jobs = [pool.submit(image, item) for item in photos]
    for start in range(0, len(details), 3):
        ids = [i for i in details[start : start + 3] if not (root / f"catalog/{i}.json").exists()]
        if not ids:
            continue
        response = ani(
            " ".join(
                "a"
                + str(i)
                + ":Media(type:ANIME,id:"
                + str(i)
                + ",isAdult:false){"
                + core
                + " "
                + extra
                + "}"
                for i in ids
            )
        )
        for i in ids:
            row = response.get("a" + str(i))
            if not row:
                continue
            if len(row["streamingEpisodes"]) > 150:
                row["streamingEpisodes"] = row["streamingEpisodes"][:100]
            for clip in row["streamingEpisodes"][: 28 if i in hero else 4]:
                match = re.match(r"^(?:Episode|E)\s*(\d+)", clip["title"] or "")
                if match and clip.get("thumbnail"):
                    jobs.append(
                        pool.submit(
                            image,
                            (clip["thumbnail"], root / f"stills/{i}-{int(match.group(1))}.webp", 480),
                        )
                    )
            save(root / f"catalog/{i}.json", row)
        time.sleep(0.4)
    print("Cached artwork:", sum(j.result() for j in jobs), flush=True)
clips = {
    i: [int(p.stem.split("-")[-1]) for p in (root / "stills").glob(str(i) + "-*.webp")] for i in details
}
snapshot = dict(
    catalog=list(catalog.values()),
    feeds=feeds,
    genres=genres,
    featured=[i for i in hero if i in catalog],
    posters=[i for i in posters if (root / f"art/p{i}.webp").exists()],
    banners=[i for i in banners if (root / f"art/b{i}.webp").exists()],
    details=[i for i in details if (root / f"catalog/{i}.json").exists()],
    clips=clips,
)
snapshot["captured"] = int(now.timestamp() * 1000)
save(Path("src/data/library.json"), snapshot)
subprocess.run(["python", "scripts/seasons.py"], check=True)
search = root / "catalog/search.json"
items = json.loads(search.read_text()) if search.exists() else []
if len(items) < 3000:
    for group in range(len(items) // 100, 30):
        request = " ".join(
            f"p{n}:Page(page:{n},perPage:50){{media(type:ANIME,isAdult:false,sort:POPULARITY_DESC){{id title{{english romaji native}} synonyms coverImage{{large}} averageScore}}}}"
            for n in range(2 * group + 1, 2 * group + 3)
        )
        data = ani(request)
        if not data:
            break
        for pg in data.values():
            items += pg["media"]
        time.sleep(0.5)
    save(search, items)
    print("Search index", len(items))
