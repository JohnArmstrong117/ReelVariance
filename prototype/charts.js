/* Five coordinated Overview charts, driven by the precomputed catalog. */
(() => {
  const { movies, genreSummary, genreTimeSeries, violinDensity, genreColor, controversyScore, genreSentiment, meta } = window.ReelData;
  const $ = id => document.getElementById(id);
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => n === null || Number.isNaN(n) ? '—' : n.toFixed(2);
  const color = genreColor;
  const CHART_ROOTS = ['genre-variances', 'genre-means', 'genre-violins', 'genre-trends', 'genre-sentiment'];
  // Display scores for genre averages sit near 1–3. The axis stays 0–5 unless a time point goes higher.
  const SCORE_MAX = 5;
  const SCORE_TICKS = [0, 1, 2, 3, 4, 5];
  let selectedGenre = null;
  const muted = genre => selectedGenre && selectedGenre !== genre;

  function topGenres(items, count = 10) {
    const counts = new Map();
    items.forEach(movie => movie.genres.forEach(genre => counts.set(genre, (counts.get(genre) || 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, count).map(([genre]) => genre);
  }
  const genres = [...new Set(movies.flatMap(movie => movie.genres))].sort();
  const defaultGenres = topGenres(movies);
  let selectedGenres = new Set(defaultGenres);

  const tickLabel = n => Number.isInteger(n) ? String(n) : n.toFixed(1);
  // max sets the full-width value; ticks are labelled and, with guides, drawn as faint marks.
  // reference = { value, label } draws a solid comparison line, such as the all-films average.
  function bars(rows, key, { max = 5, ticks = [0, 1, 2, 3, 4, 5], guides = false, reference = null } = {}) {
    const position = n => `--p:${n / max * 100}`;
    const referenceMark = reference ? `<i class="bar-reference" style="${position(reference.value)}"></i><span class="bar-reference-label" style="${position(reference.value)}">${esc(reference.label)}</span>` : '';
    const guideMarks = guides || reference ? `<div class="bar-guides" aria-hidden="true">${guides ? ticks.map(n => `<i style="${position(n)}"></i>`).join('') : ''}${referenceMark}</div>` : '';
    const axis = guides
      ? `<div class="bar-axis has-ticks" aria-hidden="true">${ticks.map(n => `<span style="${position(n)}">${tickLabel(n)}</span>`).join('')}</div>`
      : `<div class="bar-axis">${ticks.map(n => `<span>${tickLabel(n)}</span>`).join('')}</div>`;
    return `<div class="genre-bars"><div class="bar-rows${reference ? ' has-reference' : ''}">${guideMarks}${rows.map(row => `<button class="genre-bar ${selectedGenre === row.genre ? 'chosen' : ''} ${muted(row.genre) ? 'is-muted' : ''}" data-genre="${row.genre}" aria-pressed="${selectedGenre === row.genre}" style="--genre-color:${color(row.genre)}"><span>${row.genre}<small>${row.films} films</small></span><span class="bar-track"><i style="width:${Math.max(0, Math.min(100, row[key] / max * 100))}%"></i></span><strong>${fmt(row[key])}</strong></button>`).join('')}</div>${axis}</div>`;
  }

  const VIOLINS_PER_ROW = 5;
  function violins(rows) {
    const w = 720, left = 37, right = 10, rowHeight = 124, plotTop = 12, plotHeight = 82;   // wider viewBox = shorter on screen
    const rowCount = Math.max(1, Math.ceil(rows.length / VIOLINS_PER_ROW));
    const h = rowCount * rowHeight;
    const step = (w - left - right) / VIOLINS_PER_ROW;
    const yIn = (rowIndex, rating) => rowIndex * rowHeight + plotTop + (5 - rating) / 4.5 * plotHeight;
    const densities = rows.map(row => violinDensity(row.bins));
    // One density scale across every row keeps widths comparable between genres.
    const maxDensity = Math.max(.001, ...densities.flatMap(points => points.map(p => p.density)));
    const grids = Array.from({ length: rowCount }, (_, r) => {
      const lines = [1, 2, 3, 4, 5].map(n => `<line x1="${left}" x2="${w - right}" y1="${yIn(r, n)}" y2="${yIn(r, n)}" class="grid-line"/><text x="${left - 10}" y="${yIn(r, n) + 3}" text-anchor="end">${n}</text>`).join('');
      const mid = yIn(r, 2.75);
      return `${lines}<text x="12" y="${mid}" transform="rotate(-90 12 ${mid})" text-anchor="middle">Stars</text>`;
    }).join('');
    const shapes = rows.map((row, i) => {
      const r = Math.floor(i / VIOLINS_PER_ROW), slot = i % VIOLINS_PER_ROW;
      const center = left + step * (slot + .5), halfWidth = step * .34;
      const points = densities[i];
      const sides = [points.map(p => `${center - p.density / maxDensity * halfWidth},${yIn(r, p.rating)}`), [...points].reverse().map(p => `${center + p.density / maxDensity * halfWidth},${yIn(r, p.rating)}`)];
      const pooledMean = row.bins.reduce((sum, n, j) => sum + n * (j + 1) / 2, 0) / row.count;
      const labelY = r * rowHeight + plotTop + plotHeight + 20;
      return `<g role="button" tabindex="0" data-genre="${row.genre}" aria-pressed="${selectedGenre === row.genre}" aria-label="${row.genre}, ${row.count} pooled ratings; select to highlight" class="genre-mark ${muted(row.genre) ? 'is-muted' : ''}"><title>${row.genre} · ${row.count.toLocaleString('en-US')} ratings · pooled mean ${fmt(pooledMean)}</title><path d="M${sides[0].join('L')}L${sides[1].join('L')}Z" fill="${color(row.genre)}" fill-opacity=".40" stroke="${color(row.genre)}" stroke-width="${selectedGenre === row.genre ? 2.5 : 1.3}"/><line x1="${center - 5}" x2="${center + 5}" y1="${yIn(r, pooledMean)}" y2="${yIn(r, pooledMean)}" stroke="#203a32" stroke-width="2"/><text x="${center}" y="${labelY}" text-anchor="middle">${row.genre}</text></g>`;
    }).join('');
    return `<svg class="overview-svg violin-svg" viewBox="0 0 ${w} ${h}" role="group" aria-label="Genre rating distributions as smoothed violin plots, ${VIOLINS_PER_ROW} genres per row">${grids}${shapes}</svg>`;
  }

  function trends(series, width) {
    const w = 600, h = 160, left = 37, right = 24, top = 12, bottom = 29;
    const years = series.flatMap(s => s.rows.map(r => r.year));
    if (!years.length) return '<p class="empty">No rating years for the selected genres.</p>';
    const scores = series.flatMap(s => s.rows.map(r => r.score)).filter(n => n != null);
    const axisMax = Math.max(SCORE_MAX, scores.length ? Math.ceil(Math.max(...scores)) : SCORE_MAX);
    const ticks = Array.from({ length: axisMax + 1 }, (_, i) => i);
    const start = Math.min(...years), end = Math.max(...years);
    const x = year => start === end ? (left + w - right) / 2 : left + (year - start) / (end - start) * (w - left - right);
    const y = n => h - bottom - n / axisMax * (h - bottom - top);
    const grid = ticks.map(n => `<line x1="${left}" x2="${w - right}" y1="${y(n)}" y2="${y(n)}" class="grid-line"/><text x="${left - 9}" y="${y(n) + 3}" text-anchor="end">${tickLabel(n)}</text>`).join('');
    const allYears = [...new Set(years)].sort((a, b) => a - b);
    const yearTicks = allYears.filter((year, i) => i % Math.max(1, Math.ceil(allYears.length / 5)) === 0 || i === allYears.length - 1).map(year => `<text x="${x(year)}" y="${h - 9}" text-anchor="middle">${width === 10 ? `${year}s` : year}</text>`).join('');
    const lines = series.map(s => {
      let path = '', connected = false;
      const marks = s.rows.map(row => {
        if (row.score === null) { connected = false; return ''; }
        path += `${connected ? 'L' : 'M'}${x(row.year)},${y(row.score)} `; connected = true;
        const periodEnd = Math.min(meta.ratingYearMax || row.year + width - 1, row.year + width - 1);
        return `<circle cx="${x(row.year)}" cy="${y(row.score)}" r="2.6" fill="${color(s.genre)}"><title>${s.genre} · ${row.year}${width > 1 ? '–' + periodEnd : ''} · Controversy Score ${fmt(row.score)} · ${row.films} contributing films · n=${row.count}</title></circle>`;
      }).join('');
      return `<g class="genre-mark ${muted(s.genre) ? 'is-muted' : ''}" role="button" tabindex="0" data-genre="${s.genre}" aria-pressed="${selectedGenre === s.genre}" aria-label="${s.genre} Controversy Score over time; select to highlight"><path d="${path}" fill="none" stroke="${color(s.genre)}" stroke-width="${selectedGenre === s.genre ? 3 : 1.7}"/>${marks}</g>`;
    }).join('');
    return `<svg class="overview-svg" viewBox="0 0 ${w} ${h}" role="group" aria-label="Controversy Score by genre over MovieLens rating submission periods">${grid}${yearTicks}${lines}</svg><div class="genre-legend">${series.map(s => `<button data-genre="${s.genre}" aria-pressed="${selectedGenre === s.genre}" class="${muted(s.genre) ? 'is-muted' : ''}"><i style="background:${color(s.genre)}"></i>${s.genre}</button>`).join('')}</div>`;
  }

  // Chart 05: average IMDb review sentiment per genre. Each film counts once (its reviews are averaged first).
  const SENTIMENT_MIN_REVIEWS = 20;
  // Axis is fixed from every genre so bars do not rescale when filters change.
  const allSentiment = genreSentiment(movies, { minReviews: SENTIMENT_MIN_REVIEWS }).map(row => row.sentiment);
  const SENTIMENT_MAX = Math.max(.2, Math.ceil(Math.max(0, ...allSentiment) * 5) / 5);
  const SENTIMENT_TICKS = Array.from({ length: Math.round(SENTIMENT_MAX / .2) + 1 }, (_, i) => Number((i * .2).toFixed(1)));

  // Vertical columns, one per genre in alphabetical order, with the all-selected-films average as a horizontal line.
  function sentimentColumns(rows, baseline) {
    const w = 720, h = 280, left = 40, right = 12, top = 34, bottom = 64;   // wider viewBox = shorter on screen
    const plotW = w - left - right, plotH = h - top - bottom;
    const y = v => top + (1 - Math.max(0, Math.min(SENTIMENT_MAX, v)) / SENTIMENT_MAX) * plotH;
    const slot = plotW / rows.length, colW = Math.min(slot * .62, 34);
    const grid = SENTIMENT_TICKS.map(n => `<line x1="${left}" x2="${w - right}" y1="${y(n)}" y2="${y(n)}" class="grid-line"/><text x="${left - 8}" y="${y(n) + 4}" text-anchor="end">${n === 0 ? '0' : n.toFixed(1)}</text>`).join('');
    const columns = rows.map((row, i) => {
      const cx = left + (i + .5) * slot, top0 = y(row.sentiment), chosen = selectedGenre === row.genre;
      const diff = baseline === null ? '' : ` · ${row.sentiment >= baseline ? '+' : '−'}${Math.abs(row.sentiment - baseline).toFixed(2)} vs all selected films`;
      const labelY = h - bottom + 14;
      return `<g class="genre-mark ${muted(row.genre) ? 'is-muted' : ''}" role="button" tabindex="0" data-genre="${esc(row.genre)}" aria-pressed="${chosen}" aria-label="${esc(row.genre)}, review sentiment ${fmt(row.sentiment)}, ${row.films} films; select to highlight"><title>${esc(row.genre)} · ${row.films} films · review sentiment ${fmt(row.sentiment)}${diff}</title>`
        + `<rect x="${(cx - slot / 2).toFixed(1)}" y="${top}" width="${slot.toFixed(1)}" height="${plotH + bottom}" fill="transparent"/>`
        + `<rect x="${(cx - colW / 2).toFixed(1)}" y="${top0.toFixed(1)}" width="${colW.toFixed(1)}" height="${(y(0) - top0).toFixed(1)}" rx="3" fill="${color(row.genre)}" ${chosen ? 'stroke="#203a32" stroke-width="2"' : ''}/>`
        + `<text x="${cx.toFixed(1)}" y="${(top0 - 6).toFixed(1)}" text-anchor="middle" class="column-value">${fmt(row.sentiment)}</text>`
        + `<text x="${cx.toFixed(1)}" y="${labelY}" text-anchor="end" transform="rotate(-35 ${cx.toFixed(1)} ${labelY})">${esc(row.genre)}</text></g>`;
    }).join('');
    // The line sits behind the columns.
    const referenceLine = baseline === null ? '' : `<line x1="${left}" x2="${w - right}" y1="${y(baseline)}" y2="${y(baseline)}" class="column-reference"/>`;
    // Key in the top margin rather than on the line, so it never sits on a column.
    const referenceLabel = baseline === null ? '' : `<line x1="${w - right - 168}" x2="${w - right - 146}" y1="12" y2="12" class="column-reference"/><text x="${w - right}" y="16" text-anchor="end" class="column-reference-label">All selected films ${fmt(baseline)}</text>`;
    return `<svg class="overview-svg sentiment-columns" viewBox="0 0 ${w} ${h}" role="group" aria-label="Average IMDb review sentiment by genre, in alphabetical order${baseline === null ? '' : `, with the all-selected-films average of ${fmt(baseline)}`}">${grid}<line x1="${left}" x2="${w - right}" y1="${y(0)}" y2="${y(0)}" class="column-baseline"/>${referenceLine}${columns}${referenceLabel}</svg>`;
  }

  function sentimentNote(row, baseline) {
    if (!row || baseline === null) return '';
    const diff = row.sentiment - baseline;
    return ` · review sentiment ${fmt(row.sentiment)} (${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(2)} vs all selected films)`;
  }

  function syncGenreButtons() {
    $('overview-genre-buttons').querySelectorAll('[data-genre]').forEach(button => {
      const on = selectedGenres.has(button.dataset.genre);
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
    const all = $('overview-genre-buttons').querySelector('[data-all-genres]');
    const allOn = genres.every(genre => selectedGenres.has(genre));
    all.classList.toggle('is-selected', allOn);
    all.setAttribute('aria-pressed', String(allOn));
  }

  function bindHighlight(root) {
    root.querySelectorAll('[data-genre]').forEach(element => {
      const select = () => {
        const genre = element.dataset.genre;
        selectedGenre = selectedGenre === genre ? null : genre;
        render();
        CHART_ROOTS.map(id => $(id).querySelector(`[data-genre="${genre}"]`)).find(Boolean)?.focus({ preventScroll: true });
      };
      element.addEventListener('click', select);
      if (element.tagName.toLowerCase() === 'g') element.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); }
      });
    });
  }

  function render() {
    const minimum = Number($('genre-minimum').value), width = Number($('time-period').value);
    const eligible = movies.filter(m => m.count >= minimum);
    const rows = genreSummary(eligible)
      .filter(row => selectedGenres.has(row.genre))
      .map(row => ({ ...row, score: controversyScore(row.variance) }));
    const series = genreTimeSeries(eligible, width)
      .filter(entry => selectedGenres.has(entry.genre))
      .map(entry => ({ ...entry, rows: entry.rows.map(row => ({ ...row, score: controversyScore(row.variance) })) }));
    if (!rows.some(row => row.genre === selectedGenre)) selectedGenre = null;
    const filmCount = eligible.filter(movie => movie.genres.some(genre => selectedGenres.has(genre))).length;
    $('genre-summary').textContent = rows.length ? `${filmCount.toLocaleString('en-US')} films · ${rows.length} genres` : 'No genres selected';
    syncGenreButtons();
    if (!rows.length) {
      const empty = '<p class="empty">Select at least one genre.</p>';
      CHART_ROOTS.forEach(id => { $(id).innerHTML = empty; });
      $('genre-insight').textContent = 'Select at least one genre to draw the charts.';
      return;
    }
    $('genre-means').innerHTML = bars(rows, 'mean');
    $('genre-variances').innerHTML = bars(rows, 'score', { max: SCORE_MAX, ticks: SCORE_TICKS, guides: true });
    $('genre-violins').innerHTML = violins(rows);
    $('genre-trends').innerHTML = trends(series, width);
    // Baseline: every film in the selected genres that passes the minimum-ratings filter, counted once
    // even when it belongs to several selected genres.
    const scoredFilms = eligible.filter(m => m.sentiment && m.sentiment.reviews >= SENTIMENT_MIN_REVIEWS && m.genres.some(genre => selectedGenres.has(genre)));
    const allFilmsSentiment = scoredFilms.length ? scoredFilms.reduce((sum, m) => sum + m.sentiment.mean, 0) / scoredFilms.length : null;
    const sentimentRows = genreSentiment(eligible, { minReviews: SENTIMENT_MIN_REVIEWS })
      .filter(row => selectedGenres.has(row.genre));   // alphabetical, like the other Overview charts
    $('genre-sentiment').innerHTML = sentimentRows.length
      ? sentimentColumns(sentimentRows, allFilmsSentiment)
      : '<p class="empty">No films with IMDb reviews in the selected genres.</p>';
    const row = rows.find(r => r.genre === selectedGenre);
    $('genre-insight').textContent = row
      ? `${row.genre} · ${row.films} films · average ${fmt(row.mean)} / 5 · Controversy Score ${fmt(row.score)}${sentimentNote(sentimentRows.find(r => r.genre === row.genre), allFilmsSentiment)} · highlighted across all charts.`
      : 'Select a genre in any chart to compare its Controversy Score, distribution, history, average, and review sentiment.';
    CHART_ROOTS.forEach(id => bindHighlight($(id)));
  }

  // "All" selects every genre; pressing it again returns to the default ten largest genres.
  $('overview-genre-buttons').innerHTML = `<button type="button" class="language-genre-chip genre-chip-all" data-all-genres aria-pressed="false">All</button>` + genres.map(genre =>
    `<button type="button" class="language-genre-chip" data-genre="${esc(genre)}" aria-pressed="false">${esc(genre)}</button>`
  ).join('');
  $('overview-genre-buttons').addEventListener('click', event => {
    if (event.target.closest('[data-all-genres]')) {
      selectedGenres = genres.every(genre => selectedGenres.has(genre)) ? new Set(defaultGenres) : new Set(genres);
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
  $('genre-minimum').addEventListener('change', render);
  $('time-period').addEventListener('change', render);
  $('genre-clear').addEventListener('click', () => {
    selectedGenres = new Set(defaultGenres);
    selectedGenre = null;
    render();
  });
  render();
})();
