// GET /api/get-llm-topics?day=YYYY-MM-DD
//
// Résumés des sujets écrits chaque jour par un modèle de langue local (voir
// scripts/llm-topics.js et la GitHub Action llm-topics.yml), lus dans la
// collection MongoDB `llm_topics`. Sans `day`, renvoie le plus récent.
const { getDb } = require('../lib/db');

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

exports.handler = async (event) => {
  const qs = event.queryStringParameters || {};
  if (qs.day && !/^\d{4}-\d{2}-\d{2}$/.test(qs.day)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Paramètre "day" invalide (AAAA-MM-JJ).' }) };
  }
  try {
    const db = await getDb();
    if (!db) {
      return { statusCode: 503, headers, body: JSON.stringify({ error: 'Archive MongoDB non configurée (MONGODB_URI).' }) };
    }
    const col = db.collection('llm_topics');
    const [doc, days] = await Promise.all([
      qs.day ? col.findOne({ _id: qs.day }) : col.find().sort({ _id: -1 }).limit(1).next(),
      col.find({}, { projection: { _id: 1 } }).sort({ _id: -1 }).limit(60).toArray(),
    ]);
    return {
      statusCode: 200,
      headers: { ...headers, 'Cache-Control': 'public, max-age=600' },
      body: JSON.stringify({
        days: days.map((d) => d._id),
        summary: doc ? { day: doc._id, ...doc, _id: undefined } : null,
      }),
    };
  } catch (error) {
    console.error('Erreur :', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Erreur lors de la lecture des résumés', details: error.message }),
    };
  }
};
