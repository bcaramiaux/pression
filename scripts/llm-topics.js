#!/usr/bin/env node
// Résumés quotidiens des sujets par un petit modèle de langue local (Ollama).
//
// Lancé chaque jour par la GitHub Action .github/workflows/llm-topics.yml :
// 1. lit les articles des dernières heures (archive MongoDB, ou flux en direct
//    sans MONGODB_URI) ;
// 2. les regroupe avec les mêmes sujets par mots-clés que la page « Sujets »
//    (lib/topics.js, inchangé) ;
// 3. pour chaque sujet, demande au modèle un JSON strict : nom du sujet,
//    synthèse de 2 à 3 phrases, médias qui en parlent ; la réponse est
//    vérifiée et redemandée si elle ne convient pas ;
// 4. enregistre le résultat dans la collection MongoDB `llm_topics` (un
//    document par jour) et, si demandé, dans un fichier JSON.
//
// Aucun service payant : le modèle tourne sur la machine qui lance le script.
//
// Variables d'environnement :
//   MONGODB_URI          archive des articles et destination des résumés
//   OLLAMA_HOST          défaut http://127.0.0.1:11434
//   OLLAMA_MODEL         défaut qwen2.5:3b
//   LLM_TOPICS_HOURS     fenêtre analysée, défaut 24
//   LLM_TOPICS_MAX       nombre de sujets résumés, défaut 20
//   LLM_TOPICS_DRY_RUN   "1" : n'écrit rien dans MongoDB
//   LLM_TOPICS_OUT       chemin d'un fichier JSON à écrire
//   GITHUB_STEP_SUMMARY  (Actions) reçoit un résumé lisible du résultat
const fs = require('fs');
const { getDb } = require('../lib/db');
const { loadArticles } = require('../lib/articles');
const { buildTopics } = require('../lib/topics');

const OLLAMA_HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
const MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:3b';
const HOURS = Number(process.env.LLM_TOPICS_HOURS) || 24;
const MAX_TOPICS = Number(process.env.LLM_TOPICS_MAX) || 20;
const DRY_RUN = process.env.LLM_TOPICS_DRY_RUN === '1';
const OUT = process.env.LLM_TOPICS_OUT || '';
const TIME_ZONE = 'Europe/Paris';

// Taille de l'entrée envoyée au modèle pour un sujet : c'est la lecture qui
// prend le plus de temps sur CPU.
const MAX_HEADLINES = 30;
const DESCRIPTION_CHARS = 160;
const ATTEMPTS = 3;

const SCHEMA = {
  type: 'object',
  properties: {
    nom: { type: 'string' },
    synthese: { type: 'string' },
    articles: { type: 'array', items: { type: 'integer' } },
  },
  required: ['nom', 'synthese', 'articles'],
};

const SYSTEM = [
  'Tu es un journaliste qui rédige une revue de presse en français.',
  'On te donne des titres d\'articles de plusieurs médias, regroupés automatiquement autour d\'un même sujet.',
  'Les articles sont numérotés. Le regroupement est imparfait : certains articles parlent d\'autre chose.',
  'Commence par repérer le sujet principal, celui que partagent la plupart des articles, puis réponds uniquement par un objet JSON avec trois champs :',
  '- "nom" : le nom du sujet, court et précis (3 à 8 mots), sans guillemets ni point final ;',
  '- "synthese" : 2 ou 3 phrases factuelles et neutres qui résument ce que disent les articles sur ce sujet principal, sans rien inventer au-delà des titres ;',
  '- "articles" : les numéros des articles qui traitent vraiment de ce sujet principal. N\'y mets pas les articles hors sujet, même s\'ils partagent un mot-clé.',
  'Ignore les articles hors sujet dans le nom et la synthèse.',
].join('\n');

function dayKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date);
}

