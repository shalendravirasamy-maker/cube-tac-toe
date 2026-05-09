import { newPage } from '../browser.js';
import { SEARCH_TARGETS, SCRAPER_CONFIG, SITE_URLS } from '../config.js';
import { generateId, parsePrice, parseMileage, extractYear, randomDelay, withRetry, findMatchingTarget, resolveUrl } from '../utils.js';

const SOURCE = 'webuycars';
const ORIGIN = 'https://www.webuycars.co.za';

function buildUrls() {
  const [yearFrom, yearTo] = [
    Math.min(...SEARCH_TARGETS.map(t => t.yearFrom)),
    Math.max(...SEARCH_TARGETS.map(t => t.yearTo)),
  ];
  return SITE_URLS.webuycars.map(u =>
    u.replace('{yearFrom}', yearFrom).replace('{yearTo}', yearTo)
  );
}

export async function scrapeWeBuyCars(browser) {
  const results = [];
  const { page, context } = await newPage(browser);
  const urls = buildUrls();

  try {
    for (const startUrl of urls) {
      await withRetry(async () => {
        await page.goto(startUrl, { waitUntil: 'networkidle', timeout: SCRAPER_CONFIG.pageLoadTimeout });
      });

      // WeBuyCars uses infinite scroll or a load-more button; try both
      let prevCount = 0;
      let attempts = 0;

      while (attempts < 8) {
        // Try clicking "Load more" or scroll to bottom
        const loadMore = await page.$('button:has-text("Load more"), button:has-text("Show more"), [class*="load-more"]');
        if (loadMore) {
          await loadMore.click().catch(() => {});
          await page.waitForLoadState('networkidle').catch(() => {});
          await randomDelay();
        } else {
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await randomDelay(1500, 3000);
        }

        const cards = await page.$$('[class*="vehicle-card"], [class*="listing-card"], [class*="car-card"]');
        if (cards.length === prevCount) break;
        prevCount = cards.length;
        attempts++;
      }

      const cards = await page.$$eval(
        '[class*="vehicle-card"], [class*="listing-card"], [class*="car-card"]',
        nodes => nodes.map(card => ({
          title: (card.querySelector('h2, h3, [class*="title"], [class*="name"]')?.textContent || '').trim(),
          priceRaw: (card.querySelector('[class*="price"]')?.textContent || '').trim(),
          kmText: (card.querySelector('[class*="mileage"], [class*="km"], [class*="odometer"]')?.textContent || '').trim(),
          location: (card.querySelector('[class*="location"], [class*="branch"], [class*="city"]')?.textContent || '').trim(),
          href: card.querySelector('a')?.getAttribute('href') || '',
          imageUrl: card.querySelector('img')?.getAttribute('src') || card.querySelector('img')?.getAttribute('data-src') || '',
        }))
      ).catch(() => []);

      console.log(`  WeBuyCars: ${cards.length} cards`);

      for (const card of cards) {
        if (!card.title || !card.href) continue;
        const listingUrl = resolveUrl(card.href, ORIGIN);
        const year = extractYear(card.title);
        const { price, priceDisplay } = parsePrice(card.priceRaw);
        const { mileage, mileageDisplay } = parseMileage(card.kmText);

        const listing = {
          id: generateId(SOURCE, listingUrl),
          source: SOURCE,
          title: card.title,
          make: null,
          model: null,
          year,
          price,
          priceDisplay,
          mileage,
          mileageDisplay,
          location: card.location,
          listingUrl,
          imageUrl: card.imageUrl || null,
        };

        const target = findMatchingTarget(listing);
        if (target) {
          listing.make = target.make;
          listing.model = target.model;
          results.push(listing);
        }
      }

      await randomDelay();
    }
  } finally {
    await context.close();
  }

  return results;
}
