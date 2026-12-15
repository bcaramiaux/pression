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
// 4. pour chaque sujet, un second appel décrit le traitement de chaque média
//    qui y consacre au moins deux articles (angle, acteurs cités, ce qui est
//    mis en avant) et la principale différence entre ces médias ;
// 5. enregistre le résultat dans la collection MongoDB `llm_topics` (un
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

// Synthèse par média : seulement pour les médias qui ont au moins deux
// articles sur le sujet (un seul titre ne dit rien d'une ligne éditoriale).
const MIN_ARTICLES_PER_MEDIA = 2;
const MAX_ANGLE_MEDIAS = 8;
const MAX_HEADLINES_PER_MEDIA = 6;

const SCHEMA = {
  type: 'object',
  properties: {
    nom: { type: 'string' },
    synthese: { type: 'string' },
  },
  required: ['nom', 'synthese'],
};

const SYSTEM = [
  'Tu es un journaliste qui rédige une revue de presse en français.',
  'On te donne des titres d\'articles de plusieurs médias, regroupés automatiquement autour d\'un même sujet.',
  'Le regroupement est imparfait : quelques articles peuvent parler d\'autre chose.',
  'Repère le sujet principal, celui que partagent la plupart des articles, puis réponds uniquement par un objet JSON avec deux champs :',
  '- "nom" : le nom du sujet, court et précis (3 à 8 mots), sans guillemets ni point final ;',
  '- "synthese" : 2 ou 3 phrases factuelles et neutres qui résument ce que disent les articles sur ce sujet principal, sans rien inventer au-delà des titres ;',
  'Ignore les articles hors sujet dans le nom et la synthèse.',
].join('\n');

function anglesSchema(medias) {
  return {
    type: 'object',
    properties: {
      divergence: { type: 'string' },
      medias: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            media: { type: 'string', enum: medias },
            angle: { type: 'string' },
          },
          required: ['media', 'angle'],
        },
      },
    },
    required: ['divergence', 'medias'],
  };
}

const ANGLES_SYSTEM = [
  'Tu es un journaliste spécialiste des médias qui compare la façon dont plusieurs médias traitent un même sujet.',
  'On te donne le résumé du sujet puis, pour chaque média, les titres (et parfois le chapô) de ses articles sur ce sujet.',
  'Réponds uniquement par un objet JSON avec deux champs :',
  '- "medias" : une entrée par média listé, avec "media" (son nom exact) et "angle" : 1 ou 2 phrases factuelles qui décrivent l\'angle choisi par ce média, les acteurs ou faits qu\'il met en avant, et le ton de ses titres s\'il est marqué ;',
  '- "divergence" : une seule phrase qui dit où ces médias se distinguent vraiment (angle, acteurs, cadrage). S\'ils traitent le sujet de la même façon, dis-le simplement.',
  'Appuie-toi seulement sur les titres et chapôs donnés : n\'invente aucune intention, aucune orientation politique et aucun fait absent des titres.',
  'Ne recopie pas le résumé général : décris ce qui est propre à chaque média.',
].join('\n');

function dayKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date);
}

function clean(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Articles d'un sujet : le cœur du regroupement, des plus centraux aux moins
// centraux (voir `members` dans lib/topics.js). Le choix est fait ici et non
// par le modèle : un modèle de 3B classe mal les articles hors sujet.
function articlesOf(topic, articles) {
  const { order, core } = topic.members;
  const n = Math.max(core, Math.min(order.length, 3));
  return order.slice(0, n).map((i) => articles[i]);
}

function buildPrompt(topic, items) {
  const lines = items.slice(0, MAX_HEADLINES).map((a) => {
    const desc = clean(a.description, DESCRIPTION_CHARS);
    return `- [${a.source}] ${clean(a.titre, 200)}${desc ? ` — ${desc}` : ''}`;
  });
  return [
    `Mots-clés du regroupement : ${[topic.label, ...topic.keywords, ...topic.related].join(', ')}`,
    '',
    'Articles :',
    ...lines,
  ].join('\n');
}

async function chat(messages, { format = SCHEMA, numPredict = 400 } = {}) {
  const response = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages,
      stream: false,
      format,
      options: { temperature: 0.2, num_ctx: 6144, num_predict: numPredict },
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
function validate(raw) {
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

  return { value: { nom, synthese } };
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
    const check = validate(reply.content || '');
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (check.value) {
      console.log(`  ✓ ${check.value.nom} (${secs} s, ${reply.promptTokens} + ${reply.outputTokens} tokens)`);
      console.log(`    ${items.length}/${topic.articleCount} articles au cœur du sujet, dont :`);
      for (const h of headlinesOf(items, 5)) console.log(`    · [${h.source}] ${clean(h.titre, 100)}`);
      return { ...check.value, articles: items, articlesSent: Math.min(items.length, MAX_HEADLINES) };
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

// Médias qui ont assez d'articles sur le sujet pour qu'on décrive leur angle,
// du plus au moins représenté.
function angleMediasOf(articles) {
  const bySource = new Map();
  for (const a of articles) {
    if (!bySource.has(a.source)) bySource.set(a.source, []);
    bySource.get(a.source).push(a);
  }
  return [...bySource]
    .filter(([, list]) => list.length >= MIN_ARTICLES_PER_MEDIA)
    .sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0], 'fr'))
    .slice(0, MAX_ANGLE_MEDIAS)
    .map(([media, list]) => ({ media, articles: list }));
}

function buildAnglesPrompt(synthese, groups) {
  const lines = [`Résumé du sujet : ${synthese}`, ''];
  for (const g of groups) {
    lines.push(`## ${g.media} (${g.articles.length} articles)`);
    for (const a of g.articles.slice(0, MAX_HEADLINES_PER_MEDIA)) {
      const desc = clean(a.description, DESCRIPTION_CHARS);
      lines.push(`- ${clean(a.titre, 200)}${desc ? ` — ${desc}` : ''}`);
    }
    lines.push('');
  }
  if (groups.length < 2) lines.push('Un seul média ici : renvoie "divergence" vide.');
  return lines.join('\n').trim();
}

// Vérifie la réponse sur les médias. Renvoie { value } ou { error }.
function validateAngles(raw, medias) {
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return { error: 'la réponse n\'est pas du JSON valide' };
  }
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.medias)) {
    return { error: 'il faut un objet JSON avec un tableau "medias"' };
  }
  const byMedia = new Map();
  for (const entry of obj.medias) {
    if (!entry || !medias.includes(entry.media) || byMedia.has(entry.media)) continue;
    byMedia.set(entry.media, clean(entry.angle, 500));
  }
  const missing = medias.filter((m) => !byMedia.has(m));
  if (missing.length) return { error: `il manque une entrée pour : ${missing.join(', ')}` };
  for (const [media, angle] of byMedia) {
    if (angle.length < 30) return { error: `l'angle de ${media} est trop court` };
    const n = sentences(angle).length;
    if (n > 3) return { error: `l'angle de ${media} doit tenir en 1 ou 2 phrases (reçu : ${n})` };
  }
  let divergence = '';
  if (medias.length >= 2) {
    divergence = clean(obj.divergence, 400);
    if (divergence.length < 20) return { error: '"divergence" est vide ou trop courte' };
    if (sentences(divergence).length > 2) return { error: '"divergence" doit tenir en une phrase' };
  }
  return { value: { divergence, angles: medias.map((m) => ({ media: m, angle: byMedia.get(m) })) } };
}

