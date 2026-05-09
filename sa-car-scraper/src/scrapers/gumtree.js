import { newPage } from '../browser.js';
import { SEARCH_TARGETS, SCRAPER_CONFIG, SITE_URLS } from '../config.js';
import { generateId, parsePrice, parseMileage, extractYear, randomDelay, withRetry, findMatchingTarget, resolveUrl } from '../utils.js';

const SOURCE = 'gumtree';
const ORIGIN = 'https://www.gumtree.co.za';
// Gumtree has no year URL filter — post-filter all results by year range
const YEAR_FROM = Math.min(...SEARCH_TARGETS.map(t => t.yearFrom));
const YEAR_TO = Math.max(...SEARCH_TARGETS.map(t => t.yearTo));

function buildPageUrl(template, pageNum) {
  // Gumtree paginates by replacing the trailing page token: v1c9077a2mamop1 → mamop2, mamop3...
  if (pageNum === 1) return template.replace('{page}', '1');
  return template.replace('{page}', String(pageNum));
}

export async function scrapeGumtree(browser) {
  const results = [];
  const { page, context } = await newPage(browser);
  const urlTemplates = SITE_URLS.gumtree;

  try {
    for (const template of urlTemplates) {
      let pageNum = 1;
      let hasMore = true;

      while (hasMore && pageNum <= SCRAPER_CONFIG.maxGumtreePages) {
        const url = buildPageUrl(template, pageNum);

        await withRetry(async () => {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: SCRAPER_CONFIG.pageLoadTimeout });
        });

        await page.waitForSelector(
          '[class*="listing-card"], [class*="natural"], article[class*="listing"]',
          { timeout: 10000 }
        ).catch(() => {});

        const cards = await page.$$eval(
          '[class*="listing-card"], [class*="natural"], article[class*="listing"]',
          nodes => nodes.map(card => ({
            title: (card.querySelector('h2, h3, [class*="title"]')?.textContent || '').trim(),
            priceRaw: (card.querySelector('[class*="price"]')?.textContent || '').trim(),
            location: (card.querySelector('[class*="location"], [class*="suburb"], [class*="area"]')?.textContent || '').trim(),
            href: card.querySelector('a')?.getAttribute('href') || '',
            imageUrl: card.querySelector('img')?.getAttribute('src') || card.querySelector('img')?.getAttribute('data-src') || '',
          }))
        ).catch(() => []);

        console.log(`  Gumtree page ${pageNum}: ${cards.length} cards`);

        if (cards.length === 0) {
          hasMore = false;
          break;
        }

        for (const card of cards) {
          if (!card.title || !card.href) continue;

          const year = extractYear(card.title);
          // Year filter: Gumtree has no URL year param so we post-filter
          if (year && (year < YEAR_FROM || year > YEAR_TO)) continue;

          const listingUrl = resolveUrl(card.href, ORIGIN);
          const { price, priceDisplay } = parsePrice(card.priceRaw);

          const listing = {
            id: generateId(SOURCE, listingUrl),
            source: SOURCE,
            title: card.title,
            make: null,
            model: null,
            year,
            price,
            priceDisplay,
            mileage: null,
            mileageDisplay: null,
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

        // Check if there's a next page
        const nextBtn = await page.$('[aria-label="Next page"], a[rel="next"], [class*="next-page"]:not([disabled])');
        hasMore = !!nextBtn;
        pageNum++;
        await randomDelay();
      }
    }
  } finally {
    await context.close();
  }

  return results;
}
