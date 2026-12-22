"""Playwright browser checks against production assets. No running dev server needed."""

from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
import mimetypes, sys

base = Path(sys.argv[1] if len(sys.argv) > 1 else "dist").resolve()
shots = Path("/tmp/flex-review")
shots.mkdir(exist_ok=True)


def assets(route):
    u = urlparse(route.request.url)
    if u.netloc != "localhost":
        return route.abort()
    if u.path.startswith("/api/"):
        return route.fulfill(status=403, body="")
    f = base / u.path.lstrip("/")
    if not f.is_file():
        f = base / "index.html"
    return route.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or "application/octet-stream")


def page(browser, w=1440, h=900, route="/en"):
    p = browser.new_page(viewport={"width": w, "height": h}, is_mobile=w < 600, has_touch=w < 600)
    p.on("pageerror", lambda exc: print("ERROR:", exc))
    p.route("**/*", assets)
    p.set_default_timeout(4200)
    p.goto("http://localhost" + route, wait_until="domcontentloaded")
    p.wait_for_selector("main")
    return p


def snap(p, name, ms=520):
    p.wait_for_timeout(ms)
    p.evaluate(
        """async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).filter(i=>{let b=i.getBoundingClientRect();return b.left<innerWidth&&b.top<innerHeight&&b.bottom>0}).map(i=>i.decode().catch(()=>{})))}"""
    )
    p.wait_for_timeout(100)
    bounds = p.evaluate(
        """()=>({width:innerWidth,scroll:document.body.scrollWidth,focus:document.activeElement.getAttribute('data-focus'),hero:document.querySelector('.hero')?.offsetHeight,poster:document.querySelector('.card')?.offsetWidth})"""
    )
    print(name, bounds, flush=True)
    assert bounds["scroll"] <= bounds["width"] + 1
    p.screenshot(path=shots / (name + ".png"))


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for w, h in (
            (1440, 900),
            (390, 844),
            (1280, 800),
            (820, 1060),
            (1920, 1080),
            (600, 800),
            (320, 712),
        ):
            p = page(browser, w, h)
            snap(p, "home" + str(w))
            p.close()
        browser.close()
