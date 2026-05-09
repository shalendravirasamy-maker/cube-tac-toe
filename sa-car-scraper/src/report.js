import { SEARCH_TARGETS } from './config.js';
import { formatZAR, formatKm } from './utils.js';

const SOURCE_COLORS = {
  autotrader: { bg: '#1565C0', label: 'AutoTrader' },
  webuycars: { bg: '#C62828', label: 'WeBuyCars' },
  'cars-co-za': { bg: '#2E7D32', label: 'Cars.co.za' },
  gumtree: { bg: '#E65100', label: 'Gumtree' },
};

function badge(source) {
  const s = SOURCE_COLORS[source] || { bg: '#555', label: source };
  return `<span style="display:inline-block;padding:2px 8px;border-radius:3px;background:${s.bg};color:#fff;font-size:11px;font-weight:600;letter-spacing:.4px">${s.label}</span>`;
}

function newBadge() {
  return `<span style="display:inline-block;padding:2px 8px;border-radius:3px;background:#FFD600;color:#000;font-size:11px;font-weight:700;letter-spacing:.4px;margin-left:4px">NEW</span>`;
}

function listingCard(listing) {
  const border = listing.isNew ? '2px solid #FFD600' : '1px solid #e0e0e0';
  const bg = listing.isNew ? '#FFFDE7' : '#ffffff';
  const img = listing.imageUrl
    ? `<img src="${listing.imageUrl}" alt="" width="120" style="border-radius:4px;object-fit:cover;height:80px;flex-shrink:0">`
    : `<div style="width:120px;height:80px;background:#f5f5f5;border-radius:4px;display:flex;align-items:center;justify-content:center;color:#bbb;font-size:11px;flex-shrink:0">No image</div>`;

  return `
    <div style="border:${border};background:${bg};border-radius:6px;padding:12px 14px;margin-bottom:10px;display:flex;gap:14px;align-items:flex-start">
      ${img}
      <div style="flex:1;min-width:0">
        <div style="margin-bottom:5px">
          ${badge(listing.source)}
          ${listing.isNew ? newBadge() : ''}
        </div>
        <a href="${listing.listingUrl}" style="color:#1a237e;font-size:15px;font-weight:600;text-decoration:none;display:block;margin-bottom:4px">${listing.title}</a>
        <div style="font-size:20px;font-weight:700;color:#1B5E20;margin-bottom:5px">${formatZAR(listing.price)}</div>
        <div style="font-size:12px;color:#555">
          ${listing.year ? `<strong>${listing.year}</strong> &nbsp;|&nbsp;` : ''}
          ${formatKm(listing.mileage)} &nbsp;|&nbsp;
          ${listing.location || 'Location unknown'}
        </div>
      </div>
    </div>`;
}

function targetSection(target, listings) {
  const sorted = [...listings].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  const newCount = sorted.filter(l => l.isNew).length;

  const cards = sorted.length > 0
    ? sorted.map(listingCard).join('')
    : `<p style="color:#999;font-style:italic;padding:10px 0">No listings found for this search today.</p>`;

  return `
    <div style="margin-bottom:28px">
      <h2 style="margin:0 0 4px;font-size:18px;color:#1a237e;border-bottom:2px solid #1a237e;padding-bottom:6px">
        ${target.model} &nbsp;<span style="font-size:14px;font-weight:400;color:#555">(${target.yearFrom}–${target.yearTo})</span>
        ${newCount > 0 ? `<span style="font-size:13px;font-weight:600;color:#F57F17;margin-left:10px">${newCount} new today</span>` : ''}
      </h2>
      <p style="margin:4px 0 10px;font-size:12px;color:#888">${sorted.length} listing${sorted.length !== 1 ? 's' : ''} found across all sites${sorted.length > 0 ? ' · sorted by price' : ''}</p>
      ${cards}
    </div>`;
}

function errorsSection(errors) {
  if (!errors.length) return '';
  const items = errors.map(e =>
    `<li style="margin-bottom:4px"><strong>${e.site}</strong>: ${e.error}</li>`
  ).join('');
  return `
    <div style="background:#FFF3E0;border:1px solid #FFB300;border-radius:6px;padding:12px 16px;margin-top:10px">
      <h3 style="margin:0 0 8px;color:#E65100;font-size:14px">⚠ Scraping errors</h3>
      <ul style="margin:0;padding-left:18px;font-size:13px;color:#555">${items}</ul>
    </div>`;
}

export function generateReport(allListings, errors, date) {
  const totalNew = allListings.filter(l => l.isNew).length;
  const totalFound = allListings.length;
  const sitesScraped = [...new Set(allListings.map(l => l.source))].length + errors.length;

  const formattedDate = new Date(date + 'T12:00:00').toLocaleDateString('en-ZA', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

  const targetSections = SEARCH_TARGETS.map(target => {
    const matching = allListings.filter(l => l.model === target.model);
    return targetSection(target, matching);
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SA Car Alert — ${date}</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:680px;margin:0 auto;background:#fff">

  <!-- Header -->
  <div style="background:#1a237e;padding:20px 24px;color:#fff">
    <div style="font-size:11px;opacity:.7;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px">Daily Car Alert</div>
    <h1 style="margin:0;font-size:22px;font-weight:700">SA Car Alert</h1>
    <div style="font-size:14px;opacity:.85;margin-top:4px">${formattedDate}</div>
  </div>

  <!-- Summary bar -->
  <div style="background:#E8EAF6;padding:12px 24px;display:flex;gap:24px;font-size:13px;color:#333;border-bottom:1px solid #c5cae9">
    <span><strong style="color:#1a237e">${totalNew}</strong> new today</span>
    <span><strong>${totalFound}</strong> total listings</span>
    <span><strong>${sitesScraped}</strong> sites scraped</span>
    ${errors.length > 0 ? `<span style="color:#E65100"><strong>${errors.length}</strong> site error${errors.length > 1 ? 's' : ''}</span>` : ''}
  </div>

  <!-- Content -->
  <div style="padding:20px 24px">
    ${targetSections}
    ${errorsSection(errors)}
  </div>

  <!-- Footer -->
  <div style="background:#f5f5f5;padding:12px 24px;font-size:11px;color:#999;border-top:1px solid #e0e0e0">
    Generated at ${new Date().toLocaleTimeString('en-ZA')} SAST &nbsp;·&nbsp;
    SA Car Scraper &nbsp;·&nbsp;
    Reply to this email or check the listing links directly
  </div>

</div>
</body>
</html>`;
}
