#!/usr/bin/env python3
"""
SA National Lottery Scraper
Fetches 6 months of draw history from nationallottery.co.za

Games: Lotto, Lotto Plus 1, Lotto Plus 2, Powerball, Powerball Plus, Daily Lotto

Usage:
    pip install -r requirements.txt
    playwright install chromium
    python scraper.py

Output: lotto-data.json
Debug:  scraper-debug/ (screenshots + HTML saved on errors)
"""

import asyncio
import json
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

try:
    from playwright.async_api import async_playwright, Page, Browser, BrowserContext
except ImportError:
    sys.exit(
        "\nMissing dependencies. Run:\n"
        "  pip install -r requirements.txt\n"
        "  playwright install chromium\n"
    )

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

CUTOFF = datetime.now() - timedelta(days=183)
BASE = "https://www.nationallottery.co.za"
DEBUG_DIR = Path("scraper-debug")
OUT = Path("lotto-data.json")
TMP = Path("lotto-data.json.tmp")

GAMES: dict[str, dict] = {
    "lotto": {
        "label": "Lotto",
        "url": f"{BASE}/lotto-history",
        "tab_text": "Lotto",
        "ball_range": [1, 52],
        "pick_count": 6,
        "has_bonus": True,
        "bonus_label": "bonus",
    },
    "lotto_plus_1": {
        "label": "Lotto Plus 1",
        "url": f"{BASE}/lotto-history",
        "tab_text": "Lotto Plus 1",
        "ball_range": [1, 52],
        "pick_count": 6,
        "has_bonus": True,
        "bonus_label": "bonus",
    },
    "lotto_plus_2": {
        "label": "Lotto Plus 2",
        "url": f"{BASE}/lotto-history",
        "tab_text": "Lotto Plus 2",
        "ball_range": [1, 52],
        "pick_count": 6,
        "has_bonus": True,
        "bonus_label": "bonus",
    },
    "powerball": {
        "label": "Powerball",
        "url": f"{BASE}/powerball-history",
        "tab_text": "Powerball",
        "ball_range": [1, 50],
        "pick_count": 5,
        "has_bonus": True,
        "bonus_label": "powerball",
        "powerball_range": [1, 20],
    },
    "powerball_plus": {
        "label": "Powerball Plus",
        "url": f"{BASE}/powerball-history",
        "tab_text": "Powerball Plus",
        "ball_range": [1, 50],
        "pick_count": 5,
        "has_bonus": True,
        "bonus_label": "powerball",
        "powerball_range": [1, 20],
    },
    "daily_lotto": {
        "label": "Daily Lotto",
        "url": f"{BASE}/results/daily-lotto",
        "tab_text": None,
        "ball_range": [1, 36],
        "pick_count": 5,
        "has_bonus": False,
    },
}

# ---------------------------------------------------------------------------
# Date helpers
# ---------------------------------------------------------------------------

_MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}


def parse_date(text: str) -> datetime | None:
    text = text.strip()

    # ISO: 2025-05-08 or 2025-05-08T...
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", text)
    if m:
        try:
            return datetime(int(m[1]), int(m[2]), int(m[3]))
        except ValueError:
            pass

    # DD Mon YYYY or D Mon YYYY  e.g. "08 May 2025"
    m = re.match(r"^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$", text)
    if m:
        month = _MONTHS.get(m[2][:3].lower())
        if month:
            try:
                return datetime(int(m[3]), month, int(m[1]))
            except ValueError:
                pass

    # DD/MM/YYYY
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})$", text)
    if m:
        try:
            return datetime(int(m[3]), int(m[2]), int(m[1]))
        except ValueError:
            pass

    return None


