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
      // Un lien par média : son article le plus central sur le sujet.
      const byMedia = new Map((t.headlines || []).map((h) => [h.source, h]));
      const outlet = (m) => {
        const h = byMedia.get(m);
        return h
          ? `<li><strong>${escapeHtml(m)}</strong> · <a href="${escapeHtml(safeUrl(h.lien))}" target="_blank" rel="noopener noreferrer">${escapeHtml(h.titre)}</a></li>`
          : `<li><strong>${escapeHtml(m)}</strong></li>`;
      };
      return `
        <article class="topic">
          <header>
            <span class="rank">${i + 1}</span>
            <div class="topic-title">
              <h2>${escapeHtml(t.nom)}</h2>
              <div class="topic-meta">${plural(t.medias.length, 'média')} · ${plural(t.articlesKept || t.articleCount, 'article')}</div>
            </div>
          </header>
          <p class="synthesis">${escapeHtml(t.synthese)}</p>
          <p class="outlets"><strong>Qui en parle :</strong></p>
          <ul class="headlines outlet-links">${t.medias.slice(0, 6).map(outlet).join('')}</ul>
          ${t.medias.length > 6 ? `<details class="more-headlines"><summary>${plural(t.medias.length - 6, 'autre média')}</summary><ul class="headlines outlet-links">${t.medias.slice(6).map(outlet).join('')}</ul></details>` : ''}
        </article>`;
    })
    .join('');
}

document.addEventListener('DOMContentLoaded', () => {
  $('#day').addEventListener('change', (e) => load(e.target.value));
  load();
});
