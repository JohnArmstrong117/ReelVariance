/* Catalog-backed film browser. catalog.js must load before this file. */
(() => {
  const { movies, filterMovies, meta, controversyScore } = window.ReelData;
  const $ = id => document.getElementById(id);
  const LIST_CAP = 150;
  const exampleFilm = id => movies.find(movie => movie.id === id)?.id ?? null;
  let openedComparison = false;
  const state = { selected: exampleFilm(1), comparison: [null, null], search: '', genre: 'all', minimum: 1000, sort: 'variance' };
  const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const number = n => n.toLocaleString('en-US');
  const metric = n => n === null ? '—' : n.toFixed(2);
  function announce(message) { $('announcement').textContent = message; }
  function filmHistogram(movie) {
    const plotLeft = 47;
    const plotBottom = 232;
    const x = percent => plotLeft + percent * 2.8;
    const ticks = [0, 25, 50, 75, 100].map(percent => `<line x1="${x(percent)}" x2="${x(percent)}" y1="24" y2="${plotBottom}" stroke="#e0e7db" stroke-dasharray="3 4"/><text x="${x(percent)}" y="249" text-anchor="middle">${percent}%</text>`).join('');
    const bars = movie.bins.map((count, i) => {
      const stars = (i + 1) / 2;
      const y = 221 - i * 21;
      const share = movie.count ? count / movie.count * 100 : 0;
      const percentage = share.toFixed(1) + '%';
      const barWidth = x(share) - plotLeft;
      return `<g class="rating-bar" tabindex="0" role="img" aria-label="${stars} stars · ${number(count)} ratings · ${percentage}"><text x="40" y="${y + 4}" text-anchor="end">${stars}</text><rect x="${plotLeft}" y="${y - 6}" width="${barWidth}" height="12" rx="2" fill="#62856a"/><rect x="${plotLeft}" y="${y - 9}" width="${Math.max(barWidth, 12)}" height="18" fill="transparent"/><text class="rating-share" x="${x(share) + 14}" y="${y + 4}" aria-hidden="true">${percentage}</text></g>`;
    }).join('');
    return `<div class="histogram film-histogram"><svg viewBox="0 0 380 257" role="group" aria-label="${escape(movie.title)}: distribution of MovieLens ratings; percentage of ratings at each star value"><text x="8" y="15">Stars</text>${ticks}${bars}</svg></div>`;
  }
  function filmReviewsOverTime(movie) {
    const years = movie.sentiment?.years;
    if (!years?.length) return '<p class="hint">No dated IMDb reviews are available for this film.</p>';
    const counts = new Map(years.map(([year, count]) => [year, count]));
    const first = Math.min(...counts.keys()), last = Math.max(...counts.keys());
    const step = Math.max(1, Math.ceil(Math.max(...counts.values()) / 4));
    const left = 47, bottom = 232, plotHeight = 208;
    const slot = 280 / (last - first + 1);
    const width = Math.min(slot * 0.72, 26);
    const labelEvery = Math.max(1, Math.ceil((last - first) / 5));
    const ticks = [0, 1, 2, 3, 4].map(i => {
      const y = bottom - i * plotHeight / 4;
      return `<line x1="${left}" x2="${left + 280}" y1="${y}" y2="${y}" stroke="#e0e7db" stroke-dasharray="3 4"/><text x="${left - 7}" y="${y + 4}" text-anchor="end">${number(i * step)}</text>`;
    }).join('');
    const bars = Array.from({ length: last - first + 1 }, (_, index) => {
      const year = first + index, count = counts.get(year) || 0;
      const x = left + (index + 0.5) * slot, height = count * plotHeight / (4 * step);
      const label = index % labelEvery === 0 ? `<text x="${x}" y="249" text-anchor="middle">${year}</text>` : '';
      const title = `${year} · ${number(count)} IMDb ${count === 1 ? 'review' : 'reviews'}`;
      const bar = count ? `<rect x="${x - width / 2}" y="${bottom - height}" width="${width}" height="${height}" rx="2" fill="#c89518" tabindex="0" role="img" aria-label="${title}"><title>${title}</title></rect>` : '';
      return bar + label;
    }).join('');
    return `<div class="histogram"><svg viewBox="0 0 380 257" role="group" aria-label="${escape(movie.title)}: Scored IMDb review counts by submission year"><text x="8" y="15">Scored IMDb reviews</text>${ticks}${bars}</svg></div>`;
  }
  function scoreDistribution({ heading, genre, score, scores, min, max, binWidth }) {
    const title = `<p class="hist-title">${heading.toUpperCase()} ACROSS ${escape(genre.toUpperCase())} FILMS</p>`;
    if (!Number.isFinite(score)) return title + `<p class="hint">No ${heading.toLowerCase()} is available for this film.</p>`;
    const bins = Array.from({ length: Math.round((max - min) / binWidth) }, () => 0);
    scores.forEach(value => {
      const index = Math.min(bins.length - 1, Math.floor((value - min) / binWidth));
      bins[index]++;
    });
    const left = 10, bottom = 134, height = 108, plotWidth = 86;
    const x = value => left + (value - min) / (max - min) * plotWidth;
    const barWidth = plotWidth / bins.length;
    const countStep = Math.max(1, Math.ceil(Math.max(...bins) / 3));
    const ticks = [0, 1, 2, 3].map(i => {
      const y = bottom - i * height / 3;
      return `<line x1="${left}%" x2="${left + plotWidth}%" y1="${y}" y2="${y}" stroke="#e0e7db"/><text x="${left - 1}%" y="${y + 4}" text-anchor="end">${number(i * countStep)}</text>`;
    }).join('');
    const bars = bins.map((count, index) => {
      const start = min + index * binWidth;
      const barHeight = count / (3 * countStep) * height;
      return `<rect x="${x(start)}%" y="${bottom - barHeight}" width="${barWidth * 0.95}%" height="${barHeight}" fill="#62856a"><title>${Number(start.toFixed(2))} to ${Number((start + binWidth).toFixed(2))}: ${number(count)} films</title></rect>`;
    }).join('');
    const labels = Array.from({ length: 5 }, (_, i) => {
      const value = min + i * (max - min) / 4;
      return `<text x="${x(value)}%" y="150" text-anchor="middle">${Number(value.toFixed(2))}</text>`;
    }).join('');
    const lower = scores.filter(value => value < score).length;
    const share = (lower / scores.length * 100).toFixed(1);
    const marker = x(score);
    return `${title}<p class="hint"><strong>Selected film · ${metric(score)}</strong> · ${share}% of ${number(scores.length)} comparable films scored lower.</p><div class="histogram"><svg width="100%" height="175" role="img" aria-label="${heading} distribution for ${escape(genre)} films. Selected score: ${metric(score)}."><text x="${left}%" y="15">Films</text>${ticks}${bars}<line x1="${marker}%" x2="${marker}%" y1="21" y2="${bottom}" stroke="#9b482a" stroke-width="2"/><circle cx="${marker}%" cy="21" r="4" fill="#9b482a"/>${labels}<text x="53%" y="169" text-anchor="middle">${heading}</text></svg></div>`;
  }

  function filmScoreComparison(movie) {
    const [genre] = movie.genres;
    if (!genre) return "";
    const peers = movies.filter(candidate => candidate.genres.includes(genre));
    const controversy = peers.map(candidate => controversyScore(candidate.variance)).filter(Number.isFinite);
    const min = controversy.length ? Math.floor(Math.min(...controversy)) : 0;
    const max = Math.max(min + 1, Math.ceil(Math.max(...controversy)));
    const chart = scoreDistribution({ heading: "Controversy Score", genre, score: controversyScore(movie.variance), scores: controversy, min, max, binWidth: 0.5 });
    return `<div class="film-score-comparison">${chart}</div>`;
  }

  function posterImage(movie, className, alt) {
    if (movie.poster) return `<img class="${className}" src="${escape(movie.poster)}" alt="${escape(alt)}" loading="lazy">`;
    return `<span class="${className} poster-missing" aria-hidden="true"></span>`;
  }
  function moviePanel(movie) {
    const checked = state.comparison.includes(movie.id);
    const year = movie.year == null ? 'Year unknown' : movie.year;
    return `<p class="eyebrow">EXPLORE A FILM</p><div class="poster-frame">${posterImage(movie, 'movie-poster', `${movie.title} theatrical poster`)}<span>${movie.poster ? 'POSTER · TMDB' : 'NO POSTER'}</span></div><h2>${escape(movie.title)}</h2><div class="metadata">${year} &nbsp;·&nbsp; ${movie.genres.map(escape).join(' / ') || 'No genre listed'}</div><div class="metric-grid"><div><span>Controversy Score</span><strong>${metric(controversyScore(movie.variance))}<small> score</small></strong></div><div><span>Average rating</span><strong>${metric(movie.mean)}<small> / 5</small></strong></div><div><span>Rating count</span><strong>${number(movie.count)}</strong></div></div><p class="sample">${number(movie.count)} MovieLens ratings · 0.5–5 star scale</p><div class="film-charts"><div><p class="hist-title">HOW THE AUDIENCE RATED</p>${filmHistogram(movie)}</div><div><p class="hist-title">IMDb REVIEWS OVER TIME</p>${filmReviewsOverTime(movie)}</div>${filmScoreComparison(movie)}</div><button class="secondary compare-toggle" data-id="${movie.id}" aria-pressed="${checked}">${checked ? '✓ Added to comparison — remove' : '+ Add to comparison'}</button>`;
  }
  function bindComparisonButtons(container) {
    container.querySelectorAll('.compare-toggle').forEach(button => button.addEventListener('click', () => toggleComparison(Number(button.dataset.id))));
  }
  function renderDetail() {
    const movie = movies.find(m => m.id === state.selected);
    $('detail').hidden = !movie;
    $('film-empty').hidden = Boolean(movie);
    if (movie) { $('detail').innerHTML = moviePanel(movie); bindComparisonButtons($('detail')); }
  }
  function selectMovie(id) {
    state.selected = id;
    renderExplore();
    announce(`Selected ${movies.find(m => m.id === id).title}. Rating details updated.`);
    // Preserve keyboard position after updating the selected row.
    $('film-list').querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true });
    if (window.innerWidth <= 700) $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // Lets other tabs open a film here. Explore filters are cleared so the film is always listed.
  function openFilm(id) {
    const movie = movies.find(m => m.id === id);
    if (!movie) return;
    Object.assign(state, { search: '', genre: 'all', minimum: 1000, selected: id });
    ['search', 'genre', 'minimum'].forEach(key => $(key).value = state[key]);
    showView('explore');
    renderExplore();
    $('film-list').scrollTop = 0;
    window.scrollTo({ top: 0 });
    $('film-list').querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true });
    announce(`Opened ${movie.title} in Explore a film.`);
  }
  window.ReelApp = { openFilm };
  function renderExplore() {
    const items = filterMovies(movies, state);
    if (!items.some(m => m.id === state.selected)) state.selected = items[0]?.id ?? null;
    const visible = items.slice(0, LIST_CAP);
    if (state.selected !== null && !visible.some(movie => movie.id === state.selected)) {
      visible.pop();
      visible.unshift(items.find(movie => movie.id === state.selected));
    }
    $('result-count').textContent = items.length > visible.length ? `Showing ${visible.length} of ${items.length} films` : `${items.length} of ${movies.length} films`;
    $('minimum-value').value = number(state.minimum);
    $('film-list').innerHTML = visible.length ? visible.map(m => `<div class="film-row ${m.id === state.selected ? 'selected' : ''}">${posterImage(m, 'swatch poster-thumb', '')}<button class="film-select" data-id="${m.id}" aria-pressed="${m.id === state.selected}"><strong>${escape(m.title)}</strong><small>${m.year || '—'} · ${escape(m.genres[0] || 'Unlisted')} · ${number(m.count)} ratings</small></button><div class="film-stat">${metric(controversyScore(m.variance))}<small>CONTROVERSY SCORE</small></div></div>`).join('') : '<div class="empty">No films match your lens. Try another title, lower the minimum ratings, or use Reset.</div>';
    $('film-list').querySelectorAll('.film-select').forEach(button => button.addEventListener('click', () => selectMovie(Number(button.dataset.id))));
    renderDetail();
  }
  function comparisonCard(movie, index) {
    if (!movie) return `<article class="compare-card compare-placeholder"><span class="comparison-letter">FILM ${index ? 'B' : 'A'}</span><h3>Choose a film above</h3></article>`;
    return `<article class="compare-card"><div class="compare-film-header">${posterImage(movie, 'compare-poster', `${movie.title} theatrical poster`)}<div><p class="eyebrow">FILM ${index ? 'B' : 'A'}</p><h3>${escape(movie.title)}</h3><p class="metadata">${movie.year || '—'} · ${movie.genres.map(escape).join(' / ') || 'No genre listed'}</p><button class="text-button compare-remove" data-slot="${index}" aria-label="Remove ${escape(movie.title)} from comparison">Remove film</button></div></div><div class="compare-metrics"><div><span>Controversy Score</span><strong>${metric(controversyScore(movie.variance))}<small> score</small></strong></div><div><span>Average rating</span><strong>${metric(movie.mean)}<small> / 5</small></strong></div><div><span>Rating count</span><strong>${number(movie.count)}</strong></div></div><p class="hist-title">HOW THE AUDIENCE RATED</p>${filmHistogram(movie)}</article>`;
  }
  const comparisonPickers = ['compare-left', 'compare-right'];
  function renderComparisonPicker(id, index) {
    const year = $(id + '-year').value;
    const genre = $(id + '-genre').value;
    const search = $(id + '-search').value.trim().toLowerCase();
    const current = state.comparison[index];
    const other = state.comparison[1 - index];
    const matches = movies.filter(movie => movie.id !== other
      && (!year || movie.year === Number(year))
      && (genre === 'all' || movie.genres.includes(genre))
      && movie.title.toLowerCase().includes(search))
      .sort((a, b) => a.title.localeCompare(b.title) || a.id - b.id);
    const selectedOutsideFilters = current !== null && !matches.some(movie => movie.id === current)
      ? movies.find(movie => movie.id === current)
      : null;
    let shown = matches.slice(0, LIST_CAP);
    if (current != null && !selectedOutsideFilters && !shown.some(movie => movie.id === current)) {
      const chosen = matches.find(movie => movie.id === current);
      if (chosen) shown = [chosen, ...shown];
    }
    const option = movie => `<option value="${movie.id}">${escape(movie.title)} (${movie.year || '—'})</option>`;
    $(id).innerHTML = '<option value="">Choose a film…</option>'
      + (selectedOutsideFilters ? option(selectedOutsideFilters) : '')
      + shown.map(option).join('');
    $(id).value = current ?? '';
    const status = $(id + '-status');
    if (!matches.length) {
      status.hidden = false;
      status.textContent = 'No matching films.';
    } else if (matches.length > LIST_CAP) {
      status.hidden = false;
      status.textContent = `Showing ${Math.min(shown.length, LIST_CAP)} of ${matches.length}. Search to narrow.`;
    } else status.hidden = true;
  }
  function renderComparison() {
    const slots = state.comparison.map(id => movies.find(m => m.id === id));
    const selection = slots.filter(Boolean);
    $('compare-count').textContent = selection.length;
    $('show-comparison').disabled = selection.length !== 2;
    $('clear-comparison').hidden = !selection.length;
    $('tray-selection').textContent = selection.length ? selection.map(m => m.title).join('  +  ') + (selection.length === 1 ? ' — choose one more film' : '') : 'Select two films to look beyond their scores.';
    comparisonPickers.forEach(renderComparisonPicker);
    $('comparison').innerHTML = slots.map(comparisonCard).join('');
    $('comparison').querySelectorAll('.compare-remove').forEach(button => button.addEventListener('click', () => {
      state.comparison[Number(button.dataset.slot)] = null;
      renderDetail(); renderComparison();
      $(Number(button.dataset.slot) ? 'compare-right' : 'compare-left').focus();
      announce('Film removed. Choose a replacement above.');
    }));
  }
  function toggleComparison(id) {
    if (state.comparison.includes(id)) { state.comparison = state.comparison.map(value => value === id ? null : value); announce('Film removed from comparison.'); }
    else if (state.comparison.every(Boolean)) { announce('Two films are already selected. Remove one or clear your selection to choose another.'); return; }
    else { state.comparison[state.comparison.indexOf(null)] = id; announce(`${movies.find(m => m.id === id).title} added. ${state.comparison.filter(Boolean).length} of 2 selected.`); }
    renderDetail(); renderComparison();
  }
  function showView(view) {
    const isLanding = view === 'about';
    $('landing-welcome').setAttribute('aria-hidden', String(!isLanding));
    $('interactive-heading').setAttribute('aria-hidden', String(isLanding));
    $('landing-intro').hidden = !isLanding;
    document.body.classList.toggle('overview-active', view === 'overview');
    document.body.classList.toggle('film-active', view === 'explore');
    document.body.classList.toggle('compare-active', view === 'compare');
    document.body.classList.toggle('language-active', view === 'language');
    document.body.classList.toggle('controversy-active', view === 'controversy');
    document.body.classList.toggle('sentiment-active', view === 'sentiment');
    ['overview', 'explore', 'compare', 'language', 'controversy', 'sentiment', 'about'].forEach(name => { $(`${name}-view`).hidden = name !== view; });
    document.querySelector('.compare-tray').hidden = view !== 'explore';
    document.querySelectorAll('[data-view]').forEach(button => { button.classList.toggle('active', button.dataset.view === view); button.setAttribute('aria-pressed', String(button.dataset.view === view)); });
    if (view === 'overview') dismissStartHere();
    if (view === 'compare') {
      if (!openedComparison && state.comparison.every(id => id === null)) {
        state.comparison = [exampleFilm(1), exampleFilm(2)];
        renderDetail();
      }
      openedComparison = true;
      renderComparison();
    }
  }
  const genres = [...new Set(movies.flatMap(movie => movie.genres))].sort();
  genres.forEach(genre => $('genre').add(new Option(genre, genre)));
  const years = [...new Set(movies.map(movie => movie.year).filter(year => year != null))].sort((a, b) => b - a);
  comparisonPickers.forEach((id, index) => {
    years.forEach(year => $(id + '-year').add(new Option(year, year)));
    genres.forEach(genre => $(id + '-genre').add(new Option(genre, genre)));
    $(id + '-year').addEventListener('change', () => renderComparisonPicker(id, index));
    $(id + '-genre').addEventListener('change', () => renderComparisonPicker(id, index));
    $(id + '-search').addEventListener('input', () => renderComparisonPicker(id, index));
  });
  ['search', 'genre', 'minimum', 'sort'].forEach(key => $(key).addEventListener(key === 'search' || key === 'minimum' ? 'input' : 'change', e => { state[key] = key === 'minimum' ? Number(e.target.value) : e.target.value; renderExplore(); announce(`${filterMovies(movies, state).length} films match your filters.`); }));
  $('reset').addEventListener('click', () => { Object.assign(state, { search: '', genre: 'all', minimum: 1000, sort: 'variance' }); ['search', 'genre', 'minimum', 'sort'].forEach(key => $(key).value = state[key]); renderExplore(); announce('Filters reset. Comparison selection retained.'); });
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
  $('show-comparison').addEventListener('click', () => { showView('compare'); document.querySelector('[data-view="compare"]').focus(); });
  comparisonPickers.forEach((id, index) => $(id).addEventListener('change', event => {
    state.comparison[index] = event.target.value ? Number(event.target.value) : null;
    renderDetail(); renderComparison();
    announce('Comparison updated.');
  }));
  $('back-explore').addEventListener('click', () => showView('explore'));
  $('clear-comparison').addEventListener('click', () => { state.comparison = [null, null]; renderDetail(); renderComparison(); announce('Comparison cleared.'); });
  function renderSourceNotes() {
    const movieCount = Number(meta.movieCount || movies.length).toLocaleString('en-US');
    const minimum = Number(meta.ratingCountMin || 1000).toLocaleString('en-US');
    const yearsCovered = meta.ratingYearMin && meta.ratingYearMax ? `${meta.ratingYearMin}–${meta.ratingYearMax}` : 'the MovieLens window';
    const finance = Number(meta.financeMovies || 0).toLocaleString('en-US');
    const imdbMovies = Number(meta.imdbMoviesLinked || 0).toLocaleString('en-US');
    const imdbReviews = Number(meta.imdbReviewsUsed || 0).toLocaleString('en-US');
    const banner = $('data-banner-text');
    if (banner) banner.textContent = `MovieLens ml-32m, ${yearsCovered}. ${movieCount} films with at least ${minimum} ratings. IMDb review words for ${imdbMovies} of those films (${imdbReviews} reviews, 0.5–5 star scale). TMDB budget and revenue for ${finance} films, only when both are known.`;
    const coverage = $('about-coverage');
    if (coverage) coverage.textContent = `${movieCount} films with at least ${minimum} MovieLens ratings. Rating submissions in this catalog run from ${meta.ratingYearMin} through ${meta.ratingYearMax}. ${finance} films have both a TMDB budget and revenue. Review words cover ${imdbReviews} IMDb reviews across ${imdbMovies} linked films.`;
  }
  function renderLandingCharts() {
    const controversy = Array.from({ length: 7 }, (_, index) => {
      const low = 1 + index / 2;
      const high = low + 0.5;
      const label = `${low.toFixed(1)}–<${high.toFixed(1)}`;
      const scores = movies.filter(movie => movie.mean >= low && movie.mean < high && movie.variance !== null)
        .map(movie => movie.variance).sort((a, b) => a - b);
      const mid = Math.floor(scores.length / 2);
      const value = scores.length ? (scores[mid] + scores[Math.floor((scores.length - 1) / 2)]) / 2 : null;
      return { label, value: controversyScore(value), count: scores.length };
    });
    function chart(target, rows, { max, ticks, title, countLabel, bars }) {
      const element = $(target);
      let renderedWidth = 0;
      let renderedHeight = 0;
      const render = () => {
        const width = Math.max(420, Math.round(element.clientWidth));
        const height = Math.max(164, Math.round(element.clientHeight));
        if (width === renderedWidth && height === renderedHeight) return;
        renderedWidth = width;
        renderedHeight = height;
        const left = 37;
        const right = width - 24;
        const top = 28;
        const bottom = height - 29;
        const step = (right - left) / rows.length;
        const y = value => bottom - value / max * (bottom - top);
        const x = i => left + step * (i + 0.5);
        const barWidth = Math.min(42, step * .55);
        const grid = ticks.map(tick =>
          `<line x1="${left}" x2="${right}" y1="${y(tick)}" y2="${y(tick)}"/><text x="${left - 9}" y="${y(tick) + 4}" text-anchor="end">${tick}</text>`).join('');
        const line = bars ? '' : `<polyline class="landing-chart-line" points="${rows.map((row, i) => `${x(i)},${y(row.value)}`).join(' ')}"/>`;
        const marks = rows.map(({ label, value, count }, i) => {
          const cx = x(i);
          const plotted = value === null ? '' : bars
            ? `<rect class="landing-chart-mark" x="${cx - barWidth / 2}" y="${y(value)}" width="${barWidth}" height="${bottom - y(value)}" rx="3"/>`
            : `<circle class="landing-chart-mark" cx="${cx}" cy="${y(value)}" r="5"/>`;
          const entryType = countLabel.endsWith('s') ? countLabel.slice(0, -1) : countLabel;
          const entryCount = `${number(count)} ${entryType} ${count === 1 ? 'entry' : 'entries'}`;
          const description = `${label}: ${value === null ? 'no data' : value.toFixed(2)}; ${entryCount}`;
          return `<g class="landing-chart-entry" tabindex="0" role="img" aria-label="${escape(description)}">
            <title>${escape(label)}: ${entryCount}</title>${plotted}
            <text class="landing-chart-value" x="${cx}" y="${value === null ? bottom - 9 : y(value) - 10}">${value === null ? 'No data' : value.toFixed(2)}</text>
            <text x="${cx}" y="${height - 9}">${escape(label)}</text></g>`;
        }).join('');
        const description = rows.map(({ label, value, count }) =>
          `${label}, ${value === null ? 'no data' : value.toFixed(2)} (${number(count)} ${countLabel})`).join('; ');
        element.innerHTML = `<svg class="landing-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(title)}">
          <desc>${escape(description)}</desc>
          <g class="landing-chart-grid">${grid}</g>${line}<g text-anchor="middle">${marks}</g>
        </svg>`;
      };
      render();
      window.addEventListener('resize', render);
    }
    chart('landing-controversy', controversy, {
      max: 5, ticks: [0, 1, 2, 3, 4, 5], title: 'Median Controversy Score by average film rating',
      countLabel: 'films', bars: true
    });
  }
  const START_KEY = 'reel-variance-started';
  const overviewTab = document.querySelector('[data-view="overview"]');
  function seenStart() {
    try { return localStorage.getItem(START_KEY) === '1'; }
    catch (e) { return false; }
  }
  function dismissStartHere() {
    overviewTab.classList.remove('is-first-visit');
    try { localStorage.setItem(START_KEY, '1'); } catch (e) {}
  }
  if (!seenStart()) overviewTab.classList.add('is-first-visit');
  document.querySelectorAll('#overview-view > .language-filters, #language-view > .language-filters, #controversy-view > .language-filters').forEach(panel => {
    const toggle = panel.querySelector('.filter-toggle');
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      toggle.setAttribute('aria-label', open ? 'Show filters' : 'Hide filters');
      panel.classList.toggle('is-collapsed', open);
    });
  });
  renderLandingCharts();
  renderSourceNotes();
  renderExplore(); renderComparison(); showView('about');
})();
