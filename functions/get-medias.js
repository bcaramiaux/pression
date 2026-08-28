const Parser = require('rss-parser');
const parser = new Parser();

exports.handler = async (event) => {
  try {
    // Liste des flux RSS à parser
    const feeds = [
      'https://www.lemonde.fr/rss/une.xml',
      'https://www.liberation.fr/arc/0101/feed/'
    ];

    // Récupérer les articles de chaque flux
    const allMedias = [];
    for (const feedUrl of feeds) {
      const feed = await parser.parseURL(feedUrl);
      const mediasFromFeed = feed.items.map(item => ({
        titre: item.title,
        description: item.contentSnippet || "Aucune description disponible",
        lien: item.link,
        source: feedUrl === 'https://www.lemonde.fr/rss/une.xml' ? 'Le Monde' : 'Libération'
      }));
      allMedias.push(...mediasFromFeed);
    }

    return {
      statusCode: 200,
      body: JSON.stringify(allMedias),
      headers: { 'Content-Type': 'application/json' },
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Erreur lors de la récupération des flux RSS" }),
    };
  }
};