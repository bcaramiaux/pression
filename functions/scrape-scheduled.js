// Fonction planifiée (voir netlify.toml) : scrape tous les flux tous les quarts
// d'heure et les enregistre dans MongoDB, pour constituer l'archive qui permet
// d'afficher les 7, 30 ou 90 derniers jours.
const { getDb } = require('../lib/db');
const { scrapeAndStore } = require('../lib/scrape-and-store');

exports.handler = async () => {
  const db = await getDb();
  if (!db) {
    console.warn('MONGODB_URI absent : rien à archiver.');
    return { statusCode: 200 };
  }
  const result = await scrapeAndStore(db);
  return {
    statusCode: 200,
    body: JSON.stringify({ inserted: result.inserted, errors: result.errors }),
  };
};
