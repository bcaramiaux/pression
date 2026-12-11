// GET /api/get-rss?from=<ISO>&to=<ISO>&sources=Le%20Monde,Libération&limit=1000
//
// Renvoie les articles publiés entre "from" et "to".
// - Avec MongoDB (variable MONGODB_URI) : les articles viennent de l'archive,
//   qui est alimentée tous les quarts d'heure par la fonction planifiée
//   "scrape-scheduled" (et ici même si le dernier scraping a plus de 20 min).
//   C'est ce qui permet de remonter sur 7, 30 ou 90 jours : un flux RSS ne
//   contient en général que les derniers articles publiés.
// - Sans MongoDB : les flux sont scrapés en direct et filtrés sur la période.
const { FEEDS } = require('../lib/scrape');
const { loadArticles, parseParams } = require('../lib/articles');

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

exports.handler = async (event) => {
  let params;
  try {
    params = parseParams(event.queryStringParameters || {});
  } catch (e) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: e.message }) };
  }
  const { from, to } = params;

  try {
    const payload = await loadArticles(params);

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
