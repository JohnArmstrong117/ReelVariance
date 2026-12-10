/* Catalog-backed film browser. catalog.js must load before this file. */
(() => {
  const { movies, filterMovies, meta, controversyScore } = window.ReelData;
  const $ = id => document.getElementById(id);
  const LIST_CAP = 150;
  const exampleFilm = id => movies.find(movie => movie.id === id)?.id ?? null;
  let openedComparison = false;
  // star: selected star bin (0-9) in the ratings histogram, followed in Ratings over time; null = all ratings.
  const state = { selected: exampleFilm(1), comparison: [null, null], search: '', genre: 'all', minimum: 1000, sort: 'variance', star: null, overTimeMode: 'share' };
  const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const number = n => n.toLocaleString('en-US');
  const metric = n => n === null ? '—' : n.toFixed(2);
  function announce(message) { $('announcement').textContent = message; }
  // selectable: Explore makes star bars clickable to drive Ratings over time; Compare keeps plain bars.
  function filmHistogram(movie, { selectable = false } = {}) {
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
      const chosen = selectable && state.star === i, dimmed = selectable && state.star !== null && !chosen;
      const role = selectable ? `data-star="${i}" tabindex="0" role="button" aria-pressed="${chosen}" aria-label="${stars} stars · ${number(count)} ratings · ${percentage}; select to follow it in Ratings over time"` : `tabindex="0" role="img" aria-label="${stars} stars · ${number(count)} ratings · ${percentage}"`;
      return `<g class="rating-bar ${chosen ? 'is-selected' : ''}" ${role}><text x="40" y="${y + 4}" text-anchor="end">${stars}</text><rect x="${plotLeft}" y="${y - 6}" width="${barWidth}" height="12" rx="2" fill="${dimmed ? '#c9d3c6' : '#62856a'}"/><rect x="${plotLeft}" y="${y - 9}" width="${Math.max(barWidth, 12)}" height="18" fill="transparent"/><text class="rating-share" x="${x(share) + 14}" y="${y + 4}" aria-hidden="true">${percentage}</text></g>`;
    }).join('');
    return `<div class="histogram film-histogram"><svg viewBox="0 0 380 257" role="group" aria-label="${escape(movie.title)}: distribution of MovieLens ratings; percentage of ratings at each star value"><text x="8" y="15">Stars</text>${ticks}${bars}</svg></div>`;
  }
  // Ratings over time: the film's MovieLens ratings by submission year (movie.timeline).
  // With a star value selected in the histogram, bars show that star's share (or count) of each year's ratings.
  const THIN_YEAR = 20;   // years with fewer ratings than this are faded when showing shares
  const starName = index => `${(index + 1) / 2}-star`;
  // MovieLens only allowed half-star ratings (0.5, 1.5 … 4.5) from this year on. Bins 0, 2, 4, 6, 8 are half stars.
  const isHalfStar = index => index !== null && index % 2 === 0;
  const HALF_STAR_YEAR = Math.min(...movies.flatMap(m => (m.timeline || []).filter(row => row.bins.some((n, i) => i % 2 === 0 && n)).map(row => row.year)), 9999);
  // Share of a film's ratings at one star value, counting only years when that value could be given.
  function overallShare(movie, star) {
    if (!isHalfStar(star)) return movie.count ? movie.bins[star] / movie.count * 100 : 0;
    const rows = (movie.timeline || []).filter(row => row.year >= HALF_STAR_YEAR);
    const total = rows.reduce((sum, row) => sum + row.bins.reduce((a, b) => a + b, 0), 0);
    return total ? rows.reduce((sum, row) => sum + row.bins[star], 0) / total * 100 : 0;
  }
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    const power = 10 ** Math.floor(Math.log10(raw));
    return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * power).find(step => step >= raw);
  }
  function overTimeControls() {
    if (state.star === null) return '<p class="chart-hint">All MovieLens ratings per year. Select a star value on the left to follow it over time.</p>';
    const mode = (value, label) => `<button type="button" data-over-time-mode="${value}" aria-pressed="${state.overTimeMode === value}">${label}</button>`;
    const note = isHalfStar(state.star) ? `<span class="over-time-note">Half-star ratings start in ${HALF_STAR_YEAR}</span>` : '';
    return `<div class="chart-hint over-time-controls" role="group" aria-label="${starName(state.star)} ratings over time display">${mode('share', 'Share of each year')}${mode('count', 'Number of ratings')}<button type="button" data-clear-star>Show all ratings</button>${note}</div>`;
  }
  function overTimePoints(movie, first, last) {
    const byYear = new Map((movie.timeline || []).map(row => [row.year, row.bins]));
    const star = state.star, share = star !== null && state.overTimeMode === 'share';
    return Array.from({ length: last - first + 1 }, (_, i) => {
      const year = first + i, bins = byYear.get(year) || Array(10).fill(0);
      const total = bins.reduce((sum, n) => sum + n, 0);
      const count = star === null ? total : bins[star];
      return { year, total, count, value: share ? (total ? count / total * 100 : 0) : count };
    });
  }
  // Year range and y-axis step for one or more films. Compare passes both films so their charts share axes.
  function overTimeScale(list) {
    const timed = list.filter(movie => movie.timeline?.length);
    if (!timed.length) return null;
    const last = Math.max(...timed.map(m => m.timeline[m.timeline.length - 1].year));
    // Half-star values could not be given before HALF_STAR_YEAR, so those years are left off the chart.
    const first = Math.min(last, Math.max(isHalfStar(state.star) ? HALF_STAR_YEAR : 0, Math.min(...timed.map(m => m.timeline[0].year))));
    const share = state.star !== null && state.overTimeMode === 'share';
    const maxValue = Math.max(...timed.flatMap(movie => [
      ...overTimePoints(movie, first, last).map(p => p.value),
      share ? overallShare(movie, state.star) : 0
    ]));
    const step = share ? niceStep(Math.max(maxValue, 1) / 4) : Math.max(1, niceStep(maxValue / 4));
    return { first, last, step };
  }
  function filmRatingsOverTime(movie, scale = overTimeScale([movie])) {
    if (!movie.timeline?.length || !scale) return '<p class="hint">No dated ratings are available for this film.</p>';
    const { first, last, step } = scale;
    const star = state.star;
    const share = star !== null && state.overTimeMode === 'share';
    const points = overTimePoints(movie, first, last);
    const overall = share ? overallShare(movie, star) : null;
    const left = 47, bottom = 232, plotHeight = 208, plotWidth = 280, top = step * 4;
    const y = value => bottom - Math.min(value, top) / top * plotHeight;
    const label = value => share ? `${Number.isInteger(value) ? value : value.toFixed(1)}%` : number(value);
    const ticks = [0, 1, 2, 3, 4].map(i => `<line x1="${left}" x2="${left + plotWidth}" y1="${y(i * step)}" y2="${y(i * step)}" stroke="#e0e7db" stroke-dasharray="3 4"/><text x="${left - 7}" y="${y(i * step) + 4}" text-anchor="end">${label(i * step)}</text>`).join('');
    const slot = plotWidth / points.length, width = Math.min(slot * 0.72, 26);
    const labelEvery = Math.max(1, Math.ceil((points.length - 1) / 5));
    const bars = points.map((p, index) => {
      const x = left + (index + 0.5) * slot;
      const yearLabel = index % labelEvery === 0 ? `<text x="${x}" y="249" text-anchor="middle">${p.year}</text>` : '';
      if (!p.value) return yearLabel;
      const thin = share && p.total < THIN_YEAR;
      const title = star === null
        ? `${p.year} · ${number(p.total)} ${p.total === 1 ? 'rating' : 'ratings'}`
        : `${p.year} · ${number(p.count)} ${starName(star)} of ${number(p.total)} ratings (${(p.count / p.total * 100).toFixed(1)}%)${thin ? ' · few ratings that year' : ''}`;
      return `<rect x="${x - width / 2}" y="${y(p.value)}" width="${width}" height="${bottom - y(p.value)}" rx="2" fill="#c89518" ${thin ? 'fill-opacity=".35"' : ''} tabindex="0" role="img" aria-label="${escape(movie.title)}, ${title}"><title>${title}</title></rect>${yearLabel}`;
    }).join('');
    // Dashed line across the plot, labelled by a key above it so the text never sits on the bars.
    const referenceName = isHalfStar(star) ? `Since ${HALF_STAR_YEAR}` : 'All years';
    const reference = overall === null ? '' : `<line x1="${left}" x2="${left + plotWidth}" y1="${y(overall)}" y2="${y(overall)}" stroke="#203a32" stroke-width="1.5" stroke-dasharray="5 4"/>`
      + `<line x1="${left + plotWidth - 118}" x2="${left + plotWidth - 100}" y1="11" y2="11" stroke="#203a32" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${left + plotWidth}" y="15" text-anchor="end" class="over-time-reference">${referenceName} ${overall.toFixed(1)}%</text>`;
    const axisTitle = star === null ? 'Ratings per year' : share ? `${starName(star)} share of each year` : `${starName(star)} ratings per year`;
    return `<div class="histogram"><svg viewBox="0 0 380 257" role="group" aria-label="${escape(movie.title)}: ${axisTitle}, by MovieLens rating submission year"><text x="8" y="15">${axisTitle}</text>${ticks}${bars}${reference}</svg></div>`;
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
    return `<p class="eyebrow">EXPLORE A FILM</p><div class="poster-frame">${posterImage(movie, 'movie-poster', `${movie.title} theatrical poster`)}<span>${movie.poster ? 'POSTER · TMDB' : 'NO POSTER'}</span></div><h2>${escape(movie.title)}</h2><div class="metadata">${year} &nbsp;·&nbsp; ${movie.genres.map(escape).join(' / ') || 'No genre listed'}</div><div class="metric-grid"><div><span>Controversy Score</span><strong>${metric(controversyScore(movie.variance))}<small> score</small></strong></div><div><span>Average rating</span><strong>${metric(movie.mean)}<small> / 5</small></strong></div><div><span>Rating count</span><strong>${number(movie.count)}</strong></div></div><p class="sample">${number(movie.count)} MovieLens ratings · 0.5–5 star scale</p><div class="film-charts"><div><p class="hist-title">HOW THE AUDIENCE RATED</p><p class="chart-hint">Select a star value to see how it changed over the years.</p>${filmHistogram(movie, { selectable: true })}</div><div><p class="hist-title">RATINGS OVER TIME</p>${overTimeControls()}${filmRatingsOverTime(movie)}</div>${filmScoreComparison(movie)}</div><button class="secondary compare-toggle" data-id="${movie.id}" aria-pressed="${checked}">${checked ? '✓ Added to comparison — remove' : '+ Add to comparison'}</button>`;
  }
  function bindComparisonButtons(container) {
    container.querySelectorAll('.compare-toggle').forEach(button => button.addEventListener('click', () => toggleComparison(Number(button.dataset.id))));
  }
  function renderDetail() {
    const movie = movies.find(m => m.id === state.selected);
    $('detail').hidden = !movie;
    $('film-empty').hidden = Boolean(movie);
    if (movie) { $('detail').innerHTML = moviePanel(movie); bindComparisonButtons($('detail')); bindStarSelection($('detail')); }
  }
  function bindStarSelection(container) {
    const pick = star => {
      state.star = state.star === star ? null : star;
      renderDetail(); renderComparison();
      container.querySelector(`.rating-bar[data-star="${star}"]`)?.focus({ preventScroll: true });
      announce(state.star === null ? 'Showing all ratings over time.' : `Showing ${starName(star)} ratings over time.`);
    };
    container.querySelectorAll('.rating-bar[data-star]').forEach(bar => {
      bar.addEventListener('click', () => pick(Number(bar.dataset.star)));
      bar.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(Number(bar.dataset.star)); }
      });
    });
    container.querySelectorAll('[data-over-time-mode]').forEach(button => button.addEventListener('click', () => {
      state.overTimeMode = button.dataset.overTimeMode;
      renderDetail(); renderComparison();
      container.querySelector(`[data-over-time-mode="${state.overTimeMode}"]`)?.focus({ preventScroll: true });
    }));
    container.querySelectorAll('[data-clear-star]').forEach(button => button.addEventListener('click', () => { state.star = null; renderDetail(); renderComparison(); announce('Showing all ratings over time.'); }));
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
  // scale: shared years and y-axis for both films' Ratings over time charts.
  function comparisonCard(movie, index, scale) {
    if (!movie) return `<article class="compare-card compare-placeholder"><span class="comparison-letter">FILM ${index ? 'B' : 'A'}</span><h3>Choose a film above</h3></article>`;
    return `<article class="compare-card"><div class="compare-film-header">${posterImage(movie, 'compare-poster', `${movie.title} theatrical poster`)}<div><p class="eyebrow">FILM ${index ? 'B' : 'A'}</p><h3>${escape(movie.title)}</h3><p class="metadata">${movie.year || '—'} · ${movie.genres.map(escape).join(' / ') || 'No genre listed'}</p><button class="text-button compare-remove" data-slot="${index}" aria-label="Remove ${escape(movie.title)} from comparison">Remove film</button></div></div><div class="compare-metrics"><div><span>Controversy Score</span><strong>${metric(controversyScore(movie.variance))}<small> score</small></strong></div><div><span>Average rating</span><strong>${metric(movie.mean)}<small> / 5</small></strong></div><div><span>Rating count</span><strong>${number(movie.count)}</strong></div></div><p class="hist-title">HOW THE AUDIENCE RATED</p><p class="chart-hint">Select a star value to follow it in both films.</p>${filmHistogram(movie, { selectable: true })}<p class="hist-title">RATINGS OVER TIME</p>${overTimeControls()}${filmRatingsOverTime(movie, scale)}</article>`;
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
    const scale = overTimeScale(selection);
    $('comparison').innerHTML = slots.map((movie, index) => comparisonCard(movie, index, scale)).join('');
    bindStarSelection($('comparison'));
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
  $('reset').addEventListener('click', () => { Object.assign(state, { search: '', genre: 'all', minimum: 1000, sort: 'variance', star: null }); ['search', 'genre', 'minimum', 'sort'].forEach(key => $(key).value = state[key]); renderExplore(); announce('Filters reset. Comparison selection retained.'); });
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
  document.querySelectorAll('#overview-view > .language-filters, #language-view > .language-filters, #controversy-view > .language-filters, #sentiment-view > .language-filters').forEach(panel => {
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
