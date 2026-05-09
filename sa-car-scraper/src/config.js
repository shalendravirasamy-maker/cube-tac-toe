export const SEARCH_TARGETS = [
  {
    make: 'Honda',
    model: 'Civic RS',
    yearFrom: 2021,
    yearTo: 2026,
    titleKeywords: ['civic', 'rs'],
    excludeKeywords: [],
  },
  {
    make: 'Mazda',
    model: 'Mazda 3 2.0 Astina',
    yearFrom: 2021,
    yearTo: 2026,
    titleKeywords: ['mazda', '3', 'astina'],
    excludeKeywords: [],
  },
];

// Search URL templates per site — {yearFrom} and {yearTo} replaced at runtime
export const SITE_URLS = {
  autotrader: [
    'https://www.autotrader.co.za/cars-for-sale/honda/civic/rs/search?fromYear={yearFrom}&toYear={yearTo}',
    'https://www.autotrader.co.za/cars-for-sale/mazda/3/search?fromYear={yearFrom}&toYear={yearTo}',
  ],
  webuycars: [
    'https://www.webuycars.co.za/buy-a-car/Honda/Civic?yearFrom={yearFrom}&yearTo={yearTo}',
    'https://www.webuycars.co.za/buy-a-car/Mazda/3?yearFrom={yearFrom}&yearTo={yearTo}',
  ],
  'cars-co-za': [
    'https://www.cars.co.za/usedcars/Honda/Civic/?yearfrom={yearFrom}&yearto={yearTo}',
    'https://www.cars.co.za/usedcars/Mazda/3/?yearfrom={yearFrom}&yearto={yearTo}',
  ],
  gumtree: [
    'https://www.gumtree.co.za/s-cars-bakkies/honda~civic/v1c9077a2mamop{page}',
    'https://www.gumtree.co.za/s-cars-bakkies/mazda~3/v1c9077a2mamop{page}',
  ],
};

export const SCRAPER_CONFIG = {
  headless: process.env.HEADLESS !== 'false',
  retries: 3,
  baseDelay: 2000,
  pageLoadTimeout: 30000,
  minDelay: 2000,
  maxDelay: 5000,
  maxGumtreePages: 5,
};