function clean(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Articles d'un sujet : l'index du regroupement n'étant pas exposé par
// buildTopics, on reprend les titres retenus puis on complète avec les autres
// articles qui contiennent le libellé ou un mot-clé du sujet.
function articlesOf(topic, articles) {
  const picked = new Map();
  for (const h of topic.headlines) picked.set(h.lien, h);
  const needles = [topic.label, ...topic.keywords].map((k) => k.toLowerCase());
  for (const a of articles) {
    if (picked.size >= MAX_HEADLINES) break;
    if (picked.has(a.lien)) continue;
    const title = a.titre.toLowerCase();
    if (needles.some((n) => title.includes(n))) picked.set(a.lien, a);
  }
  const byLink = new Map(articles.map((a) => [a.lien, a]));
  return [...picked.values()].map((h) => byLink.get(h.lien) || h);
}

function buildPrompt(topic, items) {
  const lines = items.map((a, i) => {
    const desc = clean(a.description, DESCRIPTION_CHARS);
    return `${i + 1}. [${a.source}] ${clean(a.titre, 200)}${desc ? ` — ${desc}` : ''}`;
  });
  return [
    `Mots-clés du regroupement : ${[topic.label, ...topic.keywords, ...topic.related].join(', ')}`,
    '',
    'Articles :',
    ...lines,
  ].join('\n');
}

async function chat(messages) {
  const response = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages,
      stream: false,
      format: SCHEMA,
      options: { temperature: 0.2, num_ctx: 6144, num_predict: 400 },
    }),
  });
  if (!response.ok) throw new Error(`Ollama HTTP ${response.status} : ${await response.text()}`);
  const data = await response.json();
  return {
    content: data.message && data.message.content,
    promptTokens: data.prompt_eval_count || 0,
    outputTokens: data.eval_count || 0,
  };
}

function sentences(text) {
  return text.split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Þ«"0-9])/u).filter((s) => s.trim().length > 0);
}

// Vérifie et normalise la réponse. Renvoie { value } ou { error }.
// `items` : les articles envoyés au modèle, dans l'ordre de leur numéro.
function validate(raw, items) {
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return { error: 'la réponse n\'est pas du JSON valide' };
  }
  if (!obj || typeof obj !== 'object') return { error: 'la réponse n\'est pas un objet JSON' };
  const nom = clean(obj.nom, 120).replace(/^["«\s]+|["»\s.]+$/g, '');
  const synthese = clean(obj.synthese, 900);
  if (nom.length < 3 || nom.length > 90) return { error: '"nom" doit faire entre 3 et 90 caractères' };
  if (synthese.length < 60) return { error: '"synthese" est trop courte : il faut 2 ou 3 phrases' };
  const n = sentences(synthese).length;
  if (n < 2 || n > 4) return { error: `"synthese" doit contenir 2 ou 3 phrases (reçu : ${n})` };

  // Articles retenus : numéros valides uniquement. Les médias et les titres
  // sources affichés en découlent, pour ne pas montrer d'article hors sujet.
  const picked = [...new Set((Array.isArray(obj.articles) ? obj.articles : [])
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= items.length))]
    .map((n) => items[n - 1]);
  const minArticles = Math.min(2, items.length);
  if (picked.length < minArticles) {
    return { error: `"articles" doit lister les numéros (de 1 à ${items.length}) des articles qui traitent du sujet` };
  }
  return { value: { nom, synthese, articles: picked } };
}

async function summarise(topic, articles) {
  const items = articlesOf(topic, articles);
  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: buildPrompt(topic, items) },
  ];
  let lastError = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const started = Date.now();
    const reply = await chat(messages);
    const check = validate(reply.content || '', items);
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (check.value) {
      console.log(`  ✓ ${check.value.nom} (${secs} s, ${reply.promptTokens} + ${reply.outputTokens} tokens)`);
      console.log(`    ${check.value.articles.length}/${items.length} articles retenus`);
      for (const a of items) {
        if (!check.value.articles.includes(a)) console.log(`    hors sujet : [${a.source}] ${clean(a.titre, 100)}`);
      }
      return { ...check.value, articlesSent: items.length };
    }
    lastError = check.error;
    console.log(`  ✗ essai ${attempt} : ${check.error} (${secs} s)`);
    messages.push(
      { role: 'assistant', content: reply.content || '' },
      { role: 'user', content: `Réponse refusée : ${check.error}. Renvoie uniquement l'objet JSON corrigé.` },
    );
  }
  throw new Error(lastError);
}

// Médias des articles retenus, du plus au moins représenté.
function mediasOf(articles) {
  const count = new Map();
  for (const a of articles) count.set(a.source, (count.get(a.source) || 0) + 1);
  return [...count].sort((x, y) => y[1] - x[1]).map(([source]) => source);
}

