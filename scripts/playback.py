"""Browser playback tests using a locally generated color field and isolated API fixtures.
Run after a production build. Requires Python Playwright and ffmpeg (or imageio-ffmpeg).
The fixture never ships to clients and cannot establish remote availability.
"""

import json, shutil, subprocess, tempfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from ui import page, snap


def generate(work):
    binary = shutil.which("ffmpeg")
    if not binary:
        import imageio_ffmpeg

        binary = imageio_ffmpeg.get_ffmpeg_exe()
    args = [
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x182036:s=320x180:r=24:d=30",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=44100:cl=stereo:d=30",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "ultrafast",
        "-g",
        "48",
        "-c:a",
        "aac",
        "-hls_time",
        "2",
        "-hls_list_size",
        "0",
        "-hls_segment_filename",
        str(work / "s%02d.ts"),
        "-f",
        "hls",
        str(work / "pl.m3u8"),
    ]
    subprocess.run([binary] + args, check=True)


def verify(browser, work):
    p = page(browser, 1280, 800)
    failed = []
    seen = set()
    p.on("pageerror", lambda exc: failed.append(str(exc)))

    def sources(route):
        # One blocked frame followed by a valid HLS provider in the same track.
        data = {
            "episodeNumber": 1,
            "tracks": [
                {
                    "track": v,
                    "providers": [
                        {"provider": "bee", "servers": [{"embed": {"url": "https://strm.cx/sample"}}]},
                        {
                            "provider": "sun",
                            "servers": [
                                {"streams": [{"url": "https://media.example/hls.m3u8", "format": "hls"}]}
                            ],
                            "subtitles": [
                                {
                                    "file": "https://media.example/test.srt",
                                    "language": "English",
                                    "default": True,
                                }
                            ],
                            "skipTimes": {"Intro": [0, 5]},
                        },
                    ],
                }
                for v in ["sub", "dub"]
            ],
            "providerOrder": ["bun", "sun"],
        }
        body = (
            json.dumps({"type": "data", "nodes": []})
            + "\n"
            + json.dumps({"type": "chunk", "id": 5, "data": data})
        )
        route.fulfill(content_type="application/x-ndjson", body=body)

    def blocked(route):
        seen.add("sandbox")
        route.fulfill(
            content_type="text/html",
            body='<script>parent.postMessage("Sandbox not allowed.","*")</script>',
        )

    def media(route):
        name = Path(urlparse(route.request.url).path).name
        if name == "sub.vtt":
            body = "1\r\n00:00:00,001 --> 00:00:29,000\r\nCaption fixture\n"
            mime = "text/vtt"
            seen.add("captions")
        else:
            mime = "application/vnd.apple.mpegurl" if name.endswith(".m3u8") else "video/mp2t"
            body = (work / name).read_bytes()
            seen.add("playlist" if name.endswith(".m3u8") else "segment")
        route.fulfill(
            status=200, body=body, headers={"Access-Control-Allow-Origin": "*", "Content-Type": mime}
        )

    p.route("**/api/relay?*", sources)
    p.route("https://strm.cx/**", blocked)
    p.route("https://*.keeply.top/**", media)
    p.locator(".play-action").first.click()
    p.locator(".transport").wait_for(timeout=12000)
    p.wait_for_function("""()=>document.querySelector('video')?.currentTime>0.5""", timeout=12000)
    p.wait_for_function(
        """()=>document.querySelector('.caption-output').textContent.includes('Caption fixture')"""
    )
    p.keyboard.press("Space")
    p.wait_for_function("document.querySelector('video').paused")
    p.keyboard.press("ArrowRight")
    p.wait_for_function("document.querySelector('video').currentTime>9")
    p.keyboard.press("m")
    p.wait_for_function("document.querySelector('video').muted")
    snap(p, "player-transport", 180)
    p.locator(".source-trigger").click()
    snap(p, "player-providers")
    assert "Sandbox blocked" in p.locator("dialog").inner_text()
    assert "Ready" in p.locator("dialog").inner_text()
    p.get_by_text("Dub", exact=True).click()
    p.get_by_role("button", name="Sun", exact=True).click()
    p.locator(".transport").wait_for(timeout=12000)
    p.wait_for_function("document.querySelector('video').currentTime>9", timeout=12000)
    p.keyboard.press("i")
    p.locator("dialog").wait_for()
    p.keyboard.press("Escape")
    p.wait_for_timeout(230)
    p.keyboard.press("e")
    p.locator(".shelf-tile").first.wait_for()
    snap(p, "player-shelf")
    p.keyboard.press("Escape")
    p.wait_for_timeout(160)
    p.keyboard.press("Escape")
    p.wait_for_url("**/en")
    p.locator("[data-rail=up-next]").wait_for()
    p.locator(".play-action").first.click()
    p.get_by_text("Start over", exact=True).wait_for()
    snap(p, "player-resume")
    p.get_by_text("Start over", exact=True).click()
    p.locator(".transport").wait_for(timeout=10000)
    p.evaluate("document.querySelector('video').currentTime=29.75")
    p.get_by_text("Play next", exact=True).wait_for(timeout=8000)
    snap(p, "player-end")
    assert seen == {"sandbox", "playlist", "segment", "captions"}
    assert not failed, failed
    print(
        "Local sub/dub, HLS playlist, segments, sandbox refusal, failover, cues, transport, resume and next passed."
    )
    p.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        work = Path(temp)
        generate(work)
        browser = pw.chromium.launch()
        verify(browser, work)
        browser.close()