// Second appel : comment chaque média traite le sujet. Un échec n'écarte pas
// le sujet : il est simplement affiché sans synthèse par média.
async function describeMedias(synthese, articles) {
  const groups = angleMediasOf(articles);
  if (!groups.length) return { divergence: '', angles: [] };
  const medias = groups.map((g) => g.media);
  const messages = [
    { role: 'system', content: ANGLES_SYSTEM },
    { role: 'user', content: buildAnglesPrompt(synthese, groups) },
  ];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const started = Date.now();
    const reply = await chat(messages, { format: anglesSchema(medias), numPredict: 250 + 150 * medias.length });
    const check = validateAngles(reply.content || '', medias);
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (check.value) {
      console.log(`    ✓ ${medias.length} média(s) décrit(s) (${secs} s)`);
      if (check.value.divergence) console.log(`    ↔ ${check.value.divergence}`);
      const counts = new Map(groups.map((g) => [g.media, g.articles.length]));
      return {
        divergence: check.value.divergence,
        angles: check.value.angles.map((a) => ({ ...a, articleCount: counts.get(a.media) })),
      };
    }
    console.log(`    ✗ médias, essai ${attempt} : ${check.error} (${secs} s)`);
    messages.push(
      { role: 'assistant', content: reply.content || '' },
      { role: 'user', content: `Réponse refusée : ${check.error}. Renvoie uniquement l'objet JSON corrigé.` },
    );
  }
  console.log('    synthèse par média abandonnée pour ce sujet');
  return null;
}

// Médias des articles retenus, du plus au moins représenté.
function mediasOf(articles) {
  const count = new Map();
  for (const a of articles) count.set(a.source, (count.get(a.source) || 0) + 1);
  return [...count].sort((x, y) => y[1] - x[1]).map(([source]) => source);
}

// Un article par média (le plus central), affiché sous « Qui en parle ».
function headlinesOf(articles, max) {
  const bySource = new Map();
  for (const a of articles) if (!bySource.has(a.source)) bySource.set(a.source, a);
  return [...bySource.values()].slice(0, max)
    .map((a) => ({ titre: a.titre, lien: a.lien, source: a.source, date: a.date }));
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
    lines.push(`### ${t.nom}`, '', t.synthese, '');
    if (t.divergence) lines.push(`**Points de divergence :** ${t.divergence}`, '');
    for (const a of t.angles || []) lines.push(`- **${a.media}** (${a.articleCount} articles) : ${a.angle}`);
    if (t.angles && t.angles.length) lines.push('');
    lines.push(`*${t.medias.join(', ')}* · ${t.articleCount} articles · mots-clés : ${t.label}`, '');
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

  const synthesis = buildTopics(data.articles, { maxTopics: MAX_TOPICS, timeZone: TIME_ZONE, withMembers: true });
  console.log(`${synthesis.topics.length} sujets par mots-clés. Modèle : ${MODEL}.`);

  const topics = [];
  const failed = [];
  for (const [i, topic] of synthesis.topics.entries()) {
    console.log(`[${i + 1}/${synthesis.topics.length}] ${topic.label} (${topic.articleCount} articles)`);
    try {
      const s = await summarise(topic, data.articles);
      let byMedia = null;
      try {
        byMedia = await describeMedias(s.synthese, s.articles);
      } catch (e) {
        console.log(`    synthèse par média impossible : ${e.message}`);
      }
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
        // Comment chaque média (au moins 2 articles) traite le sujet, et ce qui
        // les distingue. null si le modèle n'a pas donné de réponse valable.
        divergence: byMedia ? byMedia.divergence : null,
        angles: byMedia ? byMedia.angles : null,
        // Tous les articles retenus, affichés par média sous « Qui en parle ».
        articles: s.articles.map((x) => ({ titre: x.titre, lien: x.lien, source: x.source, date: x.date })),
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

module.exports = {
  main, validate, sentences, buildPrompt, articlesOf, headlinesOf,
  angleMediasOf, buildAnglesPrompt, validateAngles,
};
