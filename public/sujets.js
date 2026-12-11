const {
  getRange, describeRange, coverageWarning, renderErrors, escapeHtml, safeUrl, dateFormatter, dateTimeFormatter,
} = window.Pression;

const $ = (sel) => document.querySelector(sel);
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const nf = new Intl.NumberFormat('fr-FR');

let requestId = 0;

async function fetchTopics() {
  const id = ++requestId;
  const range = getRange();
  const params = new URLSearchParams({
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    tz: timeZone,
  });

  $('#status').textContent = `Analyse des sujets ${describeRange(range)}…`;
  $('#topics').innerHTML = '<p class="loading">Regroupement des titres par sujet…</p>';

  try {
    const response = await fetch(`/.netlify/functions/get-topics?${params}`);
    const data = await response.json();
    if (id !== requestId) return; // une requête plus récente a été lancée
    if (!response.ok) throw new Error(data.details || data.error || `Erreur HTTP : ${response.status}`);

    renderStatus(data, range);
    renderErrors(data.errors || []);
    renderTopics(data, range);
  } catch (error) {
    if (id !== requestId) return;
    console.error('Erreur :', error);
    $('#status').textContent = '';
    $('#topics').innerHTML = `<p class="error">Erreur : ${escapeHtml(error.message)}</p>`;
  }
}

function plural(n, word) {
  return `${nf.format(n)} ${word}${n > 1 ? 's' : ''}`;
}

function renderStatus(data, range) {
  const parts = [`${plural(data.articleCount, 'article')} de ${plural(data.sourceCount, 'média')} ${describeRange(range)}`];
  if (data.total > data.analysed) parts.push(`(les ${nf.format(data.analysed)} plus récents sur ${nf.format(data.total)} analysés)`);
  if (data.scrapedAt) parts.push(`· mis à jour à ${dateTimeFormatter.format(new Date(data.scrapedAt))}`);
  $('#status').innerHTML = escapeHtml(parts.join(' ')) + coverageWarning(data, range);
}

// Jours de la période, dans le fuseau du navigateur (même découpage que l'API).
function daysOf(range) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const days = [];
  const d = new Date(range.from);
  d.setHours(12, 0, 0, 0);
  while (d <= range.to) {
    days.push(fmt.format(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}

function sparkline(topic, allDays) {
  if (allDays.length < 2) return '';
  const counts = new Map(topic.days.map((x) => [x.day, x.count]));
  const values = allDays.map((day) => counts.get(day) || 0);
  const max = Math.max(...values, 1);
  const w = 160;
  const h = 32;
  const gap = allDays.length > 40 ? 0 : 1;
  const bw = w / values.length;
  const bars = values
    .map((v, i) => {
      const bh = v ? Math.max(2, (v / max) * h) : 0;
      const label = `${shortDate.format(new Date(`${allDays[i]}T12:00`))} : ${plural(v, 'article')}`;
      return `<rect x="${(i * bw).toFixed(2)}" y="${(h - bh).toFixed(2)}" width="${Math.max(bw - gap, 0.5).toFixed(2)}" height="${bh.toFixed(2)}"><title>${escapeHtml(label)}</title></rect>`;
    })
    .join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Articles par jour">${bars}</svg>`;
}

function renderTopics(data, range) {
  const box = $('#topics');
  if (!data.topics || data.topics.length === 0) {
    box.innerHTML = data.articleCount
      ? '<p>Aucun sujet n\'est repris par plusieurs médias sur cette période.</p>'
      : '<p>Aucun article trouvé pour cette période.</p>';
    return;
  }

  const allDays = daysOf(range);
  const totalSources = data.sourceCount || 1;

  box.innerHTML = data.topics
    .map((t, i) => {
      const tags = [...new Set([...t.keywords, ...t.related])]
        .filter((k) => k.toLowerCase() !== t.label.toLowerCase())
        .slice(0, 6);
      const share = Math.round((t.sourceCount / totalSources) * 100);
      const outlets = t.sources
        .map((s) => `${escapeHtml(s.source)}${s.count > 1 ? ` <span class="count">${s.count}</span>` : ''}`)
        .join(', ');
      const headline = (h) => `
        <li>
          <a href="${escapeHtml(safeUrl(h.lien))}" target="_blank" rel="noopener noreferrer">${escapeHtml(h.titre)}</a>
          <small class="source">${escapeHtml(h.source)} · ${dateTimeFormatter.format(new Date(h.date))}</small>
        </li>`;
      const first = t.headlines.slice(0, 3).map(headline).join('');
      const rest = t.headlines.slice(3);
      const period = t.firstSeen && t.lastSeen
        ? (dateFormatter.format(new Date(t.firstSeen)) === dateFormatter.format(new Date(t.lastSeen))
          ? `le ${shortDate.format(new Date(t.firstSeen))}`
          : `du ${shortDate.format(new Date(t.firstSeen))} au ${shortDate.format(new Date(t.lastSeen))}`)
        : '';

      return `
        <article class="topic">
          <header>
            <span class="rank">${i + 1}</span>
            <div class="topic-title">
              <h2>${escapeHtml(t.label)}</h2>
              <div class="topic-meta">${plural(t.sourceCount, 'média')} · ${plural(t.articleCount, 'article')} · ${period}</div>
            </div>
            ${sparkline(t, allDays)}
          </header>
          <div class="coverage" title="${share} % des médias de la période en parlent">
            <span style="width:${share}%"></span>
          </div>
          ${tags.length ? `<ul class="tags">${tags.map((k) => `<li>${escapeHtml(k)}</li>`).join('')}</ul>` : ''}
          <ul class="headlines">${first}</ul>
          ${rest.length ? `<details class="more-headlines"><summary>${plural(rest.length, 'autre titre')}</summary><ul class="headlines">${rest.map(headline).join('')}</ul></details>` : ''}
          <p class="outlets"><strong>Qui en parle :</strong> ${outlets}</p>
          <a class="see-all" href="index.html?q=${encodeURIComponent(t.label)}">Voir les articles sur « ${escapeHtml(t.label)} » →</a>
        </article>`;
    })
    .join('');
}

document.addEventListener('DOMContentLoaded', () => {
  window.Pression.init(fetchTopics);
  fetchTopics();
});
