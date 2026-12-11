// GET /api/get-topics?from=<ISO>&to=<ISO>&sources=Le%20Monde,RFI
//
// Synthèse des sujets traités par les médias sur la période : les articles
// sont regroupés par mots-clés partagés entre médias (voir lib/topics.js).
// Même source de données que get-rss (archive MongoDB ou scraping en direct).
const { FEEDS } = require('../lib/scrape');
const { loadArticles, parseParams } = require('../lib/articles');
const { buildTopics } = require('../lib/topics');

// Au-delà, on analyse les articles les plus récents (limite de temps et de
// mémoire des fonctions Netlify).
const MAX_ARTICLES = 20000;

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

exports.handler = async (event) => {
  const qs = event.queryStringParameters || {};
  let params;
  try {
    params = parseParams(qs, { defaultLimit: MAX_ARTICLES, maxLimit: MAX_ARTICLES });
  } catch (e) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: e.message }) };
  }
  const { from, to } = params;
  const timeZone = /^[A-Za-z_]+\/[A-Za-z_\/-]+$/.test(qs.tz || '') ? qs.tz : 'Europe/Paris';

  try {
    const data = await loadArticles({
      ...params,
      projection: { _id: 0, titre: 1, description: 1, lien: 1, source: 1, date: 1 },
    });
    let synthesis;
    try {
      synthesis = buildTopics(data.articles, { timeZone });
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      synthesis = buildTopics(data.articles, { timeZone: 'Europe/Paris' });
    }

    return {
      statusCode: 200,
      headers: { ...headers, 'Cache-Control': 'public, max-age=300' },
      body: JSON.stringify({
        mode: data.mode,
        total: data.total,
        analysed: data.articles.length,
        archiveStart: data.archiveStart,
        scrapedAt: data.scrapedAt,
        errors: data.errors,
        ...synthesis,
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
      body: JSON.stringify({ error: 'Erreur lors de la synthèse des sujets', details: error.message }),
    };
  }
};
