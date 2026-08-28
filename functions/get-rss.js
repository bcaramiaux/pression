const axios = require('axios');
const Parser = require('rss-parser');
const { MongoClient } = require('mongodb');

const parser = new Parser();

const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = 'news_db';
const COLLECTION_NAME = 'articles';

// Réutilise la connexion entre les invocations de la fonction (important en serverless)
let cachedClient = null;

async function getDb() {
  if (cachedClient) {
    return cachedClient.db(DB_NAME);
  }
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  cachedClient = client;
  return client.db(DB_NAME);
}

exports.handler = async (event) => {
  try {
    const feeds = [
      { url: 'https://www.lemonde.fr/rss/une.xml', source: 'Le Monde' },
      { url: 'https://www.liberation.fr/arc/outboundfeeds/rss/?outputType=xml', source: 'Libération' },
      { url: 'https://www.lejdd.fr/rss.xml', source: 'JDD' },
      // Ajoutez d'autres flux ici une fois confirmés
    ];

    const allMedias = [];

    for (const { url, source } of feeds) {
      try {
        console.log(`Récupération du flux : ${url}`);
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; RSSFetcher/1.0)',
            'Accept': 'application/rss+xml, application/xml, text/xml, */*',
          },
          timeout: 10000,
        });

        const feed = await parser.parseString(response.data);

        if (!feed.items || feed.items.length === 0) {
          console.warn(`Aucun article trouvé pour ${source}`);
          continue;
        }

        feed.items.forEach((item) => {
          allMedias.push({
            titre: item.title || 'Titre inconnu',
            description: item.contentSnippet || item.summary || 'Aucune description',
            lien: item.link || '#',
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
        body: JSON.stringify({ message: "Aucun article trouvé." }),
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      };
    }

    // Trie du plus récent au plus ancien
    allMedias.sort((a, b) => new Date(b.date) - new Date(a.date));

    // --- Sauvegarde en base de données ---
    let insertedCount = 0;
    try {
      const db = await getDb();
      const collection = db.collection(COLLECTION_NAME);

      // Upsert par "lien" (URL de l'article) pour éviter les doublons
      const operations = allMedias.map((media) => ({
        updateOne: {
          filter: { lien: media.lien },
          update: {
            $set: media,
            $setOnInsert: { createdAt: new Date() },
          },
          upsert: true,
        },
      }));

      const result = await collection.bulkWrite(operations, { ordered: false });
      insertedCount = result.upsertedCount;
      console.log(`${insertedCount} nouveaux articles insérés en base.`);
    } catch (dbError) {
      // On ne bloque pas la réponse si la DB échoue : on log et on continue
      console.error('Erreur base de données :', dbError.message);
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
    console.error('Erreur globale :', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Erreur lors de la récupération des flux RSS' }),
    };
  }
};
