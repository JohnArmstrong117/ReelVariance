/* Review sentiment tab: two coordinated genre charts built from per-film IMDb review sentiment.
   State is local to this tab, so its filters never change the other pages. */
(() => {
  const { movies, genreColor, genreSentimentGap, genreSentimentTimeline } = window.ReelData;
  const $ = id => document.getElementById(id);
  if (!$('sentiment-view')) return;
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const signed = (n, digits = 2) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`;
  const MIN_REVIEWS = 20;          // films need this many scored IMDb reviews
  const MIN_POINT_REVIEWS = 300;   // a time point needs this many reviews in its period
  const CHART_ROOTS = ['sentiment-gap-chart', 'sentiment-trend-chart'];

  // Same default genres as the Overview: the 10 with the most films.
  function topGenres(items, count = 10) {
    const counts = new Map();
    items.forEach(movie => movie.genres.forEach(genre => counts.set(genre, (counts.get(genre) || 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, count).map(([genre]) => genre);
  }
  // Only genres with enough IMDb reviews to score get a chip (this leaves out Documentary).
  const genres = [...new Set(movies.filter(m => m.sentiment && m.sentiment.reviews >= MIN_REVIEWS).flatMap(movie => movie.genres))].sort();
  const defaultGenres = topGenres(movies);
  let selectedGenres = new Set(defaultGenres);
  let selectedGenre = null;
  let drillGenre = null;          // genre shown in chart 03; follows the highlight when one is set
  const muted = genre => selectedGenre && selectedGenre !== genre;

  // Gap axis is symmetric and fixed from every genre, so bars do not rescale when filters change.
  const allGaps = genreSentimentGap(movies, { minReviews: MIN_REVIEWS }).map(row => Math.abs(row.gap));
  const GAP_MAX = Math.max(.05, Math.ceil(Math.max(0, ...allGaps) * 20) / 20);
  const GAP_STEP = GAP_MAX > .2 ? .1 : .05;
  const GAP_TICKS = [];
  for (let n = -GAP_MAX; n <= GAP_MAX + 1e-9; n += GAP_STEP) GAP_TICKS.push(Number(n.toFixed(2)));

  function gapBars(rows) {
    const position = n => `--p:${(n + GAP_MAX) / (2 * GAP_MAX) * 100}`;
    const guides = `<div class="bar-guides" aria-hidden="true">${GAP_TICKS.map(n => `<i class="${n === 0 ? 'zero' : ''}" style="${position(n)}"></i>`).join('')}</div>`;
    const axis = `<div class="bar-axis has-ticks" aria-hidden="true">${GAP_TICKS.map(n => `<span style="${position(n)}">${n === 0 ? '0' : signed(n)}</span>`).join('')}</div>`;
    const buttons = rows.map(row => {
      const value = Math.max(-GAP_MAX, Math.min(GAP_MAX, row.gap));
      const width = Math.abs(value) / (2 * GAP_MAX) * 100;
      const left = value >= 0 ? 50 : 50 - width;
      const direction = row.gap >= 0 ? 'kinder' : 'harsher';
      return `<button class="genre-bar ${selectedGenre === row.genre ? 'chosen' : ''} ${muted(row.genre) ? 'is-muted' : ''}" data-genre="${esc(row.genre)}" aria-pressed="${selectedGenre === row.genre}" title="${esc(row.genre)} · ${row.films} films · reviews read ${Math.abs(row.gap).toFixed(3)} ${direction} than their scores predict" style="--genre-color:${genreColor(row.genre)}"><span>${esc(row.genre)}<small>${row.films} films</small></span><span class="bar-track diverging-track"><i style="left:${left}%;width:${width}%"></i></span><strong>${signed(row.gap)}</strong></button>`;
    }).join('');
    const ends = `<div class="diverging-ends" aria-hidden="true"><span class="tone-harsher">← Harsher than the stars</span><span class="tone-kinder">Kinder than the stars →</span></div>`;
    return `<div class="genre-bars">${ends}<div class="bar-rows">${guides}${buttons}</div>${axis}</div>`;
  }

  // Chart 03 shares one symmetric axis for every film, fixed from the whole catalog.
  const filmGaps = movies.filter(m => m.sentiment && m.sentiment.reviews >= MIN_REVIEWS && Number.isFinite(m.sentiment.gap)).map(m => Math.abs(m.sentiment.gap));
  const FILM_GAP_MAX = Math.max(.1, Math.ceil(Math.max(0, ...filmGaps) * 10) / 10);
  const DRILL_LIMIT = 8;

  // Drill-down controls. They only change chart 03.
  const DRILL_DEFAULTS = { metric: 'gap', decade: 'all', minReviews: MIN_REVIEWS, limit: 8, search: '' };
  const drillState = { ...DRILL_DEFAULTS };
  const DRILL_METRICS = {
    gap: { value: m => m.sentiment.gap, max: FILM_GAP_MAX, top: '<span class="tone-kinder">Kindest</span> reviews compared with the stars', bottom: '<span class="tone-harsher">Harshest</span> reviews compared with the stars' },
    sentiment: { value: m => m.sentiment.mean, max: 1, top: '<span class="tone-kinder">Most positive</span> reviews', bottom: '<span class="tone-harsher">Least positive</span> reviews' }
  };
  const decadeOf = movie => Number.isFinite(movie.year) ? Math.floor(movie.year / 10) * 10 : null;

  function drillList(title, films, colorOf, metric) {
    if (!films.length) return `<div class="drill-list"><h4>${title}</h4><p class="empty">No films.</p></div>`;
    const { value: valueOf, max } = DRILL_METRICS[metric];
    const query = drillState.search.trim().toLowerCase();
    const rows = films.map(m => {
      const raw = valueOf(m);
      const value = Math.max(-max, Math.min(max, raw));
      const width = Math.abs(value) / (2 * max) * 100;
      const left = value >= 0 ? 50 : 50 - width;
      const details = [m.year, `${m.sentiment.reviews.toLocaleString('en-US')} reviews`,
        metric === 'gap' ? `sentiment ${signed(m.sentiment.mean)}` : Number.isFinite(m.sentiment.gap) ? `gap ${signed(m.sentiment.gap)}` : null,
        `${m.mean.toFixed(2)} stars`].filter(Boolean).join(' · ');
      const tip = metric === 'gap'
        ? `${m.title} · reviews read ${Math.abs(raw).toFixed(2)} ${raw >= 0 ? 'kinder' : 'harsher'} than their scores predict`
        : `${m.title} · average review sentiment ${signed(raw)}`;
      const thumb = m.poster ? `<img class="drill-thumb" src="${esc(m.poster)}" alt="" loading="lazy">` : '<span class="drill-thumb" aria-hidden="true"></span>';
      // Ranked by review sentiment, bars are green (positive) or orange (negative); ranked by gap, they keep the genre colour.
      const tone = metric === 'sentiment' ? (raw >= 0 ? 'is-kinder' : 'is-harsher') : '';
      return `<div class="drill-row ${tone} ${query && m.title.toLowerCase().includes(query) ? 'is-match' : ''}" style="--genre-color:${colorOf(m)}" title="${esc(tip)}">${thumb}<button type="button" class="drill-title" data-film="${m.id}" aria-label="${esc(m.title)}: open in Explore a film"><span class="drill-name">${esc(m.title)}</span><small>${details}</small></button><span class="bar-track diverging-track"><i style="left:${left}%;width:${width}%"></i></span><strong>${signed(raw)}</strong></div>`;
    }).join('');
    return `<div class="drill-list"><h4>${title}</h4>${rows}</div>`;
  }

  function drill(eligible, gapRows) {
    const available = gapRows.map(row => row.genre).sort();
    if (selectedGenre) drillGenre = selectedGenre;
    // "All" pools the films of every selected genre; a film in several of them is listed once.
    const all = drillGenre === 'all';
    if (!all && !available.includes(drillGenre)) drillGenre = gapRows[0].genre;   // most "kind" genre by default
    const inSelection = m => all ? m.genres.some(genre => available.includes(genre)) : m.genres.includes(drillGenre);
    const colorOf = m => genreColor(all ? m.genres.find(genre => available.includes(genre)) : drillGenre);
    $('sentiment-drill-genre').innerHTML = `<option value="all" ${all ? 'selected' : ''}>All</option>` + available.map(genre => `<option value="${esc(genre)}" ${genre === drillGenre ? 'selected' : ''}>${esc(genre)}</option>`).join('');
    const { metric } = drillState;
    const valueOf = DRILL_METRICS[metric].value;
    const inGenre = eligible.filter(m => inSelection(m) && m.sentiment && m.sentiment.reviews >= MIN_REVIEWS && Number.isFinite(valueOf(m)));
    // Decade choices come from the genre's films, so empty decades never appear.
    const decades = [...new Set(inGenre.map(decadeOf).filter(d => d !== null))].sort((a, b) => a - b);
    if (drillState.decade !== 'all' && !decades.includes(Number(drillState.decade))) drillState.decade = 'all';
    $('sentiment-drill-decade').innerHTML = `<option value="all">All decades</option>${decades.map(d => `<option value="${d}" ${String(d) === String(drillState.decade) ? 'selected' : ''}>${d}s</option>`).join('')}`;
    const query = drillState.search.trim().toLowerCase();
    const films = inGenre
      .filter(m => m.sentiment.reviews >= drillState.minReviews)
      .filter(m => drillState.decade === 'all' || decadeOf(m) === Number(drillState.decade))
      .filter(m => !query || m.title.toLowerCase().includes(query))
      .sort((a, b) => valueOf(b) - valueOf(a) || a.title.localeCompare(b.title));
    // Small selections split their films between the two lists instead of repeating them.
    const topCount = Math.min(drillState.limit, Math.ceil(films.length / 2));
    const bottomCount = Math.min(drillState.limit, films.length - topCount);
    // For "All", the gap is the average over the pooled films, each counted once.
    const gapFilms = inGenre.filter(m => Number.isFinite(m.sentiment.gap));
    const genreGap = all ? (gapFilms.length ? gapFilms.reduce((sum, m) => sum + m.sentiment.gap, 0) / gapFilms.length : null) : gapRows.find(r => r.genre === drillGenre).gap;
    const narrowed = drillState.decade !== 'all' || query || drillState.minReviews > MIN_REVIEWS;
    $('sentiment-drill-summary').textContent = `${films.length.toLocaleString('en-US')} ${narrowed ? `of ${inGenre.length.toLocaleString('en-US')} ` : ''}films${genreGap === null ? '' : ` · ${all ? 'overall' : 'genre'} gap ${signed(genreGap)}`}`;
    $('sentiment-drill').innerHTML = films.length
      ? drillList(DRILL_METRICS[metric].top, films.slice(0, topCount), colorOf, metric) +
        drillList(DRILL_METRICS[metric].bottom, films.slice(films.length - bottomCount).reverse(), colorOf, metric)
      : `<p class="empty">No ${all ? '' : esc(drillGenre) + ' '}films match these filters.</p>`;
  }

  // Chart 02 plots either raw review sentiment or the sentiment gap, by review year.
  const TREND_METRICS = {
    sentiment: { key: 'sentiment', unit: .1, digits: 1, name: 'sentiment', title: 'Review sentiment over time', chartUnit: 'SENTIMENT · −1 TO +1',
      caption: 'Each line follows one genre’s average review sentiment by the year the reviews were written. Higher means more positive writing. Points with fewer than 300 reviews are hidden.' },
    gap: { key: 'gap', unit: .05, digits: 2, name: 'gap', title: 'Sentiment Gap over time', chartUnit: 'SENTIMENT GAP',
      caption: 'Are reviews getting kinder or harsher than their scores, year by year? The 0 line is writing that sounds exactly as positive as its score predicts. A genre above the line reads <span class="tone-kinder">kinder than the stars</span> that year, and a genre below it reads <span class="tone-harsher">harsher</span>. Points with fewer than 300 reviews are hidden.' }
  };
  let trendMetric = 'sentiment';

  function trendLines(series) {
    const w = 600, h = 250, left = 44, right = 16, top = 12, bottom = 30;
    const { key, unit, digits, name } = TREND_METRICS[trendMetric];
    const points = series.flatMap(s => s.rows.filter(r => r[key] !== null));
    if (!points.length) return '<p class="empty">Not enough reviews in the selected genres to draw a trend.</p>';
    const years = points.map(p => p.year);
    const start = Math.min(...years), end = Math.max(...years);
    const values = points.map(p => p[key]);
    // The gap sits on both sides of 0, so its axis always shows some room below; raw sentiment starts at 0.
    const yMin = Math.min(trendMetric === 'gap' ? -unit : 0, Math.floor(Math.min(...values) / unit + 1e-9) * unit), yMax = Math.max(unit, Math.ceil(Math.max(...values) / unit - 1e-9) * unit);
    const step = yMax - yMin > unit * 6 ? unit * 2 : unit;
    // Ticks sit on round multiples of the step, so 0 is always labelled when in range.
    const ticks = [];
    for (let n = Math.ceil(yMin / step - 1e-9) * step; n <= yMax + 1e-9; n += step) ticks.push(Number(n.toFixed(2)));
    const x = year => start === end ? (left + w - right) / 2 : left + (year - start) / (end - start) * (w - left - right);
    // Gap mode keeps a clear band above and below the lines for the "Kinder" and "Harsher" labels.
    const band = trendMetric === 'gap' ? 22 : 0;
    const y = n => top + band + (yMax - n) / (yMax - yMin) * (h - top - bottom - 2 * band);
    // In gap mode the plot is tinted and labelled on each side of 0, so the direction is readable without the caption.
    const zones = trendMetric === 'gap'
      ? `<rect x="${left}" y="${top}" width="${w - left - right}" height="${y(0) - top}" class="zone-kinder"/><rect x="${left}" y="${y(0)}" width="${w - left - right}" height="${h - bottom - y(0)}" class="zone-harsher"/>` +
        `<text x="${left + 7}" y="${top + 15}" class="tone-kinder">↑ Kinder than the stars</text><text x="${left + 7}" y="${h - bottom - 7}" class="tone-harsher">↓ Harsher than the stars</text>`
      : '';
    const grid = zones + ticks.map(n => `<line x1="${left}" x2="${w - right}" y1="${y(n)}" y2="${y(n)}" class="${n === 0 ? (trendMetric === 'gap' ? 'zero-line gap-zero' : 'zero-line') : 'grid-line'}"/><text x="${left - 8}" y="${y(n) + 4}" text-anchor="end">${n === 0 ? '0' : signed(n, digits)}</text>`).join('');
    const allYears = [...new Set(years)].sort((a, b) => a - b);
    const every = Math.max(1, Math.ceil(allYears.length / 6));
    const xTicks = allYears.filter((year, i) => i % every === 0 || i === allYears.length - 1)
      .map(year => `<text x="${x(year)}" y="${h - 8}" text-anchor="middle">${year}</text>`).join('');
    // The highlighted genre is drawn last so it sits on top.
    const ordered = [...series].sort((a, b) => Number(a.genre === selectedGenre) - Number(b.genre === selectedGenre));
    const lines = ordered.map(s => {
      let path = '', connected = false;
      const marks = s.rows.map(row => {
        if (row[key] === null) { connected = false; return ''; }
        path += `${connected ? 'L' : 'M'}${x(row.year).toFixed(1)},${y(row[key]).toFixed(1)} `; connected = true;
        const period = row.last > row.year ? `${row.year}–${row.last}` : row.year;
        return `<circle cx="${x(row.year).toFixed(1)}" cy="${y(row[key]).toFixed(1)}" r="${selectedGenre === s.genre ? 3.4 : 2.6}" fill="${genreColor(s.genre)}"><title>${esc(s.genre)} · ${period} · ${name} ${signed(row[key], trendMetric === 'gap' ? 3 : 2)} · ${row.reviews.toLocaleString('en-US')} reviews from ${row.films} films</title></circle>`;
      }).join('');
      if (!path) return '';
      return `<g class="genre-mark ${muted(s.genre) ? 'is-muted' : ''}" role="button" tabindex="0" data-genre="${esc(s.genre)}" aria-pressed="${selectedGenre === s.genre}" aria-label="${esc(s.genre)} review ${name} over time; select to highlight"><path d="${path}" fill="none" stroke="${genreColor(s.genre)}" stroke-width="${selectedGenre === s.genre ? 3 : 1.7}"/>${marks}</g>`;
    }).join('');
    const legend = `<div class="genre-legend">${series.map(s => `<button data-genre="${esc(s.genre)}" aria-pressed="${selectedGenre === s.genre}" class="${muted(s.genre) ? 'is-muted' : ''}"><i style="background:${genreColor(s.genre)}"></i>${esc(s.genre)}</button>`).join('')}</div>`;
    return `<svg class="overview-svg sentiment-trend-svg" viewBox="0 0 ${w} ${h}" role="group" aria-label="Average IMDb review ${name} by genre and review year">${grid}${xTicks}${lines}</svg>${legend}`;
  }

  function syncGenreButtons() {
    $('sentiment-genre-buttons').querySelectorAll('[data-genre]').forEach(button => {
      const on = selectedGenres.has(button.dataset.genre);
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
    const all = genres.every(genre => selectedGenres.has(genre));
    const allButton = $('sentiment-genre-buttons').querySelector('[data-all]');
    allButton.classList.toggle('is-selected', all);
    allButton.setAttribute('aria-pressed', String(all));
    allButton.title = all ? 'Clear every genre' : 'Select every genre';
  }

  function bindHighlight(root) {
    root.querySelectorAll('[data-genre]').forEach(element => {
      const select = () => {
        const genre = element.dataset.genre;
        selectedGenre = selectedGenre === genre ? null : genre;
        render();
        CHART_ROOTS.map(id => $(id).querySelector(`[data-genre="${CSS.escape(genre)}"]`)).find(Boolean)?.focus({ preventScroll: true });
      };
      element.addEventListener('click', select);
      if (element.tagName.toLowerCase() === 'g') element.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); }
      });
    });
  }

  function insight(gapRow, series) {
    if (!gapRow) return 'Select a genre in either chart to see how its reviews compare with its star ratings and how that changed over time.';
    const direction = gapRow.gap >= 0 ? 'kinder' : 'harsher';
    const { key, name } = TREND_METRICS[trendMetric];
    const rows = (series.find(s => s.genre === gapRow.genre)?.rows || []).filter(r => r[key] !== null);
    const trend = rows.length > 1
      ? ` · ${name} ${signed(rows[0][key])} in ${rows[0].year} → ${signed(rows[rows.length - 1][key])} in ${rows[rows.length - 1].year}`
      : '';
    return `${gapRow.genre} · ${gapRow.films} films · reviews read ${Math.abs(gapRow.gap).toFixed(2)} ${direction} than their star ratings predict${trend} · highlighted in both charts.`;
  }

  function render() {
    const minimum = Number($('sentiment-minimum').value), width = Number($('sentiment-period').value);
    const eligible = movies.filter(m => m.count >= minimum);
    const gapRows = genreSentimentGap(eligible, { minReviews: MIN_REVIEWS })
      .filter(row => selectedGenres.has(row.genre))
      .sort((a, b) => b.gap - a.gap || a.genre.localeCompare(b.genre));
    const series = genreSentimentTimeline(eligible, { minReviews: MIN_REVIEWS, width, minPointReviews: MIN_POINT_REVIEWS })
      .filter(entry => selectedGenres.has(entry.genre));
    if (!gapRows.some(row => row.genre === selectedGenre)) selectedGenre = null;
    const films = eligible.filter(m => m.sentiment && m.sentiment.reviews >= MIN_REVIEWS && m.genres.some(genre => selectedGenres.has(genre))).length;
    $('sentiment-summary').textContent = gapRows.length ? `${films.toLocaleString('en-US')} films with IMDb reviews · ${gapRows.length} genres` : 'No genres selected';
    syncGenreButtons();
    if (!gapRows.length) {
      CHART_ROOTS.forEach(id => { $(id).innerHTML = '<p class="empty">Select at least one genre.</p>'; });
      $('sentiment-drill').innerHTML = '<p class="empty">Select at least one genre.</p>';
      $('sentiment-drill-genre').innerHTML = '';
      $('sentiment-drill-summary').textContent = '';
      $('sentiment-insight').textContent = 'Select at least one genre to draw the charts.';
      return;
    }
    $('sentiment-gap-chart').innerHTML = gapBars(gapRows);
    const trend = TREND_METRICS[trendMetric];
    $('sentiment-trend-title').textContent = trend.title;
    $('sentiment-trend-unit').textContent = trend.chartUnit;
    $('sentiment-trend-caption').innerHTML = trend.caption;
    $('sentiment-trend-chart').innerHTML = trendLines(series);
    drill(eligible, gapRows);
    $('sentiment-insight').textContent = insight(gapRows.find(row => row.genre === selectedGenre), series);
    CHART_ROOTS.forEach(id => bindHighlight($(id)));
  }

  // "All" selects every genre; pressed again while all are on, it clears them.
  $('sentiment-genre-buttons').innerHTML = '<button type="button" class="language-genre-chip genre-all-chip" data-all aria-pressed="false">All</button>' + genres.map(genre =>
    `<button type="button" class="language-genre-chip" data-genre="${esc(genre)}" aria-pressed="false">${esc(genre)}</button>`
  ).join('');
  $('sentiment-drill').addEventListener('click', event => {
    const film = event.target.closest('[data-film]');
    if (film) window.ReelApp?.openFilm(Number(film.dataset.film));
  });
  $('sentiment-genre-buttons').addEventListener('click', event => {
    if (event.target.closest('[data-all]')) {
      selectedGenres = genres.every(genre => selectedGenres.has(genre)) ? new Set() : new Set(genres);
      render();
      return;
    }
    const button = event.target.closest('[data-genre]');
    if (!button) return;
    const genre = button.dataset.genre;
    if (selectedGenres.has(genre)) selectedGenres.delete(genre);
    else selectedGenres.add(genre);
    render();
  });
  $('sentiment-minimum').addEventListener('change', render);
  $('sentiment-period').addEventListener('change', render);
  $('sentiment-trend-metric').addEventListener('change', event => { trendMetric = event.target.value; render(); });
  [['sentiment-drill-metric', 'metric', String], ['sentiment-drill-decade', 'decade', String], ['sentiment-drill-reviews', 'minReviews', Number], ['sentiment-drill-limit', 'limit', Number]]
    .forEach(([id, key, cast]) => $(id).addEventListener('change', event => { drillState[key] = cast(event.target.value); render(); }));
  $('sentiment-drill-search').addEventListener('input', event => { drillState.search = event.target.value; render(); });
  $('sentiment-drill-reset').addEventListener('click', () => { resetDrill(); render(); });
  function resetDrill() {
    Object.assign(drillState, DRILL_DEFAULTS);
    $('sentiment-drill-metric').value = DRILL_DEFAULTS.metric;
    $('sentiment-drill-reviews').value = String(DRILL_DEFAULTS.minReviews);
    $('sentiment-drill-limit').value = String(DRILL_DEFAULTS.limit);
    $('sentiment-drill-search').value = '';
  }
  // Picking a genre here also highlights it in charts 01 and 02.
  $('sentiment-drill-genre').addEventListener('change', event => {
    drillGenre = event.target.value;
    selectedGenre = drillGenre === 'all' ? null : drillGenre;
    render();
  });
  $('sentiment-reset').addEventListener('click', () => {
    selectedGenres = new Set(defaultGenres);
    selectedGenre = null;
    drillGenre = null;
    resetDrill();
    $('sentiment-minimum').value = '1000';
    $('sentiment-period').value = '1';
    trendMetric = 'sentiment';
    $('sentiment-trend-metric').value = 'sentiment';
    render();
  });
  render();
})();
