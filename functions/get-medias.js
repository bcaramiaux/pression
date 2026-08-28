const axios = require('axios');

exports.handler = async (event) => {
  try {
    const feeds = [
      { url: 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.lemonde.fr%2Frss%2Fune.xml', source: 'Le Monde' },
      { url: 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.liberation.fr%2Farc%2F0101%2Ffeed%2F', source: 'Libération' }
    ];

    const allMedias = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0); // Début de la journée (00:00:00)

    for (const { url, source } of feeds) {
      try {
        console.log(`Récupération du flux : ${url}`);
        const response = await axios.get(url);
        const items = response.data.items || [];

        if (items.length === 0) {
          console.warn(`Aucun article trouvé pour ${url}`);
          continue;
        }

        const mediasFromFeed = items.map((item) => {
          const pubDate = new Date(item.pubDate || item.isoDate || today);

          return {
            titre: item.title || "Titre inconnu",
            description: item.description || "Aucune description disponible",
            lien: item.link || "#",
            source: source,
            date: pubDate.toISOString(), // Stocke la date au format ISO
            pubDate: pubDate, // Objet Date pour comparaison
          };
        });

        // Filtre les articles publiés aujourd'hui
        const todayMedias = mediasFromFeed.filter(media => {
          const mediaDate = new Date(media.date);
          return mediaDate >= today;
        });

        allMedias.push(...todayMedias);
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