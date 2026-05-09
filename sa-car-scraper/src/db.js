import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DB_DIR, 'listings.db');

let db;

function getDb() {
  if (!db) {
    fs.mkdirSync(DB_DIR, { recursive: true });
    db = new DatabaseSync(DB_PATH);
    db.exec(`
      CREATE TABLE IF NOT EXISTS listings (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        title TEXT NOT NULL,
        make TEXT,
        model TEXT,
        year INTEGER,
        price INTEGER,
        price_display TEXT,
        mileage INTEGER,
        mileage_display TEXT,
        location TEXT,
        listing_url TEXT NOT NULL,
        image_url TEXT,
        first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL
      );
    `);
  }
  return db;
}

export function upsertListing(listing) {
  const database = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const existing = database.prepare('SELECT id, first_seen FROM listings WHERE id = ?').get(listing.id);

  if (!existing) {
    database.prepare(`
      INSERT INTO listings
        (id, source, title, make, model, year, price, price_display,
         mileage, mileage_display, location, listing_url, image_url, first_seen, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      listing.id, listing.source, listing.title,
      listing.make ?? null, listing.model ?? null, listing.year ?? null,
      listing.price ?? null, listing.priceDisplay ?? null,
      listing.mileage ?? null, listing.mileageDisplay ?? null,
      listing.location ?? null, listing.listingUrl,
      listing.imageUrl ?? null,
      today, today
    );
    return { isNew: true, firstSeen: today, lastSeen: today };
  }

  database.prepare('UPDATE listings SET last_seen = ? WHERE id = ?').run(today, listing.id);
  return { isNew: false, firstSeen: existing.first_seen, lastSeen: today };
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}