def fmt_date(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# API response extraction
# ---------------------------------------------------------------------------

def _find_lists(obj: Any, depth: int = 0) -> list[list]:
    """Recursively find all lists inside a JSON object."""
    results = []
    if depth > 5:
        return results
    if isinstance(obj, list) and len(obj) > 0:
        results.append(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            results.extend(_find_lists(v, depth + 1))
    return results


def extract_from_api_response(data: Any, cfg: dict) -> list[dict]:
    """
    Try to extract draws from a captured JSON API response.
    Returns list of draw dicts, empty if response doesn't look like lottery data.
    """
    pick = cfg["pick_count"]
    ball_max = cfg["ball_range"][1]
    ball_min = cfg["ball_range"][0]
    has_bonus = cfg["has_bonus"]
    bonus_label = cfg.get("bonus_label", "bonus")
    pb_range = cfg.get("powerball_range", cfg["ball_range"])

    candidates = _find_lists(data)

    for candidate in candidates:
        if len(candidate) < 2:
            continue

        sample = candidate[0] if isinstance(candidate[0], dict) else None
        if sample is None:
            continue

        keys_lower = [k.lower() for k in sample.keys()]
        has_date = any(any(w in k for w in ("date", "draw", "time", "when")) for k in keys_lower)
        has_nums = any(any(w in k for w in ("number", "ball", "result", "winning", "pick")) for k in keys_lower)
        if not (has_date and has_nums):
            continue

        draws = []
        for item in candidate:
            if not isinstance(item, dict):
                continue

            # --- find draw date ---
            draw_date = None
            for k, v in item.items():
                kl = k.lower()
                if any(w in kl for w in ("date", "drawdate", "drawndate", "draw_date", "when")):
                    if isinstance(v, str):
                        draw_date = parse_date(v)
                        if draw_date:
                            break
                    elif isinstance(v, (int, float)) and v > 1e9:
                        draw_date = datetime.fromtimestamp(v / 1000 if v > 1e12 else v)
                        break

            if draw_date is None or draw_date < CUTOFF:
                continue

            # --- find main numbers ---
            numbers = []
            bonus = None

            for k, v in item.items():
                kl = k.lower()
                if any(w in kl for w in ("winning", "number", "ball", "result", "pick")):
                    if not any(w in kl for w in ("bonus", "power", "extra", "special")):
                        if isinstance(v, list):
                            nums = []
                            for n in v:
                                try:
                                    nums.append(int(n))
                                except (ValueError, TypeError):
                                    pass
                            if len(nums) >= pick:
                                numbers = sorted(nums[:pick])
                        elif isinstance(v, str):
                            nums = re.findall(r"\d+", v)
                            ints = [int(n) for n in nums if ball_min <= int(n) <= ball_max]
                            if len(ints) >= pick:
                                numbers = sorted(ints[:pick])

            # --- find bonus / powerball ---
            if has_bonus:
                for k, v in item.items():
                    kl = k.lower()
                    if any(w in kl for w in ("bonus", "powerball", "power_ball", "extra", "special")):
                        try:
                            bonus = int(v)
                        except (ValueError, TypeError):
                            pass

            # --- find draw number ---
            draw_num = None
            for k, v in item.items():
                kl = k.lower()
                if ("draw" in kl and "number" in kl) or kl in ("drawno", "draw_no", "drawnumber", "id"):
                    try:
                        draw_num = int(v)
                    except (ValueError, TypeError):
                        pass

            if len(numbers) == pick:
                draw: dict = {
                    "draw_number": draw_num,
                    "date": fmt_date(draw_date),
                    "numbers": numbers,
                }
                if has_bonus and bonus is not None:
                    draw[bonus_label] = bonus
                draws.append(draw)

        if draws:
            return draws

    return []


# ---------------------------------------------------------------------------
# DOM extraction (runs inside the browser via page.evaluate)
# ---------------------------------------------------------------------------

_DOM_EXTRACTOR = """
(pick, ballMin, ballMax) => {
    const results = [];
    const seen = new Set();

    function extractDateFromText(text) {
        // ISO
        let m = text.match(/\\b(\\d{4}-\\d{2}-\\d{2})\\b/);
        if (m) return m[1];
        // DD Mon YYYY
        m = text.match(/\\b(\\d{1,2}\\s+[A-Za-z]{3,9}\\s+\\d{4})\\b/);
        if (m) return m[1];
        // DD/MM/YYYY
        m = text.match(/\\b(\\d{1,2}\\/\\d{1,2}\\/\\d{4})\\b/);
        if (m) return m[1];
        return null;
    }

    function extractNumbers(text, min, max) {
        const nums = [];
        const re = /\\b(\\d{1,2})\\b/g;
        let m;
        while ((m = re.exec(text)) !== null) {
            const n = parseInt(m[1], 10);
            if (n >= min && n <= max) nums.push(n);
        }
        return nums;
    }

    // Strategy 1: look for table rows
    document.querySelectorAll('tr').forEach(row => {
        const text = (row.innerText || '').trim();
        const dateStr = extractDateFromText(text);
        if (!dateStr) return;
        const nums = extractNumbers(text, ballMin, ballMax);
        if (nums.length >= pick) {
            const key = dateStr + '|' + nums.slice(0,pick).sort((a,b)=>a-b).join(',');
            if (!seen.has(key)) {
                seen.add(key);
                results.push({ dateStr, nums });
            }
        }
    });

    // Strategy 2: look for divs with result-like classes
    const divSelectors = [
        '[class*="result"]', '[class*="draw"]', '[class*="history"]',
        '[class*="winning"]', '[class*="numbers"]',
    ];
    divSelectors.forEach(sel => {
        document.querySelectorAll(sel).forEach(el => {
            const text = (el.innerText || '').trim();
            const dateStr = extractDateFromText(text);
            if (!dateStr) return;
            const nums = extractNumbers(text, ballMin, ballMax);
            if (nums.length >= pick) {
                const key = dateStr + '|' + nums.slice(0,pick).sort((a,b)=>a-b).join(',');
                if (!seen.has(key)) {
                    seen.add(key);
                    results.push({ dateStr, nums });
                }
            }
        });
    });

    return results;
}
"""


async def extract_from_dom(page: Page, cfg: dict) -> list[dict]:
    pick = cfg["pick_count"]
    ball_min, ball_max = cfg["ball_range"]
    has_bonus = cfg["has_bonus"]
    bonus_label = cfg.get("bonus_label", "bonus")

    try:
        raw = await page.evaluate(_DOM_EXTRACTOR, pick, ball_min, ball_max)
    except Exception as e:
        print(f"  DOM evaluate error: {e}")
        return []

    draws = []
    seen = set()

    for item in (raw or []):
        date_str = item.get("dateStr", "")
        draw_date = parse_date(date_str)
        if draw_date is None or draw_date < CUTOFF:
            continue

        nums = item.get("nums", [])
        if len(nums) < pick:
            continue

        main_nums = sorted(nums[:pick])
        key = (fmt_date(draw_date), tuple(main_nums))
        if key in seen:
            continue
        seen.add(key)

        draw: dict = {
            "draw_number": None,
            "date": fmt_date(draw_date),
            "numbers": main_nums,
        }
        if has_bonus and len(nums) > pick:
            draw[bonus_label] = nums[pick]

        draws.append(draw)

    return draws


# ---------------------------------------------------------------------------
# Page interaction helpers
# ---------------------------------------------------------------------------

async def dismiss_popups(page: Page) -> None:
    selectors = [
        "button:has-text('Accept all')", "button:has-text('Accept All')",
        "button:has-text('Accept')", "button:has-text('I Agree')",
        "button:has-text('I agree')", "button:has-text('Close')",
        "button:has-text('I am 18')", "button:has-text('CLOSE')",
        "[id*='cookie'] button", "[class*='cookie'] button",
        "[id*='consent'] button", "[aria-label='Close']",
        "[class*='modal'] button:has-text('OK')",
        "[class*='popup'] button",
    ]
    for sel in selectors:
        try:
            el = await page.query_selector(sel)
            if el and await el.is_visible():
                await el.click()
                await page.wait_for_timeout(600)
        except Exception:
            pass


async def click_tab(page: Page, tab_text: str) -> bool:
    selectors = [
        f"button:has-text('{tab_text}')",
        f"a:has-text('{tab_text}')",
        f"[role='tab']:has-text('{tab_text}')",
        f"li:has-text('{tab_text}')",
        f"[class*='tab']:has-text('{tab_text}')",
        f"span:has-text('{tab_text}')",
    ]
    for sel in selectors:
        try:
            el = await page.query_selector(sel)
            if el and await el.is_visible():
                await el.click()
                await page.wait_for_timeout(2000)
                return True
        except Exception:
            pass
    return False


async def try_next_page(page: Page) -> bool:
    selectors = [
        "button:has-text('Next')", "a:has-text('Next')",
        "button:has-text('>')", "[aria-label='Next page']",
        "[aria-label='next']", "[class*='next']:not([disabled])",
        ".pagination-next", "[class*='pagination'] button:last-child",
    ]
    for sel in selectors:
        try:
            el = await page.query_selector(sel)
            if el and await el.is_visible() and await el.is_enabled():
                await el.click()
                await page.wait_for_load_state("networkidle", timeout=12000)
                await page.wait_for_timeout(1000)
                return True
        except Exception:
            pass
    return False


# ---------------------------------------------------------------------------
# Per-game scrape
# ---------------------------------------------------------------------------

async def scrape_game(browser: Browser, game_id: str, cfg: dict) -> list[dict]:
    label = cfg["label"]
    print(f"\n{'─'*55}")
    print(f"  {label}")
    print(f"{'─'*55}")

    DEBUG_DIR.mkdir(exist_ok=True)
    context: BrowserContext = await browser.new_context(
        viewport={"width": 1440, "height": 900},
        user_agent=(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/124.0.0.0 Safari/537.36"
        ),
    )
    page: Page = await context.new_page()

    captured: list[dict] = []

    async def on_response(response):
        ct = response.headers.get("content-type", "")
        if "json" not in ct:
            return
        url = response.url
        if not any(w in url.lower() for w in [
            "result", "draw", "lotto", "power", "daily",
            "game", "history", "api", "winning",
        ]):
            return
        try:
            body = await response.body()
            data = json.loads(body)
            captured.append({"url": url, "data": data})
            print(f"  [API] Captured: {url[:80]}")
        except Exception:
            pass

    page.on("response", lambda r: asyncio.ensure_future(on_response(r)))

    all_draws: list[dict] = []

    try:
        url = cfg["url"]
        print(f"  Navigating → {url}")
        await page.goto(url, wait_until="domcontentloaded", timeout=35000)
        await dismiss_popups(page)
        await page.wait_for_load_state("networkidle", timeout=25000)
        await page.wait_for_timeout(1500)
        await dismiss_popups(page)

        # Click game-specific tab if needed
        if cfg.get("tab_text"):
            clicked = await click_tab(page, cfg["tab_text"])
            status = "✓" if clicked else "✗ (not found)"
            print(f"  Tab '{cfg['tab_text']}': {status}")
            if clicked:
                await page.wait_for_load_state("networkidle", timeout=15000)
                await page.wait_for_timeout(1500)

        await page.screenshot(path=str(DEBUG_DIR / f"{game_id}_loaded.png"))
        print(f"  Screenshot saved → scraper-debug/{game_id}_loaded.png")

        # --- Strategy 1: API interception ---
        print(f"  Checking {len(captured)} captured API responses...")
        for resp in captured:
            draws = extract_from_api_response(resp["data"], cfg)
            if draws:
                print(f"  ✓ API gave {len(draws)} draws  [{resp['url'][:70]}]")
                all_draws.extend(draws)
                break

        # --- Strategy 2: DOM extraction with pagination ---
        if not all_draws:
            print("  No API data — falling back to DOM extraction...")

        page_num = 0
        seen_keys: set = set()
        oldest_seen: datetime | None = None

        while page_num < 25:
            page_num += 1
            page_draws = await extract_from_dom(page, cfg)

            new: list[dict] = []
            for d in page_draws:
                key = (d["date"], tuple(d["numbers"]))
                if key not in seen_keys:
                    seen_keys.add(key)
                    new.append(d)
                    dt = datetime.strptime(d["date"], "%Y-%m-%d")
                    if oldest_seen is None or dt < oldest_seen:
                        oldest_seen = dt

            if new:
                all_draws.extend(new)
                oldest_str = oldest_seen.strftime("%Y-%m-%d") if oldest_seen else "?"
                print(f"  Page {page_num}: +{len(new)} draws  (oldest so far: {oldest_str})")
            else:
                if not all_draws:
                    print(f"  Page {page_num}: 0 draws extracted from DOM")
                break

            # Stop once we've gone past the 6-month cutoff
            if oldest_seen and oldest_seen < CUTOFF:
                print(f"  Reached cutoff ({fmt_date(CUTOFF)}) — stopping pagination")
                break

            if not await try_next_page(page):
                print("  No next-page button found — done")
                break

    except Exception as exc:
        print(f"  ERROR: {exc}")
        try:
            await page.screenshot(path=str(DEBUG_DIR / f"{game_id}_error.png"))
            html = await page.content()
            (DEBUG_DIR / f"{game_id}_error.html").write_text(html, encoding="utf-8")
            print(f"  Debug files saved → scraper-debug/{game_id}_error.*")
        except Exception:
            pass
    finally:
        await context.close()

    # Deduplicate and filter to cutoff window
    seen: dict = {}
    for d in all_draws:
        try:
            dt = datetime.strptime(d["date"], "%Y-%m-%d")
        except ValueError:
            continue
        if dt < CUTOFF:
            continue
        key = (d["date"], tuple(d["numbers"]))
        seen[key] = d

    result = sorted(seen.values(), key=lambda x: x["date"], reverse=True)
    print(f"\n  → {len(result)} draws in the last 6 months")
    return result


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

async def main() -> None:
    print("=" * 55)
    print("  SA National Lottery Scraper")
    print(f"  Period: {fmt_date(CUTOFF)} → {fmt_date(datetime.now())}")
    print("=" * 55)

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)

        output: dict = {
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "period_start": fmt_date(CUTOFF),
            "period_end": fmt_date(datetime.now()),
            "games": {},
        }

        errors: list[str] = []

        for game_id, cfg in GAMES.items():
            try:
                draws = await scrape_game(browser, game_id, cfg)
                meta_keys = {"ball_range", "pick_count", "has_bonus", "bonus_label", "powerball_range"}
                game_entry: dict = {k: cfg[k] for k in meta_keys if k in cfg}
                game_entry["label"] = cfg["label"]
                game_entry["draws"] = draws
                output["games"][game_id] = game_entry
            except Exception as exc:
                errors.append(f"{cfg['label']}: {exc}")
                print(f"\n  FAILED {cfg['label']}: {exc}")

        await browser.close()

    # Summary
    print("\n" + "=" * 55)
    print("  Results summary")
    print("=" * 55)
    total_draws = 0
    for game_id, game_data in output["games"].items():
        count = len(game_data.get("draws", []))
        total_draws += count
        status = "✓" if count > 0 else "✗ EMPTY"
        print(f"  {status}  {game_data['label']:20s}: {count:4d} draws")

    if errors:
        print("\n  Errors:")
        for err in errors:
            print(f"    ✗ {err}")

    if total_draws == 0:
        print("\n  ⚠  No draws scraped. Site structure may have changed.")
        print("  Check scraper-debug/ for screenshots and HTML to diagnose.")
        sys.exit(1)

    TMP.write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    TMP.rename(OUT)
    print(f"\n  ✓ Saved → {OUT}  ({OUT.stat().st_size // 1024} KB)")
    print("\n  To view dashboard:")
    print("    python -m http.server 8080")
    print("    → open http://localhost:8080/lotto-dashboard.html\n")


if __name__ == "__main__":
    asyncio.run(main())
