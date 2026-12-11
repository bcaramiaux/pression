const axios = require('axios');
const Parser = require('rss-parser');
const FEEDS = require('./feeds');

const parser = new Parser();

// Chaque flux a ce délai maximum. Les flux sont récupérés en parallèle,
// donc le scraping complet reste sous la limite de 10 s des fonctions Netlify.
const FEED_TIMEOUT_MS = 6000;

function parseDate(item) {
  const raw = item.isoDate || item.pubDate || item.published || item.updated;
  const d = raw ? new Date(raw) : null;
  return d && !isNaN(d) ? d : null;
}

async function fetchFeed({ url, source, categorie }) {
  const response = await axios.get(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PressionRSS/1.0)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    },
    timeout: FEED_TIMEOUT_MS,
    responseType: 'text',
  });
  const feed = await parser.parseString(response.data);
  const now = new Date();
  return (feed.items || [])
    .filter((item) => item.title && item.link)
    .map((item) => {
      const publishedAt = parseDate(item) || now;
      return {
        titre: item.title.trim(),
        description: (item.contentSnippet || item.summary || '').trim().slice(0, 500),
        lien: item.link.trim(),
        source,
        categorie: categorie || null,
        date: publishedAt.toISOString(),
        publishedAt,
      };
    });
}

// Récupère tous les flux en parallèle. Renvoie les articles (dédoublonnés par
// lien) et la liste des flux en échec.
async function scrapeAll(feeds = FEEDS) {
  const results = await Promise.allSettled(feeds.map(fetchFeed));
  const byLink = new Map();
  const errors = [];
  const counts = {};

  results.forEach((result, i) => {
    const { source } = feeds[i];
    if (result.status === 'fulfilled') {
      counts[source] = result.value.length;
      if (result.value.length === 0) errors.push({ source, error: 'Flux vide' });
      result.value.forEach((a) => byLink.set(a.lien, a));
    } else {
      counts[source] = 0;
      const err = result.reason;
      const msg = err.response ? `HTTP ${err.response.status}` : err.message;
      console.error(`Erreur pour ${source}: ${msg}`);
      errors.push({ source, error: msg });
    }
  });

  return { articles: [...byLink.values()], errors, counts, scrapedAt: new Date() };
}

module.exports = { scrapeAll, FEEDS };
