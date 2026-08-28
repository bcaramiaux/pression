const Parser = require('rss-parser');
const parser = new Parser();

exports.handler = async (event) => {
  try {
    const feeds = [
      'https://www.lemonde.fr/rss/une.xml',
      'https://www.liberation.fr/arc/0101/feed/'
    ];

    const allMedias = [];
    for (const feedUrl of feeds) {
      const feed = await parser.parseURL(feedUrl);
      const mediasFromFeed = feed.items.map((item) => ({
        titre: item.title,
        description: item.contentSnippet || item.summary || "Aucune description disponible",
        lien: item.link,
        source: new URL(feedUrl).hostname.replace('www.', ''),
      }));
      allMedias.push(...mediasFromFeed);
    }

    return {
      statusCode: 200,
      body: JSON.stringify(allMedias),
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*', // Autorise les requêtes CORS
      },
    };
  } catch (error) {
    console.error("Erreur dans get-medias :", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Erreur lors de la récupération des flux RSS" }),
    };
  }
};