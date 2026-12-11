const PAGE_SIZE = 100;

const {
  getRange, describeRange, coverageWarning, renderErrors, escapeHtml, safeUrl, dateTimeFormatter,
} = window.Pression;

// ?q=... (lien depuis la page Sujets) pré-remplit la recherche.
const initialQuery = new URLSearchParams(location.search).get('q') || '';

const state = {
  source: '',
  search: initialQuery,
  articles: [],
  shown: PAGE_SIZE,
  sourcesLoaded: false,
};

const $ = (sel) => document.querySelector(sel);

function fillSources(sources) {
  if (state.sourcesLoaded || !Array.isArray(sources)) return;
  const select = $('#source-filter');
  const groups = {};
  sources.forEach(({ source, categorie }) => {
    const key = categorie || 'Autres';
    (groups[key] = groups[key] || []).push(source);
  });
  Object.entries(groups).forEach(([categorie, names]) => {
    const og = document.createElement('optgroup');
    og.label = categorie;
    names.sort((a, b) => a.localeCompare(b, 'fr')).forEach((name) => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      og.appendChild(opt);
    });
    select.appendChild(og);
  });
  state.sourcesLoaded = true;
}

let requestId = 0;

async function fetchMedias() {
  const id = ++requestId;
  const range = getRange();
  const params = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString() });
  if (state.source) params.set('sources', state.source);

  $('#status').textContent = `Chargement des articles ${describeRange(range)}…`;
  $('#medias-list').innerHTML = '';
  $('#more').hidden = true;

  try {
    const response = await fetch(`/.netlify/functions/get-rss?${params}`);
    const data = await response.json();
    if (id !== requestId) return; // une requête plus récente a été lancée
    if (!response.ok) throw new Error(data.details || data.error || `Erreur HTTP : ${response.status}`);

    fillSources(data.sources);
    state.articles = data.articles || [];
    state.shown = PAGE_SIZE;
    renderStatus(data, range);
    renderErrors(data.errors || []);
    render();
  } catch (error) {
    if (id !== requestId) return;
    console.error('Erreur :', error);
    $('#status').textContent = '';
    $('#medias-list').innerHTML = `<p class="error">Erreur : ${escapeHtml(error.message)}</p>`;
  }
}

function renderStatus(data, range) {
  const parts = [`${data.total} article${data.total > 1 ? 's' : ''} ${describeRange(range)}`];
  if (data.total > state.articles.length) parts.push(`(${state.articles.length} plus récents affichés)`);
  if (data.scrapedAt) parts.push(`· mis à jour à ${dateTimeFormatter.format(new Date(data.scrapedAt))}`);
  let html = escapeHtml(parts.join(' '));

  html += coverageWarning(data, range);
  $('#status').innerHTML = html;
}

// Recherche insensible à la casse et aux accents.
function fold(str) {
  return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function render() {
  const q = fold(state.search.trim());
  const filtered = q
    ? state.articles.filter((a) => fold(`${a.titre} ${a.description}`).includes(q))
    : state.articles;

  const list = $('#medias-list');
  if (filtered.length === 0) {
    list.innerHTML = '<p>Aucun article trouvé pour cette période.</p>';
    $('#more').hidden = true;
    return;
  }

  list.innerHTML = filtered
    .slice(0, state.shown)
    .map((media) => `
      <div class="media">
        <h3><a href="${escapeHtml(safeUrl(media.lien))}" target="_blank" rel="noopener noreferrer">${escapeHtml(media.titre)}</a></h3>
        ${media.description ? `<p>${escapeHtml(media.description)}</p>` : ''}
        <small class="source">${escapeHtml(media.source)} · ${dateTimeFormatter.format(new Date(media.date))}</small>
      </div>`)
    .join('');
  $('#more').hidden = filtered.length <= state.shown;
}

function init() {
  window.Pression.init(fetchMedias);
  $('#search').value = state.search;

  $('#source-filter').addEventListener('change', (e) => {
    state.source = e.target.value;
    fetchMedias();
  });

  $('#search').addEventListener('input', (e) => {
    state.search = e.target.value;
    state.shown = PAGE_SIZE;
    render();
  });

  $('#more').addEventListener('click', () => {
    state.shown += PAGE_SIZE;
    render();
  });

  fetchMedias();
}

document.addEventListener('DOMContentLoaded', init);
