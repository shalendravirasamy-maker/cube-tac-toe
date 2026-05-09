import { newPage } from '../browser.js';
import { SEARCH_TARGETS, SCRAPER_CONFIG, SITE_URLS } from '../config.js';
import { generateId, parsePrice, parseMileage, extractYear, randomDelay, withRetry, findMatchingTarget, resolveUrl } from '../utils.js';

const SOURCE = 'autotrader';
const ORIGIN = 'https://www.autotrader.co.za';

function buildUrls() {
  const [yearFrom, yearTo] = [
    Math.min(...SEARCH_TARGETS.map(t => t.yearFrom)),
    Math.max(...SEARCH_TARGETS.map(t => t.yearTo)),
  ];
  return SITE_URLS.autotrader.map(u =>
    u.replace('{yearFrom}', yearFrom).replace('{yearTo}', yearTo)
  );
}

async function scrapePage(page) {
  await page.waitForSelector(
    '[class*="b_related-ad-card"], [class*="listing-card"], [data-testid*="listing"]',
    { timeout: 15000 }
  ).catch(() => {});

  return page.$$eval(
    '[class*="b_related-ad-card"], [class*="listing-card"], [data-testid*="listing"]',
    nodes => nodes.map(card => ({
      title: (card.querySelector('[class*="e_title"], h2, h3, [class*="title"]')?.textContent || '').trim(),
      priceRaw: (card.querySelector('[class*="e_price"], [class*="price"] strong, strong')?.textContent || '').trim(),
      details: [...card.querySelectorAll('[class*="e_property"], [class*="spec"], [class*="detail"]')]
        .map(el => el.textContent?.trim()).filter(Boolean),
      location: (card.querySelector('[class*="e_location"], [class*="location"]')?.textContent || '').trim(),
      href: card.querySelector('a')?.getAttribute('href') || '',
      imageUrl: card.querySelector('img')?.getAttribute('src') || card.querySelector('img')?.getAttribute('data-src') || '',
    }))
  );
}

export async function scrapeAutoTrader(browser) {
  const results = [];
  const { page, context } = await newPage(browser);
  const urls = buildUrls();

  try {
    for (const startUrl of urls) {
      await withRetry(async () => {
        await page.goto(startUrl, { waitUntil: 'networkidle', timeout: SCRAPER_CONFIG.pageLoadTimeout });
      });

      let pageNum = 1;
      let hasMore = true;

      while (hasMore && pageNum <= 10) {
        const cards = await scrapePage(page).catch(() => []);
        console.log(`  AutoTrader page ${pageNum}: ${cards.length} cards`);

        for (const card of cards) {
          if (!card.title || !card.href) continue;
          const listingUrl = resolveUrl(card.href, ORIGIN);
          const year = extractYear(card.title);
          const kmText = card.details.find(d => /\d[\s,]*km/i.test(d) || /\d{4,}/i.test(d));
          const { price, priceDisplay } = parsePrice(card.priceRaw);
          const { mileage, mileageDisplay } = parseMileage(kmText);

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

        // Try paginating
        const nextBtn = await page.$('[aria-label="Next page"]:not([disabled]), [class*="next"]:not([disabled]) a, a[rel="next"]');
        if (nextBtn && cards.length > 0) {
          await nextBtn.click();
          await page.waitForLoadState('networkidle').catch(() => {});
          await randomDelay();
          pageNum++;
        } else {
          hasMore = false;
        }
      }

      await randomDelay();
    }
  } finally {
    await context.close();
  }

  return results;
}
