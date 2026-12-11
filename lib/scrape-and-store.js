const { scrapeAll } = require('./scrape');
const { saveArticles, saveScrapeStatus, ensureIndexes } = require('./db');

async function scrapeAndStore(db) {
  const result = await scrapeAll();
  if (db) {
    await ensureIndexes(db).catch((e) => console.error('Index :', e.message));
    result.inserted = await saveArticles(db, result.articles);
    await saveScrapeStatus(db, result);
    console.log(`${result.inserted} nouveaux articles, ${result.errors.length} flux en échec.`);
  }
  return result;
}

module.exports = { scrapeAndStore };
