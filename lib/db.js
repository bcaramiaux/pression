const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = 'news_db';

// Réutilise la connexion entre les invocations (important en serverless).
let clientPromise = null;

async function getDb() {
  if (!MONGODB_URI) return null;
  if (!clientPromise) {
    const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 4000 });
    clientPromise = client.connect().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  const client = await clientPromise;
  return client.db(DB_NAME);
}

async function saveArticles(db, articles) {
  if (!articles.length) return 0;
  const operations = articles.map((a) => ({
    updateOne: {
      filter: { lien: a.lien },
      update: { $set: a, $setOnInsert: { createdAt: new Date() } },
      upsert: true,
    },
  }));
  const result = await db.collection('articles').bulkWrite(operations, { ordered: false });
  return result.upsertedCount;
}

async function saveScrapeStatus(db, { scrapedAt, errors, counts }) {
  await db
    .collection('meta')
    .updateOne({ _id: 'lastScrape' }, { $set: { scrapedAt, errors, counts } }, { upsert: true });
}

async function getScrapeStatus(db) {
  return db.collection('meta').findOne({ _id: 'lastScrape' });
}

async function ensureIndexes(db) {
  await db.collection('articles').createIndex({ publishedAt: -1 });
  await db.collection('articles').createIndex({ lien: 1 }, { unique: true });
}

async function findArticles(db, { from, to, sources, limit, projection }) {
  const query = { publishedAt: { $gte: from, $lte: to } };
  if (sources && sources.length) query.source = { $in: sources };
  const col = db.collection('articles');
  const [articles, total, oldest] = await Promise.all([
    col
      .find(query, { projection: projection || { _id: 0, createdAt: 0 } })
      .sort({ publishedAt: -1 })
      .limit(limit)
      .toArray(),
    col.countDocuments(query),
    col.find({ publishedAt: { $type: 'date' } }).sort({ publishedAt: 1 }).limit(1).project({ publishedAt: 1 }).next(),
  ]);
  return { articles, total, archiveStart: oldest ? oldest.publishedAt : null };
}

module.exports = { getDb, saveArticles, saveScrapeStatus, getScrapeStatus, ensureIndexes, findArticles };
