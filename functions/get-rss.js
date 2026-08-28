const axios = require('axios');
const Parser = require('rss-parser');
const parser = new Parser();

exports.handler = async (event) => {
  try {
    // Proxy pour contourner les blocages CORS
    const proxyUrl = 'https://api.allorigins.win/raw?url=';
    const feeds = [
      { url: `${proxyUrl}${encodeURIComponent('https://www.lemonde.fr/rss/une.xml')}`, source: 'Le Monde' },
      { url: `${proxyUrl}${encodeURIComponent('https://www.liberation.fr/arc/0101/feed/')}`, source: 'Libération' },
    ];

    const allMedias = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0); // Début de la journée

    for (const { url, source } of feeds) {
      try {
        console.log(`Récupération du flux : ${url}`);
        const response = await axios.get(url);
        const feed = await parser.parseString(response.data);

        if (!feed.items || feed.items.length === 0) {
          console.warn(`Aucun article trouvé pour ${source}`);
          continue;
        }

        // Filtre les articles publiés aujourd'hui
        const todayMedias = feed.items.filter((item) => {
          const pubDate = new Date(item.pubDate || item.isoDate || today);
          return pubDate >= today;
        });

        todayMedias.forEach((item) => {
          allMedias.push({
            titre: item.title || "Titre inconnu",
            description: item.contentSnippet || item.summary || "Aucune description",
            lien: item.link || "#",
            source: source,
            date: item.pubDate || new Date().toISOString(),
          });
        });
      } catch (error) {
        console.error(`Erreur pour ${source}:`, error.message);
      }
    }

    if (allMedias.length === 0) {
      return {
        statusCode: 200,
        body: JSON.stringify({ message: "Aucun article trouvé pour aujourd'hui." }),
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      };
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
    console.error("Erreur globale :", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Erreur lors de la récupération des flux RSS" }),
    };
  }
};