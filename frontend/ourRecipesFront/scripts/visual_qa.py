"""Local-only visual and accessibility checks. See tests/visual-qa.md."""
import argparse
import json
import shutil
import sys
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
AXE = ROOT / "node_modules/axe-core/axe.min.js"
SCENARIOS = {
    "mobile": (390, 844, "day", "no-preference"),
    "evening": (390, 844, "evening", "reduce"),
    "desktop": (1366, 900, "day", "no-preference"),
    "narrow": (320, 740, "day", "reduce"),
}
RECIPE = {
    "id": 1, "telegram_id": 12, "title": "מרק עדשים", "raw_content": "מרק עדשים",
    "ingredients": [{"name": "עדשים", "quantity": 1, "unit": "כוס"}],
    "instructions": "שוטפים את העדשים\nמבשלים עשרים דקות", "servings": 4,
    "is_parsed": True, "parse_errors": [], "categories": [], "versions": [],
    "user_recipes": [], "created_at": "2026-01-01T10:00:00Z",
}
MENU = {
    "id": 1, "user_id": "1", "name": "ארוחת שבת", "meals": [], "total_servings": 4,
    "created_at": "2026-01-01T10:00:00Z", "dietary_type": "meat", "is_public": False,
}
ITEMS = {"מזווה": [
    {"id": 1, "ingredient_name": "עדשים", "quantity": "1 כוס", "is_checked": False},
    {"id": 2, "ingredient_name": "שמן זית", "quantity": "1 כף", "is_checked": False},
]}
AUTH = {"authenticated": True, "canEdit": True, "user_id": "1", "name": "דנה", "type": "telegram"}


def mock_request(route, origin):
    request = route.request
    url = urlsplit(request.url)
    if f"{url.scheme}://{url.netloc}" != origin:
        return route.abort()
    path = url.path
    if not path.startswith("/api/"):
        if request.method not in ("GET", "HEAD") or path.startswith("/_next/image"):
            return route.abort()
        return route.continue_()
    # Never send app requests to a real API, even when fixtures are missing.
    if path.startswith("/api/auth/"):
        return route.fulfill(json=AUTH)
    if path == "/api/recipes/search":
        return route.fulfill(json={"data": [RECIPE], "pagination": {"page": 1, "totalPages": 1, "totalItems": 1}})
    data = {
        "/api/recipes/12": RECIPE, "/api/menus": [MENU], "/api/menus/1": MENU,
        "/api/menus/1/shopping-list": ITEMS, "/api/menus/generate-preview": {"preview": {"meals": []}},
    }
    return route.fulfill(json={"data": data.get(path, [])})


def compare(reference, actual, tolerance):
    """Count pixels with any RGB channel differing by more than 12/255."""
    if not reference.exists():
        return {"failure": "missing reference"}
    with Image.open(reference) as before, Image.open(actual) as after:
        if before.size != after.size:
            return {"failure": "image dimensions changed"}
        diff = ImageChops.difference(before.convert("RGB"), after.convert("RGB"))
        r, g, b = diff.split()
        mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda value: 255 if value > 12 else 0)
        changed = mask.histogram()[255]
        ratio = changed / (before.width * before.height)
        result = {"changed": changed, "fraction": ratio}
        if changed:
            overlay = after.convert("L").convert("RGB")
            overlay.paste((224, 0, 93), mask=mask)
            overlay.save(actual.with_suffix(".diff.png"))
        if ratio > tolerance:
            result["failure"] = "visual difference"
        return result


