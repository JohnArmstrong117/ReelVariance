/* Controversy and profits: TMDB budget and revenue where both are known. */
(() => {
  const { movies, genreColor, controversySeries, profitByRating, profitByGenre, controversyScore } = window.ReelData;
  const $ = id => document.getElementById(id);
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const genres = [...new Set(movies.flatMap(m => m.genres))].sort();
  const ALL_COLOR = '#28664e';
  // Same starting set as Overview: the 10 genres that contain the most films.
  function topGenres(items, count = 10) {
    const counts = new Map();
    items.forEach(movie => movie.genres.forEach(genre => counts.set(genre, (counts.get(genre) || 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, count).map(([genre]) => genre);
  }
  const defaultGenres = topGenres(movies);
  let showAll = false;
  let selectedGenres = new Set(defaultGenres);
  let showTrends = true;
  let scatterMinimum = 0;
  let ratingChartHeight = 210;

  function money(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e9) return `${n < 0 ? '-' : ''}$${(abs / 1e9).toFixed(1)}B`;
    if (abs >= 1e6) return `${n < 0 ? '-' : ''}$${(abs / 1e6).toFixed(0)}M`;
    return `$${Math.round(n).toLocaleString('en-US')}`;
  }

  function activeSeries() {
    const series = [];
    if (showAll || selectedGenres.size === 0) series.push({ key: 'all', label: 'All genres', color: ALL_COLOR, genre: null });
    [...selectedGenres].sort().forEach(genre => {
      series.push({ key: genre, label: genre, color: genreColor(genre), genre });
    });
    return series;
  }

  function legend(seriesList) {
    return `<div class="genre-legend language-legend">${seriesList.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
  }

  function lineChart(seriesList, mode, aria) {
    const w = 560, h = 210, left = 54, right = 14, top = 14, bottom = 34;
    const valueX = v => mode === 'profitsVsControversy' ? controversyScore(v) : v;
    const valueY = v => mode === 'controversyVsBudget' ? controversyScore(v) : v;
    const packed = seriesList.map(s => ({
      ...s,
      rows: controversySeries(movies, { mode, genre: s.genre }).map(row => ({ ...row, x: valueX(row.x), y: valueY(row.y) }))
    }));
    const xs = packed.flatMap(s => s.rows.map(r => r.x));
    const ys = packed.flatMap(s => s.rows.map(r => r.y));
    if (!xs.length) return '<p class="empty">No films with both a budget and revenue match these filters.</p>';
    const xMin = Math.min(...xs), xMax = Math.max(...xs);
    const yMin = Math.min(0, ...ys), yMax = Math.max(...ys);
    const xSpan = xMax - xMin || 1, ySpan = yMax - yMin || 1;
    const x = v => left + (v - xMin) / xSpan * (w - left - right);
    const y = v => h - bottom - (v - yMin) / ySpan * (h - bottom - top);
    const yTicks = [yMin, yMin + ySpan / 2, yMax];
    const xTicks = [xMin, xMin + xSpan / 2, xMax];
    const yLabel = v => mode === 'controversyVsBudget' ? v.toFixed(2) : money(v);
    const xLabel = v => mode === 'controversyVsBudget' ? money(v) : v.toFixed(2);
    const grid = yTicks.map(v => `<line x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="${left - 8}" y="${y(v) + 3}" text-anchor="end">${yLabel(v)}</text>`).join('');
    const axis = xTicks.map(v => `<text x="${x(v)}" y="${h - 10}" text-anchor="middle">${xLabel(v)}</text>`).join('');
    const paths = packed.map(s => {
      if (!s.rows.length) return '';
      const d = s.rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.x).toFixed(1)},${y(r.y).toFixed(1)}`).join(' ');
      const dots = s.rows.map(r => `<circle cx="${x(r.x)}" cy="${y(r.y)}" r="2.8" fill="${s.color}"><title>${esc(s.label)} · x=${xLabel(r.x)} · y=${yLabel(r.y)} · ${r.films} films</title></circle>`).join('');
      return `<g><path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2"/>${dots}</g>`;
    }).join('');
    return `<svg class="overview-svg controversy-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(aria)}">${grid}${axis}${paths}</svg>${legend(packed)}`;
  }

  // Scatter of every film (budget vs Controversy Score). Chips highlight rather than filter.
  function budgetScatter(seriesList) {
    const w = 560, h = 210, left = 54, right = 24, top = 14, bottom = 34;
    const selected = seriesList.filter(s => s.key !== 'all').map(s => s.key);
    const allOn = seriesList.some(s => s.key === 'all');
    const points = movies.filter(m => Number.isFinite(m.budget) && Number.isFinite(m.variance) && m.count >= scatterMinimum);
    if (!points.length) return '<p class="empty">No films with both a budget and revenue match these filters.</p>';
    const score = m => controversyScore(m.variance);
    const xs = points.map(m => m.budget), ys = points.map(score);
    const xPad = (Math.max(...xs) - Math.min(...xs)) * 0.06 || 1;
    const xMin = Math.min(...xs) - xPad, xMax = Math.max(...xs) + xPad;
    const yMin = Math.min(0, ...ys), yMax = Math.max(...ys) * 1.08;
    const x = v => left + (v - xMin) / (xMax - xMin) * (w - left - right);
    const y = v => h - bottom - (v - yMin) / (yMax - yMin || 1) * (h - bottom - top);
    const yTicks = [yMin, (yMin + yMax) / 2, yMax];
    const xTicks = [xMin, (xMin + xMax) / 2, xMax];
    const grid = yTicks.map(v => `<line x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="${left - 8}" y="${y(v) + 3}" text-anchor="end">${v.toFixed(2)}</text>`).join('');
    const axis = xTicks.map(v => `<text x="${x(v)}" y="${h - 10}" text-anchor="middle">${money(v)}</text>`).join('');
    const info = m => `${m.title} (${m.year}) · budget ${money(m.budget)} · Controversy ${score(m).toFixed(2)} · ${m.genres.join(', ')}`;
    const dim = [], base = [], hot = [];
    points.forEach(m => {
      const genre = selected.find(g => m.genres.includes(g));
      if (genre) hot.push({ m, color: genreColor(genre) });
      else if (!selected.length || allOn) base.push(m);
      else dim.push(m);
    });
    const dimDots = dim.map(m => `<circle cx="${x(m.budget).toFixed(1)}" cy="${y(score(m)).toFixed(1)}" r="3.4" fill="transparent" stroke="#b7c0b2" stroke-width="1.3" stroke-opacity=".8"><title>${esc(info(m))}</title></circle>`).join('');
    // Points are unfilled rings. The transparent fill keeps the whole circle hoverable for its tooltip.
    // With All on, every film keeps its own genre color; extra genre chips fade the rest back.
    const baseOpacity = selected.length ? '.45' : '.9';
    const baseDots = base.map(m => `<circle cx="${x(m.budget).toFixed(1)}" cy="${y(score(m)).toFixed(1)}" r="${selected.length ? 3.4 : 4.5}" fill="transparent" stroke="${genreColor(m.genres[0])}" stroke-width="1.5" stroke-opacity="${baseOpacity}"><title>${esc(info(m))}</title></circle>`).join('');
    const hotDots = hot.map(({ m, color }) => `<circle cx="${x(m.budget).toFixed(1)}" cy="${y(score(m)).toFixed(1)}" r="5.4" fill="transparent" stroke="${color}" stroke-width="2"><title>${esc(info(m))}</title></circle>`).join('');
    let trends = '';
    const trendNotes = [];
    if (showTrends) {
      const groups = seriesList.map(s => ({
        s,
        films: s.genre ? points.filter(m => m.genres.includes(s.genre)) : points
      }));
      groups.forEach(({ s, films }) => {
        const fit = linearFit(films.map(m => [m.budget, score(m)]));
        if (!fit) { trendNotes.push(`${s.label}: too few films`); return; }
        const x0 = Math.min(...films.map(m => m.budget)), x1 = Math.max(...films.map(m => m.budget));
        const dir = fit.slope >= 0 ? 'rising' : 'falling';
        trends += `<line x1="${x(x0).toFixed(1)}" y1="${y(fit.intercept + fit.slope * x0).toFixed(1)}" x2="${x(x1).toFixed(1)}" y2="${y(fit.intercept + fit.slope * x1).toFixed(1)}" stroke="${s.color}" stroke-width="2.2" stroke-dasharray="6 4" stroke-linecap="round" clip-path="url(#scatter-clip)"><title>${esc(s.label)} trend · ${dir} · ${(fit.slope * 1e7).toFixed(2)} points per $10M · ${films.length} films</title></line>`;
      });
    }
    const clip = `<defs><clipPath id="scatter-clip"><rect x="${left}" y="${top}" width="${w - left - right}" height="${h - top - bottom}"/></clipPath></defs>`;
    const toggle = `<button type="button" class="controversy-trend-toggle" data-trend-toggle aria-pressed="${showTrends}" title="Show or hide trend lines">${showTrends ? 'Trend lines: on' : 'Trend lines: off'}</button>`;
    const key = `<div class="genre-legend language-legend">${seriesList.map(s => s.key === 'all'
      ? `<span>Dot color = film’s first-listed genre${selected.length ? ' · selected genres highlighted' : ''}</span>`
      : `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}${showTrends ? '<span><i class="controversy-trend-swatch"></i>Trend line (least squares)</span>' : ''}${trendNotes.map(n => `<span>${esc(n)}</span>`).join('')}${toggle}</div>`;
    return `<svg class="overview-svg controversy-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Scatterplot of film budget versus Controversy Score">${clip}${grid}${axis}${dimDots}${baseDots}${trends}${hotDots}</svg>${key}`;
  }

  // Ordinary least-squares line through [x, y] pairs; null if undetermined.
  function linearFit(pairs) {
    if (pairs.length < 2) return null;
    const n = pairs.length;
    const mx = pairs.reduce((a, p) => a + p[0], 0) / n;
    const my = pairs.reduce((a, p) => a + p[1], 0) / n;
    const sxx = pairs.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
    if (!sxx) return null;
    const slope = pairs.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx;
    return { slope, intercept: my - slope * mx };
  }

  function ratingBars(seriesList) {
    const w = 560, h = ratingChartHeight, left = 54, right = 14, top = 14, bottom = 34;
    const packed = seriesList.map(s => ({ ...s, rows: profitByRating(movies, { genre: s.genre }) }));
    const ratings = [...new Set(packed.flatMap(s => s.rows.map(r => r.rating)))].sort((a, b) => a - b);
    if (!ratings.length) return '<p class="empty">No films with both a budget and revenue match these filters.</p>';
    const profits = packed.flatMap(s => s.rows.map(r => r.profit));
    const yMin = Math.min(0, ...profits), yMax = Math.max(...profits);
    const ySpan = yMax - yMin || 1;
    const y = v => h - bottom - (v - yMin) / ySpan * (h - bottom - top);
    const groupWidth = (w - left - right) / ratings.length;
    const barWidth = Math.min(14, groupWidth / (packed.length + 0.6));
    const yTicks = [yMin, yMin + ySpan / 2, yMax];
    const grid = yTicks.map(v => `<line x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="${left - 8}" y="${y(v) + 3}" text-anchor="end">${money(v)}</text>`).join('');
    const labels = ratings.map((rating, i) => `<text x="${left + groupWidth * (i + .5)}" y="${h - 10}" text-anchor="middle">${rating}</text>`).join('');
    const bars = ratings.map((rating, i) => packed.map((s, si) => {
      const row = s.rows.find(r => r.rating === rating);
      if (!row) return '';
      const cx = left + groupWidth * (i + .5) + (si - (packed.length - 1) / 2) * (barWidth + 2);
      const topY = y(Math.max(row.profit, 0));
      const baseY = y(0);
      const height = Math.max(1, Math.abs(baseY - topY));
      return `<rect x="${(cx - barWidth / 2).toFixed(1)}" y="${(row.profit >= 0 ? topY : baseY).toFixed(1)}" width="${barWidth}" height="${height.toFixed(1)}" fill="${s.color}" rx="2"><title>${esc(s.label)} · ${rating}★ · ${money(row.profit)} · ${row.films} films</title></rect>`;
    }).join('')).join('');
    return `<svg class="overview-svg controversy-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average profit by average MovieLens star rating">${grid}${labels}${bars}</svg>${legend(packed)}`;
  }

  function radarChart(seriesList) {
    const size = 320, cx = size / 2, cy = size / 2 + 2, radius = 96;
    const BUDGET_COLOR = '#8a6235';
    const allOn = seriesList.some(s => s.key === 'all');
    const selected = seriesList.filter(s => s.key !== 'all').map(s => s.key);
    const axes = allOn || !selected.length ? profitByGenre(movies) : profitByGenre(movies, { genres: selected });
    if (!axes.length) return '<p class="empty">No films with both a budget and revenue match these filters.</p>';
    const maxValue = Math.max(
      ...axes.map(a => Math.abs(a.profit || 0)),
      ...axes.map(a => Math.abs(a.budget || 0)),
      1
    );
    const angle = i => -Math.PI / 2 + i * 2 * Math.PI / axes.length;
    const point = (i, value) => {
      const r = Math.max(0, value) / maxValue * radius;
      return [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
    };
    const polygonPath = values => axes.map((_, i) => {
      const [x, y] = point(i, values[i] || 0);
      return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ') + 'Z';
    const ringScales = [1 / 3, 2 / 3, 1];
    const rings = ringScales.map(scale => {
      const d = axes.map((_, i) => {
        const [x, y] = point(i, maxValue * scale);
        return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ') + 'Z';
      return `<path d="${d}" class="controversy-radar-ring"/>`;
    }).join('');
    // Tick labels along the first spoke (top), offset slightly to the right.
    const tickSpoke = 0;
    const tickAngle = angle(tickSpoke);
    const tickLabels = ringScales.map(scale => {
      const r = scale * radius;
      const x = cx + Math.cos(tickAngle) * r + 8;
      const y = cy + Math.sin(tickAngle) * r + 3;
      return `<text class="controversy-radar-tick" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="start">${money(maxValue * scale)}</text>`;
    }).join('');
    const spokes = axes.map((row, i) => {
      const [x, y] = point(i, maxValue);
      const [lx, ly] = point(i, maxValue * 1.24);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="controversy-radar-spoke"/><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle">${esc(row.genre)}</text>`;
    }).join('');
    let shapes = '';
    const showFullWeb = allOn || !selected.length || selected.length >= 3;
    if (showFullWeb) {
      const profitFill = allOn || !selected.length ? '.16' : '.08';
      shapes += `<path d="${polygonPath(axes.map(a => a.profit || 0))}" fill="${ALL_COLOR}" fill-opacity="${profitFill}" stroke="${ALL_COLOR}" stroke-width="2"/>`;
      shapes += `<path d="${polygonPath(axes.map(a => a.budget || 0))}" class="controversy-radar-budget" fill="${BUDGET_COLOR}" fill-opacity=".08" stroke="${BUDGET_COLOR}" stroke-width="2" stroke-dasharray="5 3"/>`;
      shapes += axes.map((row, i) => {
        const [px, py] = point(i, row.profit || 0);
        const [bx, by] = point(i, row.budget || 0);
        return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3" fill="${ALL_COLOR}"><title>Profit · ${esc(row.genre)} · ${money(row.profit)} · ${row.films} films</title></circle>`
          + `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.6" fill="${BUDGET_COLOR}"><title>Budget · ${esc(row.genre)} · ${money(row.budget)} · ${row.films} films</title></circle>`;
      }).join('');
    }
    selected.forEach(genre => {
      const index = axes.findIndex(a => a.genre === genre);
      if (index < 0) return;
      const row = axes[index];
      const [px, py] = point(index, row.profit || 0);
      const [bx, by] = point(index, row.budget || 0);
      const color = genreColor(genre);
      shapes += `<line x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${color}" stroke-width="2.2"/>`;
      shapes += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="${color}" stroke="#fff" stroke-width="1.5"><title>${esc(genre)} profit · ${money(row.profit)} · ${row.films} films</title></circle>`;
      shapes += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="4" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="3 2"><title>${esc(genre)} budget · ${money(row.budget)} · ${row.films} films</title></circle>`;
    });
    const metricLegend = `<div class="genre-legend language-legend controversy-radar-legend">`
      + `<span><i style="background:${ALL_COLOR}"></i>Avg profit</span>`
      + `<span><i class="controversy-legend-dashed"></i>Avg budget</span>`
      + `${seriesList.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}`
      + `</div>`;
    return `<svg class="overview-svg controversy-svg controversy-radar" viewBox="0 0 ${size} ${size}" role="img" aria-label="Average profit and budget in each genre">${rings}${spokes}${tickLabels}${shapes}</svg>${metricLegend}`;
  }

  function syncChips() {
    const allForced = selectedGenres.size === 0;
    $('controversy-genre-buttons').querySelectorAll('[data-genre]').forEach(button => {
      const genre = button.dataset.genre;
      const on = genre === 'all' ? (showAll || allForced) : selectedGenres.has(genre);
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
  }

  function render() {
    const series = activeSeries();
    $('controversy-summary').textContent = `${series.length} series · ${series.map(s => s.label).join(', ')}`;
    $('controversy-profits-line').innerHTML = lineChart(series, 'profitsVsControversy', 'Average profit versus Controversy Score');
    $('controversy-budget-line').innerHTML = budgetScatter(series);
    $('controversy-rating-bars').innerHTML = ratingBars(series);
    $('controversy-radar').innerHTML = radarChart(series);
    syncChips();
  }

  $('controversy-genre-buttons').innerHTML = [
    `<button type="button" class="language-genre-chip" data-genre="all" aria-pressed="false" style="--genre-color:${ALL_COLOR}"><i style="background:${ALL_COLOR}"></i>All</button>`,
    ...genres.map(genre => {
      const color = genreColor(genre);
      const on = defaultGenres.includes(genre);
      return `<button type="button" class="language-genre-chip${on ? ' is-selected' : ''}" data-genre="${esc(genre)}" aria-pressed="${on}" style="--genre-color:${color}"><i style="background:${color}"></i>${esc(genre)}</button>`;
    })
  ].join('');

  $('controversy-genre-buttons').addEventListener('click', event => {
    const button = event.target.closest('[data-genre]');
    if (!button) return;
    const genre = button.dataset.genre;
    if (genre === 'all') {
      showAll = !showAll;
      if (!showAll && selectedGenres.size === 0) showAll = true;
    } else if (selectedGenres.has(genre)) {
      selectedGenres.delete(genre);
      if (!showAll && selectedGenres.size === 0) showAll = true;
    } else {
      selectedGenres.add(genre);
    }
    render();
  });

  $('controversy-budget-line').addEventListener('click', event => {
    if (!event.target.closest('[data-trend-toggle]')) return;
    showTrends = !showTrends;
    render();
  });

  $('controversy-scatter-minimum').addEventListener('change', event => {
    scatterMinimum = Number(event.target.value);
    render();
  });

  $('controversy-reset').addEventListener('click', () => {
    showAll = false;
    selectedGenres = new Set(defaultGenres);
    scatterMinimum = 0;
    $('controversy-scatter-minimum').value = '0';
    render();
  });

  // The card is stretched to the radar beside it. Match the plot to the height
  // the layout already gave this chart, without letting the drawing make the card taller.
  function fitRatingChart() {
    const wrap = $('controversy-rating-bars');
    const svg = wrap.querySelector('svg');
    if (!svg || !svg.clientWidth || !svg.clientHeight) return;
    const height = svg.clientHeight;
    const next = Math.max(210, Math.round(560 * height / svg.clientWidth));
    if (Math.abs(next - ratingChartHeight) < 4) return;
    ratingChartHeight = next;
    wrap.innerHTML = ratingBars(activeSeries());
    const fitted = wrap.querySelector('svg');
    if (fitted) fitted.style.height = `${height}px`;
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => fitRatingChart()).observe($('controversy-rating-bars'));
  }

  render();
  requestAnimationFrame(fitRatingChart);
})();
