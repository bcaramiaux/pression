// Synthèse des sujets : regroupe les articles de la période en sujets à partir
// des mots-clés (mots et paires de mots) que plusieurs médias partagent dans
// leurs titres. Aucun service externe : tout est calculé ici.
//
// Principe :
// 1. Chaque titre (et le début de la description) est découpé en termes :
//    mots significatifs et paires de mots consécutifs ("assemblée nationale").
// 2. Un terme est candidat s'il est repris par plusieurs médias différents
//    sans être trop générique (présent dans une trop grande part des articles).
// 3. Les candidats sont classés par nombre de médias puis d'articles. Un terme
//    dont les articles recoupent largement un sujet déjà retenu y est fusionné
//    ("trump" et "donald trump"), sinon il ouvre un nouveau sujet.
// 4. Pour chaque sujet : médias qui en parlent, évolution par jour, mots
//    associés et une sélection de titres (un par média en priorité).

const STOPWORDS = new Set(`
a à au aux avec ce ces cet cette ceci cela ça c d de des du dans donc elle elles en et est été être eu
il ils je j l la le les leur leurs lui m ma mais me même mes moi mon n ne ni nos notre nous on ou où
par pas pour qu que qui quoi s sa sans se ses si son sont sur t ta te tes toi ton tu un une vos votre
vous y avoir ont a ai as avait avaient aura auront fait faire font fut sera seront serait seraient
été étaient était être sont suis sommes êtes peut peuvent pourrait doit doivent faut va vont veut
plus moins très trop peu bien mal aussi encore déjà toujours jamais tout tous toute toutes autre autres
après avant depuis pendant entre contre chez sous vers selon lors dont alors ainsi comme quand comment
pourquoi combien quel quelle quels quelles lequel laquelle celui celle ceux celles ici là leurs
non oui sans plus moins voici voilà fois peut-être pourtant cependant car or puis enfin
un deux trois quatre cinq six sept huit neuf dix cent mille premier première dernier dernière
nouveau nouvelle nouveaux nouvelles grand grande grands grandes petit petite gros
an ans année années jour jours mois semaine semaines heure heures minutes hier aujourd demain soir matin
lundi mardi mercredi jeudi vendredi samedi dimanche
janvier février mars avril mai juin juillet août septembre octobre novembre décembre
direct live vidéo vidéos photo photos images info infos infographie entretien interview podcast
article articles chronique édito éditorial tribune analyse récit portrait reportage enquête
selon face après quoi faut retour fin début suite cas raison raisons question questions
dit dire déclare annonce annoncé affirme estime explique veut pourrait doit fait faits
the of and to in for on is with by at from
mort morts morte mortes décès meurt personne personnes gens homme hommes femme femmes enfant enfants
français française françaises euros euro millions million milliards milliard dollars pourcent
président présidente état crise candidat candidate affaire affaires pays monde ville histoire vie
nombre partie place temps chose choses moment façon manière part côté projet plan mesure mesures
rien coup coups près tête presse pouvoir patron patronne chef chefs reste restent jeune jeunes politique politiques jeu jeux travail problème problèmes sujet sujets point points chiffre chiffres ligne fin type
2024 2025 2026 2027 2028 premiers premières derniers dernières meilleur meilleurs meilleure pire
`.split(/\s+/).filter(Boolean));

