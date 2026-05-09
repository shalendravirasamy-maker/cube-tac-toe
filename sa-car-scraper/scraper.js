import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowser } from './src/browser.js';
import { scrapeAutoTrader } from './src/scrapers/autotrader.js';
import { scrapeWeBuyCars } from './src/scrapers/webuycars.js';
import { scrapeCarsCoZa } from './src/scrapers/cars-co-za.js';
import { scrapeGumtree } from './src/scrapers/gumtree.js';
import { upsertListing, closeDb } from './src/db.js';
import { generateReport } from './src/report.js';
import { sendReport } from './src/mailer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function ensureDirs() {
  ['logs', 'data', 'reports'].forEach(d =>
    fs.mkdirSync(path.join(__dirname, d), { recursive: true })
  );
}

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  return line;
}

async function main() {
  ensureDirs();
  const today = new Date().toISOString().slice(0, 10);
  const logPath = path.join(__dirname, 'logs', `scraper-${today}.log`);
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });

  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  const tee = fn => (...args) => {
    fn(...args);
    logStream.write(args.join(' ') + '\n');
  };
  console.log = tee(origLog);
  console.warn = tee(origWarn);
  console.error = tee(origError);

  log('Starting SA Car Scraper');

  const scrapers = [
    { name: 'AutoTrader', fn: scrapeAutoTrader },
    { name: 'WeBuyCars', fn: scrapeWeBuyCars },
    { name: 'Cars.co.za', fn: scrapeCarsCoZa },
    { name: 'Gumtree', fn: scrapeGumtree },
  ];

  const browser = await createBrowser();
  const rawListings = [];
  const errors = [];

  for (const scraper of scrapers) {
    log(`Scraping ${scraper.name}...`);
    try {
      const found = await scraper.fn(browser);
      log(`  ${scraper.name}: ${found.length} matching listings found`);
      rawListings.push(...found);
    } catch (err) {
      const msg = err.message || String(err);
      log(`  FAILED ${scraper.name}: ${msg}`);
      errors.push({ site: scraper.name, error: msg });
    }
  }

  await browser.close();
  log('Browser closed');

  // Deduplicate by id (same listing may appear in multiple searches)
  const seen = new Map();
  for (const listing of rawListings) {
    if (!seen.has(listing.id)) seen.set(listing.id, listing);
  }
  const uniqueListings = [...seen.values()];

  // Upsert to SQLite, annotate with isNew
  const reportListings = uniqueListings.map(listing => {
    const { isNew, firstSeen, lastSeen } = upsertListing(listing);
    return { ...listing, isNew, firstSeen, lastSeen };
  });
  closeDb();

  const newCount = reportListings.filter(l => l.isNew).length;
  log(`Total: ${reportListings.length} listings (${newCount} new today, ${errors.length} site errors)`);

  // Only send email when there's something worth reading
  if (newCount === 0 && errors.length === 0) {
    log('No new listings and no errors — skipping email');
    logStream.end();
    return;
  }

  const html = generateReport(reportListings, errors, today);

  try {
    await sendReport(html, today, newCount);
    log('Email sent successfully');
  } catch (err) {
    log(`Email failed: ${err.message}`);
  }

  logStream.end();
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
