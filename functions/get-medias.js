const Parser = require('rss-parser');
const parser = new Parser();

exports.handler = async (event) => {
  try {
    const proxyUrl = 'https://cors-anywhere.herokuapp.com/';
    const feeds = [
      { url: `${proxyUrl}https://www.lemonde.fr/rss/une.xml`, source: 'Le Monde' },
      { url: `${proxyUrl}https://www.liberation.fr/arc/0101/feed/`, source: 'Libération' }
    ];

    const allMedias = [];
    for (const { url, source } of feeds) {
      try {
        console.log(`Récupération du flux : ${url}`);
        const feed = await parser.parseURL(url);
        if (!feed.items || feed.items.length === 0) {
          console.warn(`Aucun article trouvé pour ${url}`);
          continue;
        }
        const mediasFromFeed = feed.items.map((item) => ({
          titre: item.title || "Titre inconnu",
          description: item.contentSnippet || item.summary || "Aucune description disponible",
          lien: item.link || "#",
          source: source,
        }));
        allMedias.push(...mediasFromFeed);
      } catch (feedError) {
        console.error(`Erreur pour le flux ${url}:`, feedError.message);
      }
    }

    return {
      statusCode: 200,
      body: JSON.stringify(allMedias),
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    };
  } catch (error) {
    console.error("Erreur globale dans get-medias :", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Erreur lors de la récupération des flux RSS",
        details: error.message,
      }),
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    };
  }
};