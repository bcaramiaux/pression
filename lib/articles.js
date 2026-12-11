// Récupère les articles d'une période, depuis l'archive MongoDB si elle est
// configurée (MONGODB_URI), sinon en scrapant les flux en direct.
// Partagé par get-rss (liste des titres) et get-topics (synthèse des sujets).
const { scrapeAll } = require('./scrape');
const { getDb, getScrapeStatus, findArticles } = require('./db');
const { scrapeAndStore } = require('./scrape-and-store');

const STALE_AFTER_MS = 20 * 60 * 1000;

async function loadArticles({ from, to, sources, limit, projection }) {
  let db = null;
  try {
    db = await getDb();
  } catch (dbError) {
    console.error('Base de données indisponible :', dbError.message);
  }

  if (db) {
    let status = await getScrapeStatus(db);
    const stale = !status || Date.now() - new Date(status.scrapedAt).getTime() > STALE_AFTER_MS;
    if (stale && to.getTime() > Date.now() - STALE_AFTER_MS) {
      try {
        status = await scrapeAndStore(db);
      } catch (e) {
        console.error('Scraping :', e.message);
      }
    }
    const found = await findArticles(db, { from, to, sources, limit, projection });
    return {
      mode: 'archive',
      ...found,
      scrapedAt: status ? status.scrapedAt : null,
      errors: status ? status.errors || [] : [],
    };
  }

  const live = await scrapeAll();
  const inWindow = live.articles
    .filter((a) => a.publishedAt >= from && a.publishedAt <= to)
    .filter((a) => !sources.length || sources.includes(a.source))
    .sort((a, b) => b.publishedAt - a.publishedAt);
  const oldest = live.articles.reduce((m, a) => (!m || a.publishedAt < m ? a.publishedAt : m), null);
  return {
    mode: 'live',
    articles: inWindow.slice(0, limit),
    total: inWindow.length,
    archiveStart: oldest,
    scrapedAt: live.scrapedAt,
    errors: live.errors,
  };
}

// Lit from/to/sources/limit depuis la query string.
function parseParams(qs = {}, { defaultLimit = 1000, maxLimit = 5000 } = {}) {
  const now = new Date();
  let to = qs.to ? new Date(qs.to) : now;
  let from = qs.from ? new Date(qs.from) : new Date(to.getTime() - 24 * 3600 * 1000);
  if (isNaN(from) || isNaN(to)) throw new Error('Paramètres "from"/"to" invalides (format ISO attendu).');
  if (from > to) [from, to] = [to, from];
  const sources = qs.sources ? qs.sources.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const limit = Math.min(Math.max(parseInt(qs.limit, 10) || defaultLimit, 1), maxLimit);
  return { from, to, sources, limit };
}

module.exports = { loadArticles, parseParams };