// Titres sources : le plus récent de chaque média, médias les plus présents d'abord.
function headlinesOf(articles, max) {
  const latest = new Map();
  for (const a of articles) {
    const cur = latest.get(a.source);
    if (!cur || new Date(a.date) > new Date(cur.date)) latest.set(a.source, a);
  }
  return mediasOf(articles).slice(0, max).map((source) => {
    const a = latest.get(source);
    return { titre: a.titre, lien: a.lien, source: a.source, date: a.date };
  });
}

function markdownSummary(doc) {
  const lines = [
    `## Résumés des sujets du ${doc._id}`,
    '',
    `${doc.topics.length} sujets résumés par \`${doc.model}\` à partir de ${doc.articleCount} articles `
      + `(${doc.from.toISOString()} → ${doc.to.toISOString()}), en ${Math.round(doc.durationSeconds / 60)} min.`,
    doc.failed.length ? `\n${doc.failed.length} sujet(s) écarté(s) : ${doc.failed.map((f) => `${f.label} (${f.error})`).join(' ; ')}` : '',
    '',
  ];
  for (const t of doc.topics) {
    lines.push(`### ${t.nom}`, '', t.synthese, '', `*${t.medias.join(', ')}* · ${t.articleCount} articles · mots-clés : ${t.label}`, '');
  }
  return lines.join('\n');
}

async function main() {
  const started = Date.now();
  const to = new Date();
  const from = new Date(to.getTime() - HOURS * 3600 * 1000);

  const data = await loadArticles({
    from,
    to,
    sources: [],
    limit: 20000,
    projection: { _id: 0, titre: 1, description: 1, lien: 1, source: 1, date: 1 },
  });
  console.log(`${data.articles.length} articles (${data.mode}) du ${from.toISOString()} au ${to.toISOString()}.`);
  if (!data.articles.length) throw new Error('Aucun article sur la période.');

  const synthesis = buildTopics(data.articles, { maxTopics: MAX_TOPICS, timeZone: TIME_ZONE });
  console.log(`${synthesis.topics.length} sujets par mots-clés. Modèle : ${MODEL}.`);

  const topics = [];
  const failed = [];
  for (const [i, topic] of synthesis.topics.entries()) {
    console.log(`[${i + 1}/${synthesis.topics.length}] ${topic.label} (${topic.articleCount} articles)`);
    try {
      const s = await summarise(topic, data.articles);
      topics.push({
        rank: topics.length + 1,
        nom: s.nom,
        synthese: s.synthese,
        medias: mediasOf(s.articles),
        label: topic.label,
        keywords: topic.keywords,
        articleCount: topic.articleCount,
        sourceCount: topic.sourceCount,
        sources: topic.sources,
        articlesKept: s.articles.length,
        articlesSent: s.articlesSent,
        headlines: headlinesOf(s.articles, 5),
        firstSeen: topic.firstSeen,
        lastSeen: topic.lastSeen,
      });
    } catch (e) {
      console.log(`  sujet écarté : ${e.message}`);
      failed.push({ label: topic.label, error: e.message });
    }
  }

  const doc = {
    _id: dayKey(to),
    generatedAt: new Date(),
    model: MODEL,
    from,
    to,
    mode: data.mode,
    articleCount: synthesis.articleCount,
    sourceCount: synthesis.sourceCount,
    topics,
    failed,
    durationSeconds: Math.round((Date.now() - started) / 1000),
  };

  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdownSummary(doc));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(doc, null, 2));

  if (!topics.length) throw new Error('Aucun sujet n\'a pu être résumé.');

  if (DRY_RUN) {
    console.log('Essai à blanc : rien n\'est écrit dans MongoDB.');
  } else {
    const db = await getDb();
    if (!db) throw new Error('MONGODB_URI manquant : impossible d\'enregistrer les résumés.');
    const col = db.collection('llm_topics');
    await col.replaceOne({ _id: doc._id }, doc, { upsert: true });
    await col.createIndex({ generatedAt: -1 });
    console.log(`Enregistré dans llm_topics/${doc._id}.`);
  }
  console.log(`${topics.length} sujets résumés, ${failed.length} écartés, en ${doc.durationSeconds} s.`);
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

module.exports = { main, validate, sentences, buildPrompt, articlesOf, headlinesOf };
