// GET /api/get-rss?from=<ISO>&to=<ISO>&sources=Le%20Monde,Libération&limit=1000
//
// Renvoie les articles publiés entre "from" et "to".
// - Avec MongoDB (variable MONGODB_URI) : les articles viennent de l'archive,
//   qui est alimentée tous les quarts d'heure par la fonction planifiée
//   "scrape-scheduled" (et ici même si le dernier scraping a plus de 20 min).
//   C'est ce qui permet de remonter sur 7, 30 ou 90 jours : un flux RSS ne
//   contient en général que les derniers articles publiés.
// - Sans MongoDB : les flux sont scrapés en direct et filtrés sur la période.
const { scrapeAll, FEEDS } = require('../lib/scrape');
const { getDb, getScrapeStatus, findArticles } = require('../lib/db');
const { scrapeAndStore } = require('../lib/scrape-and-store');

const STALE_AFTER_MS = 20 * 60 * 1000;
const MAX_LIMIT = 5000;

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

function parseParams(qs = {}) {
  const now = new Date();
  let to = qs.to ? new Date(qs.to) : now;
  let from = qs.from ? new Date(qs.from) : new Date(to.getTime() - 24 * 3600 * 1000);
  if (isNaN(from) || isNaN(to)) throw new Error('Paramètres "from"/"to" invalides (format ISO attendu).');
  if (from > to) [from, to] = [to, from];
  const sources = qs.sources ? qs.sources.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const limit = Math.min(Math.max(parseInt(qs.limit, 10) || 1000, 1), MAX_LIMIT);
  return { from, to, sources, limit };
}

exports.handler = async (event) => {
  let params;
  try {
    params = parseParams(event.queryStringParameters || {});
  } catch (e) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: e.message }) };
  }
  const { from, to, sources, limit } = params;

  try {
    let db = null;
    try {
      db = await getDb();
    } catch (dbError) {
      console.error('Base de données indisponible :', dbError.message);
    }

    let payload;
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
      const found = await findArticles(db, { from, to, sources, limit });
      payload = {
        mode: 'archive',
        ...found,
        scrapedAt: status ? status.scrapedAt : null,
        errors: status ? status.errors || [] : [],
      };
    } else {
      const live = await scrapeAll();
      const inWindow = live.articles
        .filter((a) => a.publishedAt >= from && a.publishedAt <= to)
        .filter((a) => !sources.length || sources.includes(a.source))
        .sort((a, b) => b.publishedAt - a.publishedAt);
      const oldest = live.articles.reduce((m, a) => (!m || a.publishedAt < m ? a.publishedAt : m), null);
      payload = {
        mode: 'live',
        articles: inWindow.slice(0, limit),
        total: inWindow.length,
        archiveStart: oldest,
        scrapedAt: live.scrapedAt,
        errors: live.errors,
      };
    }

    // Les articles n'ont pas besoin du champ Date interne côté client.
    payload.articles = payload.articles.map(({ publishedAt, ...a }) => a);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ...payload,
        from: from.toISOString(),
        to: to.toISOString(),
        sources: FEEDS.map((f) => ({ source: f.source, categorie: f.categorie })),
      }),
    };
  } catch (error) {
    console.error('Erreur globale :', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Erreur lors de la récupération des flux RSS', details: error.message }),
    };
  }
};