// Préfixes élidés : l'Europe → europe, d'Israël → israël, qu'il → il.
const ELISION = /^(?:l|d|j|m|n|s|t|c|qu|jusqu|lorsqu|puisqu)['’]/i;

function fold(word) {
  return word.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Clé de regroupement : sans accents, singulier approximatif.
function keyOf(word) {
  let k = fold(word.toLowerCase());
  if (k.length > 4 && /[sx]$/.test(k) && !/(ss|us|is|as)$/.test(k)) k = k.slice(0, -1);
  return k;
}

// "Marine Le Pen", "Jean-Yves Le Drian", "condamnation de Le Pen" : un "Le"/"La"/"De"
// avec majuscule au milieu d'un titre fait partie d'un nom propre.
const PARTICLE = /([^\s.:!?«"“—–-])\s+(Le|La|De|Du|Des|Di|Da|Van|Von|Ben|El|Al)\s+(?=\p{Lu})/gu;

function tokenize(text) {
  return String(text || '')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(PARTICLE, '$1 $2\u00a0')
    .replace(/[«»"“”()\[\]{}:;,!?.…|/\\+–—•·]/g, ' ')
    .split(/[ \t\n\r]+/)
    .map((w) => w.replace(ELISION, '').replace(/^[-'’]+|[-'’]+$/g, ''))
    .filter(Boolean);
}

function isContentWord(word) {
  const lower = word.toLowerCase();
  if (lower.length < 3 && !/^[A-Z0-9]{2,}$/.test(word)) return false;
  if (/^\d+([.,]\d+)?%?$/.test(lower) && !/^(19|20)\d\d$/.test(lower)) return false;
  return !STOPWORDS.has(lower) && !STOPWORDS.has(fold(lower));
}

// Termes d'un texte : mots significatifs et paires de mots significatifs consécutifs.
function extractTerms(text, surfaces, caps) {
  const words = tokenize(text);
  const terms = new Set();
  let prev = null;
  for (const [pos, w] of words.entries()) {
    if (!isContentWord(w)) {
      prev = null;
      continue;
    }
    const k = keyOf(w);
    terms.add(k);
    noteSurface(surfaces, k, w);
    // Majuscule hors début de titre : probablement un nom propre.
    if (caps && pos > 0) {
      const c = caps.get(k) || { upper: 0, all: 0 };
      c.all++;
      if (/^\p{Lu}/u.test(w)) c.upper++;
      caps.set(k, c);
    }
    if (prev) {
      const bk = `${prev.k} ${k}`;
      terms.add(bk);
      noteSurface(surfaces, bk, `${prev.w} ${w}`);
    }
    prev = { k, w };
  }
  return terms;
}

function noteSurface(surfaces, key, form) {
  let m = surfaces.get(key);
  if (!m) surfaces.set(key, (m = new Map()));
  m.set(form, (m.get(form) || 0) + 1);
}

// Forme d'affichage : la plus fréquente, en privilégiant une majuscule
// (noms propres) quand elle est courante.
function displayOf(surfaces, key) {
  const m = surfaces.get(key);
  if (!m) return key;
  let best = null;
  let bestCount = -1;
  for (const [form, count] of m) {
    if (count > bestCount) [best, bestCount] = [form, count];
  }
  return best.replace(/\u00a0/g, ' ');
}

function dayKey(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(date));
}

// Articles d'un sujet, du plus central au moins central : nombre de mots-clés
// du sujet présents dans le titre (le libellé compte double), puis date.
// `core` : ceux dont le titre contient le libellé ou au moins deux mots-clés
// du sujet ; les autres ont souvent été rattachés par un mot-clé secondaire.
function membersOf(topic, list) {
  const [seed, ...others] = topic.terms;
  const scored = list
    .map((d) => ({
      i: d.i,
      date: new Date(d.a.date).getTime(),
      score: (d.titleTerms.has(seed) ? 2 : 0) + others.filter((x) => d.titleTerms.has(x)).length,
    }))
    .sort((x, y) => y.score - x.score || y.date - x.date);
  return { order: scored.map((x) => x.i), core: scored.filter((x) => x.score >= 2).length };
}

function intersectSize(a, b) {
  let n = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) n++;
  return n;
}

/**
 * @param {Array<{titre, description, lien, source, date}>} articles
 * @param {{maxTopics?: number, timeZone?: string, withMembers?: boolean}} options
 *   withMembers : ajoute à chaque sujet `members`, les index de ses articles,
 *   du plus central (titre qui contient le plus de mots-clés du sujet) au moins
 *   central. Utilisé par scripts/llm-topics.js ; la page Sujets ne s'en sert pas.
 */
function buildTopics(articles, { maxTopics = 30, timeZone = 'Europe/Paris', withMembers = false } = {}) {
  const surfaces = new Map();
  const caps = new Map();
  const docs = articles.map((a, i) => ({
    i,
    a,
    terms: extractTerms(`${a.titre} ${(a.description || '').slice(0, 200)}`, surfaces),
    titleTerms: extractTerms(a.titre, new Map(), caps),
  }));

  const sourceCount = new Set(articles.map((a) => a.source)).size;
  const N = docs.length;

  // Index terme → articles. On ne garde que les termes présents dans un titre
  // pour la sélection des sujets (la description sert aux mots associés).
  const index = new Map();
  for (const d of docs) {
    for (const t of d.titleTerms) {
      let e = index.get(t);
      if (!e) index.set(t, (e = { docs: new Set(), sources: new Set() }));
      e.docs.add(d.i);
      e.sources.add(d.a.source);
    }
  }

  const minSources = Math.min(3, Math.max(2, Math.ceil(sourceCount / 10)));
  const minDocs = Math.max(3, Math.round(N / 2000));
  const maxShare = 0.06;

  const eligible = [];
  for (const [term, e] of index) {
    if (e.sources.size < minSources || e.docs.size < minDocs) continue;
    if (e.docs.size / N > maxShare && N > 200) continue;
    eligible.push({ term, ...e });
  }

  // Un mot surtout employé dans des paires retenues ("Sébastien" dans
  // "Sébastien Lecornu" et "Sébastien Delogu") ne forme pas un sujet à lui seul.
  const inBigrams = new Map();
  for (const c of eligible) {
    if (!c.term.includes(' ')) continue;
    for (const part of c.term.split(' ')) {
      let set = inBigrams.get(part);
      if (!set) inBigrams.set(part, (set = new Set()));
      for (const x of c.docs) set.add(x);
    }
  }

  const candidates = [];
  for (const c of eligible) {
    const isBigram = c.term.includes(' ');
    if (!isBigram) {
      const covered = inBigrams.get(c.term);
      if (covered && intersectSize(covered, c.docs) / c.docs.size >= 0.6) continue;
    }
    // Les noms propres (majuscule en milieu de titre) font de meilleurs sujets
    // que les noms communs ("budget", "guerre").
    const cap = caps.get(isBigram ? c.term.split(' ')[1] : c.term);
    const properNoun = cap && cap.all > 0 && cap.upper / cap.all >= 0.6;
    const weight = (isBigram ? 1.3 : 1) * (properNoun || isBigram ? 1 : 0.7);
    candidates.push({ ...c, specific: properNoun || isBigram, score: c.sources.size * Math.log2(1 + c.docs.size) * weight });
  }
  candidates.sort((x, y) => y.score - x.score);

  const specific = new Set(candidates.filter((c) => c.specific).map((c) => c.term));
  const topics = [];
  for (const c of candidates) {
    let merged = false;
    for (const t of topics) {
      const inter = intersectSize(c.docs, t.docs);
      // Fusion si le terme est surtout employé dans ce sujet.
      if (inter / c.docs.size >= 0.5 || (inter / t.docs.size >= 0.6 && inter / c.docs.size >= 0.3)) {
        t.terms.push(c.term);
        if (inter / c.docs.size >= 0.6) for (const x of c.docs) t.docs.add(x);
        merged = true;
        break;
      }
    }
    if (merged) continue;
    if (topics.length >= maxTopics * 3) continue;
    topics.push({ terms: [c.term], docs: new Set(c.docs) });
  }

  // Deuxième passe : deux sujets qui partagent une bonne part de leurs
  // articles n'en font qu'un ("budget" et "motions de censure").
  for (let i = 0; i < topics.length; i++) {
    for (let j = i + 1; j < topics.length; j++) {
      const a = topics[i];
      const b = topics[j];
      if (intersectSize(a.docs, b.docs) / Math.min(a.docs.size, b.docs.size) >= 0.4) {
        a.terms.push(...b.terms);
        for (const x of b.docs) a.docs.add(x);
        topics.splice(j, 1);
        j = i;
      }
    }
  }

  // Libellé : une paire de mots plutôt qu'un mot seul quand elle couvre une
  // bonne part du sujet ("extrême droite" plutôt que "extrême").
  for (const t of topics) {
    const seed = t.terms[0];
    if (seed.includes(' ')) continue;
    const seedDocs = index.get(seed).docs.size;
    if (specific.has(seed)) {
      const better = t.terms.find((x) => x.includes(' ') && x.split(' ').includes(seed)
        && index.get(x).docs.size >= 0.4 * seedDocs);
      if (better) t.terms = [better, ...t.terms.filter((x) => x !== better)];
      continue;
    }
    // Nom commun : un nom propre ou une paire de mots du sujet décrit mieux.
    const better = t.terms.find((x) => specific.has(x) && index.get(x).docs.size >= 0.4 * seedDocs);
    if (better) t.terms = [better, ...t.terms.filter((x) => x !== better)];
  }

  // Document frequency global (titre + description) pour les mots associés.
  const df = new Map();
  for (const d of docs) for (const t of d.terms) df.set(t, (df.get(t) || 0) + 1);

  const result = topics
    .map((t) => {
      const list = [...t.docs].map((i) => docs[i]);
      const bySource = new Map();
      const byDay = new Map();
      for (const d of list) {
        bySource.set(d.a.source, (bySource.get(d.a.source) || 0) + 1);
        const k = dayKey(d.a.date, timeZone);
        byDay.set(k, (byDay.get(k) || 0) + 1);
      }

      // Mots associés : termes sur-représentés dans le sujet (lift), hors
      // termes du sujet lui-même et de leurs composants.
      const own = new Set(t.terms.flatMap((x) => [x, ...x.split(' ')]));
      const local = new Map();
      for (const d of list) for (const term of d.terms) local.set(term, (local.get(term) || 0) + 1);
      const related = [...local]
        .filter(([term, n]) => n >= Math.max(2, list.length * 0.08) && !own.has(term)
          && !term.split(' ').some((p) => own.has(p)))
        .map(([term, n]) => ({ term, n, lift: (n / list.length) / (df.get(term) / N) }))
        .filter((x) => x.lift > 3)
        .sort((x, y) => y.n * Math.log(y.lift) - x.n * Math.log(x.lift));
      const relatedDisplay = [];
      for (const r of related) {
        if (relatedDisplay.length >= 6) break;
        // Évite "Kiev" + "Kiev Moscou" : on saute un terme déjà couvert.
        if (relatedDisplay.some((x) => x.term.split(' ').includes(r.term) || r.term.split(' ').includes(x.term))) continue;
        relatedDisplay.push(r);
      }

      // Titres : le plus récent de chaque média, médias les plus actifs d'abord.
      const sortedSources = [...bySource].sort((x, y) => y[1] - x[1]);
      const latestBySource = new Map();
      for (const d of list) {
        const cur = latestBySource.get(d.a.source);
        if (!cur || new Date(d.a.date) > new Date(cur.date)) latestBySource.set(d.a.source, d.a);
      }
      const headlines = sortedSources.slice(0, 8).map(([s]) => {
        const a = latestBySource.get(s);
        return { titre: a.titre, lien: a.lien, source: a.source, date: a.date };
      });

      // Un sujet sans aucun mot associé fréquent est un mot générique
      // ("Paris", "reste") plutôt qu'un vrai sujet.
      const ownParts = new Set(t.terms[0].split(' ').concat(t.terms[0]));
      let cohesive = false;
      for (const [term, n] of local) {
        if (ownParts.has(term) || term.split(' ').some((p) => ownParts.has(p))) continue;
        if (n >= list.length * 0.25 && (n / list.length) / (df.get(term) / N) > 3) {
          cohesive = true;
          break;
        }
      }

      const dates = list.map((d) => new Date(d.a.date).getTime());
      const label = displayOf(surfaces, t.terms[0]);
      return {
        label,
        keywords: t.terms.slice(1, 4).map((k) => displayOf(surfaces, k)).filter((k) => k.toLowerCase() !== label.toLowerCase()),
        related: relatedDisplay.map((r) => displayOf(surfaces, r.term)),
        articleCount: list.length,
        sourceCount: bySource.size,
        sources: sortedSources.map(([source, count]) => ({ source, count })),
        days: [...byDay].sort().map(([day, count]) => ({ day, count })),
        firstSeen: new Date(Math.min(...dates)).toISOString(),
        lastSeen: new Date(Math.max(...dates)).toISOString(),
        headlines,
        score: bySource.size * Math.log2(1 + list.length),
        cohesive,
        members: withMembers ? membersOf(t, list) : undefined,
      };
    })
    .filter((t) => t.cohesive)
    .sort((x, y) => y.score - x.score)
    .slice(0, maxTopics);

  // Part des articles couverts par au moins un sujet.
  const covered = new Set();
  for (const t of topics) for (const i of t.docs) covered.add(i);

  return {
    topics: result.map(({ score, cohesive, members, ...t }) => (withMembers ? { ...t, members } : t)),
    articleCount: N,
    sourceCount,
    coveredCount: covered.size,
  };
}

module.exports = { buildTopics, extractTerms, tokenize };
