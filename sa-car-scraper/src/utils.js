import crypto from 'node:crypto';
import { SCRAPER_CONFIG, SEARCH_TARGETS } from './config.js';

export function generateId(source, url) {
  return crypto.createHash('sha256').update(`${source}:${url}`).digest('hex').slice(0, 16);
}

export function parsePrice(text) {
  if (!text) return { price: null, priceDisplay: null };
  const cleaned = text.trim();
  const digits = cleaned.replace(/[^0-9]/g, '');
  return {
    price: digits ? parseInt(digits, 10) : null,
    priceDisplay: cleaned,
  };
}

export function parseMileage(text) {
  if (!text) return { mileage: null, mileageDisplay: null };
  const cleaned = text.trim();
  const digits = cleaned.replace(/[^0-9]/g, '');
  return {
    mileage: digits ? parseInt(digits, 10) : null,
    mileageDisplay: cleaned,
  };
}

export function extractYear(text) {
  if (!text) return null;
  const match = text.match(/\b(20[0-9]{2})\b/);
  return match ? parseInt(match[1], 10) : null;
}

export function formatZAR(amount) {
  if (amount == null) return 'POA';
  return 'R ' + amount.toLocaleString('en-ZA');
}

export function formatKm(km) {
  if (km == null) return 'km unknown';
  return km.toLocaleString('en-ZA') + ' km';
}

export function randomDelay(min = SCRAPER_CONFIG.minDelay, max = SCRAPER_CONFIG.maxDelay) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function withRetry(fn, retries = SCRAPER_CONFIG.retries, baseDelay = SCRAPER_CONFIG.baseDelay) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === retries) throw err;
      const waitMs = baseDelay * Math.pow(2, attempt - 1);
      console.warn(`  Attempt ${attempt} failed: ${err.message}. Retrying in ${waitMs}ms...`);
      await new Promise(r => setTimeout(r, waitMs));
    }
  }
}

export function findMatchingTarget(listing) {
  return SEARCH_TARGETS.find(target => {
    const titleLower = (listing.title || '').toLowerCase();
    const allMatch = target.titleKeywords.every(kw => titleLower.includes(kw.toLowerCase()));
    const noneExcluded = target.excludeKeywords.every(kw => !titleLower.includes(kw.toLowerCase()));
    const yearOk = !listing.year || (listing.year >= target.yearFrom && listing.year <= target.yearTo);
    return allMatch && noneExcluded && yearOk;
  });
}

export function resolveUrl(href, baseOrigin) {
  if (!href) return null;
  if (href.startsWith('http')) return href;
  return baseOrigin + (href.startsWith('/') ? href : '/' + href);
}
