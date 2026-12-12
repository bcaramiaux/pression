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
      const headline = (h) => `
        <li>
          <a href="${escapeHtml(safeUrl(h.lien))}" target="_blank" rel="noopener noreferrer">${escapeHtml(h.titre)}</a>
          <small class="source">${escapeHtml(h.source)} · ${dateTimeFormatter.format(new Date(h.date))}</small>
        </li>`;
      const headlines = t.headlines || [];
      return `
        <article class="topic">
          <header>
            <span class="rank">${i + 1}</span>
            <div class="topic-title">
              <h2>${escapeHtml(t.nom)}</h2>
              <div class="topic-meta">${plural(t.sourceCount, 'média')} · ${plural(t.articleCount, 'article')}</div>
            </div>
          </header>
          <p class="synthesis">${escapeHtml(t.synthese)}</p>
          <p class="outlets"><strong>Qui en parle :</strong> ${t.medias.map(escapeHtml).join(', ')}</p>
          ${headlines.length ? `<details class="more-headlines"><summary>${plural(headlines.length, 'titre source')}</summary><ul class="headlines">${headlines.map(headline).join('')}</ul></details>` : ''}
          <a class="see-all" href="index.html?q=${encodeURIComponent(t.label)}">Voir les articles sur « ${escapeHtml(t.label)} » →</a>
        </article>`;
    })
    .join('');
}

document.addEventListener('DOMContentLoaded', () => {
  $('#day').addEventListener('change', (e) => load(e.target.value));
  load();
});
