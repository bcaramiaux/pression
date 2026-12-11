const PAGE_SIZE = 100;

const state = {
  period: localStorage.getItem('pression.period') || 'today',
  customFrom: null,
  customTo: null,
  source: '',
  search: '',
  articles: [],
  shown: PAGE_SIZE,
  sourcesLoaded: false,
};

const $ = (sel) => document.querySelector(sel);

const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function safeUrl(url) {
  return /^https?:\/\//i.test(url || '') ? url : '#';
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function toInputValue(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Calcule la période dans le fuseau horaire du navigateur.
// "7 derniers jours" = aujourd'hui + les 6 jours précédents, comme Google Analytics.
function getRange() {
  const now = new Date();
  const today = startOfDay(now);
  switch (state.period) {
    case 'yesterday':
      return { from: addDays(today, -1), to: new Date(today.getTime() - 1) };
    case '7d':
      return { from: addDays(today, -6), to: now };
    case '30d':
      return { from: addDays(today, -29), to: now };
    case '90d':
      return { from: addDays(today, -89), to: now };
    case 'custom': {
      const from = state.customFrom ? startOfDay(state.customFrom) : addDays(today, -6);
      const toDay = state.customTo ? startOfDay(state.customTo) : today;
      return { from, to: new Date(addDays(toDay, 1).getTime() - 1) };
    }
    case 'today':
    default:
      return { from: today, to: now };
  }
}

function describeRange({ from, to }) {
  const a = dateFormatter.format(from);
  const b = dateFormatter.format(to);
  return a === b ? `le ${a}` : `du ${a} au ${b}`;
}

function updatePeriodButtons() {
  document.querySelectorAll('.period button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.period === state.period);
    btn.setAttribute('aria-pressed', btn.dataset.period === state.period);
  });
  $('.custom-range').hidden = state.period !== 'custom';
}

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

  if (data.archiveStart && new Date(data.archiveStart) > range.from) {
    const since = dateFormatter.format(new Date(data.archiveStart));
    html += `<br><span class="warning">${
      data.mode === 'live'
        ? `Sans base de données, seuls les derniers articles des flux RSS sont disponibles (depuis le ${since}).`
        : `L'archive ne remonte qu'au ${since} : la période choisie n'est que partiellement couverte.`
    }</span>`;
  }
  $('#status').innerHTML = html;
}

function renderErrors(errors) {
  const box = $('#errors');
  box.hidden = errors.length === 0;
  box.querySelector('summary').textContent =
    `${errors.length} flux indisponible${errors.length > 1 ? 's' : ''} lors du dernier scraping`;
  box.querySelector('ul').innerHTML = errors
    .map((e) => `<li><strong>${escapeHtml(e.source)}</strong> : ${escapeHtml(e.error)}</li>`)
    .join('');
}

function render() {
  const q = state.search.trim().toLowerCase();
  const filtered = q
    ? state.articles.filter((a) => `${a.titre} ${a.description}`.toLowerCase().includes(q))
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
  const today = new Date();
  $('#date-from').value = toInputValue(addDays(today, -6));
  $('#date-to').value = toInputValue(today);
  $('#date-from').max = $('#date-to').max = toInputValue(today);

  document.querySelectorAll('.period button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.period = btn.dataset.period;
      localStorage.setItem('pression.period', state.period);
      updatePeriodButtons();
      if (state.period !== 'custom') fetchMedias();
    });
  });

  $('#apply-custom').addEventListener('click', () => {
    state.customFrom = $('#date-from').value ? new Date(`${$('#date-from').value}T00:00`) : null;
    state.customTo = $('#date-to').value ? new Date(`${$('#date-to').value}T00:00`) : null;
    fetchMedias();
  });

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

  updatePeriodButtons();
  fetchMedias();
}

document.addEventListener('DOMContentLoaded', init);
