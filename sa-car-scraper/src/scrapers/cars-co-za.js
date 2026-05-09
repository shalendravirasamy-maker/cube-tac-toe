import { newPage } from '../browser.js';
import { SEARCH_TARGETS, SCRAPER_CONFIG, SITE_URLS } from '../config.js';
import { generateId, parsePrice, parseMileage, extractYear, randomDelay, withRetry, findMatchingTarget, resolveUrl } from '../utils.js';

const SOURCE = 'cars-co-za';
const ORIGIN = 'https://www.cars.co.za';

function buildUrls() {
  const [yearFrom, yearTo] = [
    Math.min(...SEARCH_TARGETS.map(t => t.yearFrom)),
    Math.max(...SEARCH_TARGETS.map(t => t.yearTo)),
  ];
  return SITE_URLS['cars-co-za'].map(u =>
    u.replace('{yearFrom}', yearFrom).replace('{yearTo}', yearTo)
  );
}

async function extractJsonLdListings(page) {
  // Cars.co.za embeds JSON-LD schema data — more reliable than DOM selectors
  const scripts = await page.$$eval('script[type="application/ld+json"]', els =>
    els.map(el => el.textContent)
  ).catch(() => []);

  const listings = [];
  for (const text of scripts) {
    try {
      const data = JSON.parse(text);
      const items = Array.isArray(data) ? data : (data['@graph'] || [data]);
      for (const item of items) {
        if (item['@type'] === 'Car' || item['@type'] === 'Vehicle' || item['@type'] === 'Product') {
          listings.push(item);
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return listings;
}

export async function scrapeCarsCoZa(browser) {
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
        await page.waitForSelector(
          '[class*="vehicle-card"], [class*="listing"], [class*="result-item"], article',
          { timeout: 10000 }
        ).catch(() => {});

        // Try JSON-LD first (more reliable)
        const jsonLdItems = await extractJsonLdListings(page);

        if (jsonLdItems.length > 0) {
          console.log(`  Cars.co.za page ${pageNum}: ${jsonLdItems.length} JSON-LD items`);
          for (const item of jsonLdItems) {
            const listingUrl = resolveUrl(item.url || item['@id'], ORIGIN);
            if (!listingUrl) continue;
            const title = item.name || '';
            const year = item.vehicleModelDate ? parseInt(item.vehicleModelDate) : extractYear(title);
            const priceRaw = item.offers?.price?.toString() || item.offers?.priceCurrency ? String(item.offers.price) : '';
            const { price, priceDisplay } = parsePrice(priceRaw ? `R ${priceRaw}` : '');
            const mileageVal = item.mileageFromOdometer?.value || item.mileageFromOdometer;
            const { mileage, mileageDisplay } = parseMileage(mileageVal ? String(mileageVal) : '');

            const listing = {
              id: generateId(SOURCE, listingUrl),
              source: SOURCE,
              title,
              make: null,
              model: null,
              year,
              price,
              priceDisplay,
              mileage,
              mileageDisplay,
              location: item.availableAtOrFrom?.address?.addressLocality || null,
              listingUrl,
              imageUrl: Array.isArray(item.image) ? item.image[0] : (item.image || null),
            };

            const target = findMatchingTarget(listing);
            if (target) {
              listing.make = target.make;
              listing.model = target.model;
              results.push(listing);
            }
          }
        } else {
          // Fallback: DOM scraping
          const cards = await page.$$eval(
            '[class*="vehicle-card"], [class*="listing-item"], article',
            nodes => nodes.map(card => ({
              title: (card.querySelector('h2, h3, [class*="title"]')?.textContent || '').trim(),
              priceRaw: (card.querySelector('[class*="price"]')?.textContent || '').trim(),
              kmText: (card.querySelector('[class*="mileage"], [class*="km"]')?.textContent || '').trim(),
              location: (card.querySelector('[class*="location"], [class*="city"]')?.textContent || '').trim(),
              href: card.querySelector('a')?.getAttribute('href') || '',
              imageUrl: card.querySelector('img')?.getAttribute('src') || '',
            }))
          ).catch(() => []);

          console.log(`  Cars.co.za page ${pageNum}: ${cards.length} DOM cards`);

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
        }

        // Paginate
        const nextBtn = await page.$('[aria-label="Next"], a[rel="next"], [class*="next"]:not([disabled])');
        if (nextBtn) {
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
