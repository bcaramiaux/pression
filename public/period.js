// Sélecteur de période partagé par les pages "Titres" et "Sujets".
// La période choisie est mémorisée (localStorage) et passe d'une page à l'autre.
(function () {
  const STORAGE = 'pression.period';
  const STORAGE_FROM = 'pression.customFrom';
  const STORAGE_TO = 'pression.customTo';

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

  function fromInputValue(v) {
    return v ? new Date(`${v}T00:00`) : null;
  }

  const state = {
    period: localStorage.getItem(STORAGE) || 'today',
    customFrom: fromInputValue(localStorage.getItem(STORAGE_FROM)),
    customTo: fromInputValue(localStorage.getItem(STORAGE_TO)),
  };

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

  function updateButtons() {
    document.querySelectorAll('.period button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.period === state.period);
      btn.setAttribute('aria-pressed', btn.dataset.period === state.period);
    });
    $('.custom-range').hidden = state.period !== 'custom';
  }

  // Branche les boutons de période ; onChange est appelé à chaque nouvelle période.
  function init(onChange) {
    const today = new Date();
    $('#date-from').value = toInputValue(state.customFrom || addDays(today, -6));
    $('#date-to').value = toInputValue(state.customTo || today);
    $('#date-from').max = $('#date-to').max = toInputValue(today);

    document.querySelectorAll('.period button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.period = btn.dataset.period;
        localStorage.setItem(STORAGE, state.period);
        updateButtons();
        if (state.period !== 'custom') onChange();
      });
    });

    $('#apply-custom').addEventListener('click', () => {
      state.customFrom = fromInputValue($('#date-from').value);
      state.customTo = fromInputValue($('#date-to').value);
      localStorage.setItem(STORAGE_FROM, $('#date-from').value);
      localStorage.setItem(STORAGE_TO, $('#date-to').value);
      onChange();
    });

    updateButtons();
  }

  // Message d'avertissement quand l'archive ne couvre pas toute la période.
  function coverageWarning(data, range) {
    if (!data.archiveStart || new Date(data.archiveStart) <= range.from) return '';
    const since = dateFormatter.format(new Date(data.archiveStart));
    return `<br><span class="warning">${
      data.mode === 'live'
        ? `Sans base de données, seuls les derniers articles des flux RSS sont disponibles (depuis le ${since}).`
        : `L'archive ne remonte qu'au ${since} : la période choisie n'est que partiellement couverte.`
    }</span>`;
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

  window.Pression = {
    state,
    init,
    getRange,
    describeRange,
    coverageWarning,
    renderErrors,
    escapeHtml,
    safeUrl,
    dateFormatter,
    dateTimeFormatter,
  };
})();
