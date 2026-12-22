"""Browser interaction checks using only the shipped cache and explicit error responses."""

from ui import sync_playwright, page, snap


def test(browser):
    p = page(browser, 1340, 840)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.wait_for_timeout(500)
    assert p.locator(".card-art").first.get_attribute("aria-label")
    p.locator(".hero .save").click()
    assert p.locator(".hero .save").get_attribute("aria-pressed") == "true"
    p.reload()
    p.locator(".hero .is-saved").wait_for()
    p.locator(".top-tabs a").last.click()
    assert p.locator(".landscape").count() == 1
    p.locator(".saved-tools .save").click()
    p.get_by_text("No saved anime yet").wait_for()
    p.locator(".top-tabs a").first.click()
    p.mouse.move(0, 0)
    p.wait_for_timeout(550)

    def state():
        return p.evaluate(
            """[document.activeElement.dataset.focus,scrollY,document.querySelector('[data-rail]')?.scrollLeft,document.querySelector('.peek-panel h2')?.textContent]"""
        )

    p.keyboard.press("ArrowDown")
    p.wait_for_timeout(530)
    print("down", state())
    for _ in range(7):
        p.keyboard.press("ArrowRight")
        p.wait_for_timeout(260)
    p.wait_for_timeout(340)
    origin = state()
    print("right", origin)
    snap(p, "key-card")
    assert origin[2] > 0
    p.keyboard.press("Enter")
    p.wait_for_url("**/anime/*")
    p.wait_for_timeout(720)
    assert p.locator(".play-action").evaluate("(x)=>x===document.activeElement")
    p.keyboard.press("Escape")
    p.wait_for_url("**/en")
    p.wait_for_timeout(560)
    print("return", state())
    assert origin[0] == state()[0] and abs(origin[2] - state()[2]) < 5
    p.goto("http://localhost/en")
    p.locator(".hero .secondary").click()
    p.wait_for_url("**/anime/113415")
    snap(p, "detail-check", 750)
    p.get_by_role("button", name="More", exact=True).first.click()
    p.get_by_role("button", name="Less", exact=True).first.click()
    p.locator(".episode-section .picker-trigger").click()
    p.get_by_role("option", name="Season 2").click()
    assert "Season 2" in p.locator(".episode-section .picker-trigger").inner_text()
    p.locator(".episode-row").first.click()
    p.locator(".play-message").wait_for()
    p.get_by_role("button", name="Retry").click()
    p.locator(".play-message").wait_for()
    p.locator(".source-trigger").click()
    assert p.locator(".provider").count() > 0
    p.keyboard.press("Escape")
    p.wait_for_timeout(160)
    p.keyboard.press("Escape")
    p.wait_for_url("**/anime/113415")
    p.locator(".header-tools .icon").first.click()
    p.locator("input").first.fill("Demon Slayer")
    p.wait_for_timeout(900)
    print("matches", p.locator(".card-name").all_text_contents()[:3])
    assert p.locator(".card-name").first.inner_text().startswith("Demon Slayer")
    p.locator(".top-tabs a").nth(1).click()
    p.locator(".picker-trigger").click()
    p.get_by_role("option", name="Action", exact=True).click()
    p.wait_for_timeout(400)
    print("genre focus", p.evaluate("document.activeElement.className"))
    assert p.locator(".picker-trigger").inner_text() == "Action"
    p.locator(".header-tools .icon").last.click()
    p.locator(".settings .picker-trigger").first.click()
    p.get_by_role("option", name="Light", exact=True).click()
    assert p.locator("html").get_attribute("data-theme") == "light"
    p.keyboard.press("Escape")
    p.wait_for_timeout(400)
    assert not errors, errors
    p.close()
    p = page(browser, 390, 844)
    p.locator(".card-art").first.tap()
    p.locator(".preview-sheet .save").tap()
    p.locator(".preview-sheet .secondary").tap()
    p.wait_for_url("**/anime/*")
    p.wait_for_timeout(550)
    assert p.locator("dialog[open]").count() == 0
    p.go_back()
    p.wait_for_timeout(400)
    p.locator(".bottom-tabs a").last.tap()
    p.locator(".saved-tools .save").wait_for()
    p.close()
    print("Navigation checks passed.")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        test(browser)
        browser.close()