def run(browser, scenario, options, report):
    width, height, theme, motion = SCENARIOS[scenario]
    origin = f"http://127.0.0.1:{options.port}"
    context = browser.new_context(
        viewport={"width": width, "height": height}, locale="he-IL", timezone_id="Asia/Jerusalem",
        device_scale_factor=1, reduced_motion=motion, service_workers="block",
    )
    context.route("**/*", lambda route: mock_request(route, origin))
    context.route_web_socket("**/*", lambda ws: ws.close())
    context.add_init_script("""
      localStorage.setItem('shownFeatures', JSON.stringify(['advanced-search']));
      localStorage.setItem('reading-theme', %s);
    """ % json.dumps(theme))
    page = context.new_page()
    page.set_default_timeout(8000)
    page.on("pageerror", lambda exc: report["failures"].append(f"{scenario}: {exc}"))
    page.clock.set_fixed_time("2026-06-01T10:00:00Z")

    def go(path):
        page.goto(origin + path, wait_until="domcontentloaded", timeout=30000)
        page.add_script_tag(path=str(AXE))

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def capture(name):
        label = f"{scenario}-{name}"
        path = options.out / (label + ".png")
        page.mouse.move(0, 0)
        page.evaluate("""async () => {
          await document.fonts.ready;
          await Promise.allSettled([...document.images].filter(i => i.loading !== 'lazy').map(i => i.decode()));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }""")
        if page.evaluate("document.documentElement.scrollWidth > innerWidth"):
            report["failures"].append(f"{label}: horizontal overflow")
        if page.evaluate("document.documentElement.dataset.theme || 'day'") != theme:
            report["failures"].append(f"{label}: theme mismatch")
        if motion == "reduce" and page.evaluate("""document.getAnimations().some(
             a => a.effect && a.effect.getComputedTiming().duration > 1)"""):
            report["failures"].append(f"{label}: animation ignores reduced motion")
        page.screenshot(path=str(path), animations="disabled", caret="hide")
        violations = page.evaluate("""async () => (await axe.run(document, {
            runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},
            resultTypes: ['violations']
          })).violations.map(v => ({id:v.id, impact:v.impact, help:v.help, url:v.helpUrl,
            nodes:v.nodes.map(n => ({target:n.target, detail:n.failureSummary}))}))""")
        result = {"violations": violations}
        for issue in violations:
            if options.strict or issue["impact"] in ("critical", "serious"):
                report["failures"].append(f"{label}: {issue['id']} ({issue['impact']})")
        if options.baseline:
            result["visual"] = compare(options.baseline / path.name, path, options.tolerance)
            if "failure" in result["visual"]:
                report["failures"].append(f"{label}: {result['visual']['failure']}")
        report["screens"][label] = result
        print(label, ", ".join(v["id"] for v in violations) or "axe OK", result.get("visual", ""), flush=True)

    try:
        go("/")
        expect(button("כל המתכונים")).to_be_visible()
        capture("home")
        mobile = width < 1024
        trigger = button("תפריט" if mobile else "העדפות")
        trigger.press("Enter")
        if mobile:
            page.get_by_text("העדפות תצוגה", exact=True).press("Enter")
        switch = page.get_by_role("switch", name="מצב ערב")
        expect(switch).to_have_attribute("aria-checked", str(theme == "evening").lower())
        switch.press("Space")
        expect(switch).to_have_attribute("aria-checked", str(theme != "evening").lower())
        switch.press("Space")
        capture("preferences")
        page.keyboard.press("Escape")
        expect(trigger).to_be_focused()
        button("הצעה עם AI").click()
        expect(page.locator("#ingredients")).to_be_visible()
        capture("suggestion")
        page.keyboard.press("Escape")
        expect(page.locator("#ingredients")).not_to_be_visible()
        button("כל המתכונים").click()
        expect(page.get_by_text(RECIPE["title"], exact=True).first).to_be_visible()
        capture("results")

        go("/recipe/12")
        page.get_by_title("הגדל כמויות").click()
        expect(page.get_by_text("6 מנות", exact=True)).to_be_visible()
        capture("recipe")
        button("מצב בישול לפי שלבים").click()
        button("הבא").click()
        expect(page.get_by_text("שלב 2 מתוך 2", exact=True)).to_be_visible()
        capture("cooking")

        go("/menus/new")
        page.locator("#menu-name").fill("שבת")
        capture("menu")
        button("צור תפריט (תצוגה מקדימה)").click()
        expect(page.locator("#menu-servings")).to_be_disabled()
        capture("preview")

        go("/menus/1/shopping-list")
        page.get_by_role("checkbox", name="עדשים").check()
        expect(page.get_by_role("progressbar", name="פריטים בסל")).to_have_attribute("aria-valuenow", "1")
        page.get_by_role("checkbox", name="רק מה שחסר").check()
        expect(page.get_by_role("checkbox", name="עדשים")).not_to_be_visible()
        expect(page.get_by_role("checkbox", name="שמן זית")).to_be_visible()
        capture("shopping")
    except Exception as exc:
        report["failures"].append(f"{scenario}: {exc}")
        page.screenshot(path=str(options.out / f"{scenario}-failed.png"))
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="New or empty artifact directory")
    parser.add_argument("--port", type=int, default=3112, choices=range(1, 65536), metavar="PORT")
    parser.add_argument("--baseline", type=Path, help="Read-only reference directory")
    parser.add_argument("--scenario", choices=SCENARIOS, action="append")
    parser.add_argument("--tolerance", type=float, default=0.001, help="Maximum changed pixel fraction")
    parser.add_argument("--strict", action="store_true", help="Fail on every axe violation")
    options = parser.parse_args()
    if options.out.exists() and (not options.out.is_dir() or any(options.out.iterdir())):
        parser.error("Choose a new or empty output directory")
    if options.baseline and (not options.baseline.is_dir() or options.baseline.resolve() == options.out.resolve()):
        parser.error("Choose an existing, separate baseline directory")
    if not 0 <= options.tolerance <= 1:
        parser.error("Tolerance must be between 0 and 1")
    if not AXE.is_file():
        parser.error("Install project dependencies first (missing local axe-core)")
    options.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=shutil.which("chromium"), args=["--disable-background-networking"]
        )
        report = {"browser": browser.version, "screens": {}, "failures": []}
        for scenario in options.scenario or SCENARIOS:
            run(browser, scenario, options, report)
        browser.close()
    (options.out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for failure in report["failures"]:
        print(failure, file=sys.stderr)
    return int(bool(report["failures"]))


if __name__ == "__main__":
    sys.exit(main())
