"""Real Chromium UI test against an isolated launcher backend; no game mutations."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import sync_playwright

BASE = Path(__file__).resolve().parents[1]
ART = BASE / "test-artifacts"
ART.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="crew-ui-") as tmp:
    env = {**os.environ, "CREW_NEXT_DATA_DIR": tmp,
           "CREW_LEGACY_DATA_DIR": str(Path(tmp) / "legacy")}
    js = "import {createServer} from './src/main.mjs';const {url}=await createServer();console.log(url);"
    server = subprocess.Popen(["node", "--input-type=module", "-e", js], cwd=BASE,
                              env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        url = server.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:"), "Isolated backend not started"
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe")
            page = browser.new_page(viewport={"width": 1280, "height": 850})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(url, wait_until="domcontentloaded")
            page.locator('[data-tab="forever"]').click()
            page.locator('[data-tab="addons"]').click()
            page.locator(".forever-store-card").nth(11).wait_for()
            page.locator(".forever-store-card img.loaded").nth(3).wait_for(timeout=45000)
            page.screenshot(path=str(ART / "forever-061-discover.png"))
            count = page.locator("#foreverAddonHeading").inner_text()
            print("Catalog heading:", count)
            page.locator("#foreverAddonSearch").fill("Questie")
            page.locator(".forever-store-title").filter(has_text="Questie").first.wait_for()
            page.locator(".forever-store-title").first.click()
            page.locator("#foreverDetails").wait_for(state="visible")
            page.locator("#foreverDetailsGallery .forever-thumb").first.wait_for()
            page.locator("#foreverDetailPreview img.loaded").wait_for(timeout=45000)
            page.screenshot(path=str(ART / "forever-061-details.png"))
            print("Detail screenshots:", page.locator("#foreverDetailsGallery .forever-thumb").count())
            page.locator("#foreverDetailsClose").click()
            page.locator("#foreverAddonSource").select_option("CurseForge")
            page.locator("#foreverAddonSearch").fill("Auctionator")
            card = page.locator(".forever-store-card").filter(has=page.locator(".forever-store-title", has_text="Auctionator")).first
            card.locator("img.loaded").wait_for(timeout=45000)
            card.locator(".forever-store-title").click()
            page.locator("#foreverDetailPreview img.loaded").wait_for(timeout=45000)
            assert page.locator("#foreverDetailsGallery .forever-thumb").count() >= 2
            assert "Auction" in page.locator("#foreverDetailsReadme").inner_text()
            page.screenshot(path=str(ART / "forever-063-curseforge.png"))
            page.locator("#foreverDetailsClose").click()
            page.locator("#foreverAddonSource").select_option("Wago")
            page.locator("#foreverAddonSearch").fill("Bartender4")
            card = page.locator(".forever-store-card").filter(has=page.locator(".forever-store-title", has_text="Bartender4")).first
            card.locator("img.loaded").wait_for(timeout=45000)
            card.locator(".forever-store-title").click()
            page.locator("#foreverDetailPreview img.loaded").wait_for(timeout=45000)
            assert len(page.locator("#foreverDetailsReadme").inner_text()) > 80
            page.locator("#foreverDetailsClose").click()
            page.locator("#foreverAddonSource").select_option("")
            page.locator("#foreverAddonSearch").fill("")
            page.locator("#foreverNext").click()
            assert page.locator("#foreverPageCount").inner_text().startswith("25")
            assert not errors, errors
            browser.close()
            print("PASS: actual browser, catalog, media, details, pagination")
    finally:
        server.terminate()
        server.wait(timeout=10)
