const { escapeHtml, safeUrl, dateFormatter, dateTimeFormatter } = window.Pression;

const $ = (sel) => document.querySelector(sel);
const nf = new Intl.NumberFormat('fr-FR');

function plural(n, word) {
  return `${nf.format(n)} ${word}${n > 1 ? 's' : ''}`;
}

let requestId = 0;

async function load(day) {
  const id = ++requestId;
  $('#topics').innerHTML = '<p class="loading">Chargement des résumés…</p>';
  try {
    const qs = day ? `?day=${encodeURIComponent(day)}` : '';
    const response = await fetch(`/.netlify/functions/get-llm-topics${qs}`);
    const data = await response.json();
    if (id !== requestId) return;
    if (!response.ok) throw new Error(data.details || data.error || `Erreur HTTP : ${response.status}`);
    renderDays(data.days, data.summary && data.summary.day);
    render(data.summary);
  } catch (error) {
    if (id !== requestId) return;
    console.error('Erreur :', error);
    $('#status').textContent = '';
    $('#topics').innerHTML = `<p class="error">Erreur : ${escapeHtml(error.message)}</p>`;
  }
}

function renderDays(days, current) {
  const select = $('#day');
  select.innerHTML = (days || [])
    .map((d) => `<option value="${escapeHtml(d)}"${d === current ? ' selected' : ''}>${escapeHtml(dateFormatter.format(new Date(`${d}T12:00`)))}</option>`)
    .join('');
  select.disabled = !days || days.length < 2;
}

function render(summary) {
  const box = $('#topics');
  if (!summary || !summary.topics || !summary.topics.length) {
    $('#status').textContent = '';
    box.innerHTML = '<p>Aucun résumé pour l\'instant. Ils sont écrits une fois par jour, le matin.</p>';
    return;
  }
  $('#status').textContent = `${plural(summary.topics.length, 'sujet')} tirés de ${plural(summary.articleCount, 'article')} `
    + `de ${plural(summary.sourceCount, 'média')} · écrit le ${dateTimeFormatter.format(new Date(summary.generatedAt))}`;

  box.innerHTML = summary.topics
    .map((t, i) => {
      // Articles retenus, regroupés par média (ordre alphabétique). Les
      // résumés plus anciens n'ont qu'un titre par média (`headlines`).
      const list = t.articles || t.headlines || [];
      const byMedia = new Map();
      for (const x of list) {
        if (!byMedia.has(x.source)) byMedia.set(x.source, []);
        byMedia.get(x.source).push(x);
      }
      const medias = [...new Set([...t.medias, ...byMedia.keys()])].sort((x, y) => x.localeCompare(y, 'fr'));
      const link = (x) => `<li><a href="${escapeHtml(safeUrl(x.lien))}" target="_blank" rel="noopener noreferrer">${escapeHtml(x.titre)}</a></li>`;
      const outlet = (m) => {
        const items = byMedia.get(m) || [];
        return `<li><strong>${escapeHtml(m)}</strong>${items.length ? `<ul class="media-articles">${items.map(link).join('')}</ul>` : ''}</li>`;
      };
      const count = `${plural(medias.length, 'média')} · ${plural(list.length, 'article')}`;
      return `
        <article class="topic">
          <header>
            <span class="rank">${i + 1}</span>
            <div class="topic-title">
              <h2>${escapeHtml(t.nom)}</h2>
              <div class="topic-meta">${count}</div>
            </div>
          </header>
          <p class="synthesis">${escapeHtml(t.synthese)}</p>
          <details class="outlets-toggle">
            <summary><strong>Qui en parle</strong> · ${count}</summary>
            <ul class="outlet-links">${medias.map(outlet).join('')}</ul>
          </details>
        </article>`;
    })
    .join('');
}

document.addEventListener('DOMContentLoaded', () => {
  $('#day').addEventListener('change', (e) => load(e.target.value));
  load();
});
