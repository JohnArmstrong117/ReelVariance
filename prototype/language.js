/* Language of Reviews: precomputed IMDb word counts and horizontal frequency bars. */
(() => {
  const { movies, reviewWords, reviewMovieIds, sentimentColor } = window.ReelData;
  const $ = id => document.getElementById(id);
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const number = n => n.toLocaleString('en-US');
  const genres = [...new Set(movies.flatMap(m => m.genres))].filter(genre => genre !== 'Documentary').sort();
  const RATING_ALL = 10;
  // Slider stops 0-9 are 0.5 to 5 stars in half-star steps; stop 10 is All reviews.
  const ratingSteps = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  const starText = n => Number.isInteger(n) ? String(n) : n.toFixed(1);
  const stars1 = n => n.toFixed(1);
  const reviewIds = new Set(reviewMovieIds);
  const filmsWithWords = movies.filter(movie => reviewIds.has(movie.id)).sort((a, b) => a.title.localeCompare(b.title) || a.id - b.id);
  const MATCH_CAP = 8;
  let selectedWord = null;
  let selectedGenres = new Set();
  let selectedFilms = new Set();
  let ratingIndex = RATING_ALL;
  const measure = (() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    return (word, size) => {
      ctx.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
      const width = ctx.measureText(word).width;
      return { width, height: size * 1.15 };
    };
  })();

  function currentStars() {
    return ratingIndex >= RATING_ALL ? 'all' : ratingSteps[ratingIndex];
  }

  function ratingLabel() {
    return ratingIndex >= RATING_ALL ? 'All reviews' : `${starText(ratingSteps[ratingIndex])} ${ratingSteps[ratingIndex] === 1 ? 'star' : 'stars'}`;
  }

  function ratingKnobLabel() {
    return ratingIndex >= RATING_ALL ? 'A' : starText(ratingSteps[ratingIndex]);
  }

  function placeCloud(words) {
    const w = 640, h = 360, cx = w / 2, cy = h / 2;
    if (!words.length) return { w, h, items: [] };
    const max = words[0].count, min = words.at(-1).count;
    const sizeOf = count => 14 + (max === min ? 18 : (count - min) / (max - min) * 34);
    const placed = [];
    const overlaps = (a, b) => !(a.x + a.width / 2 + 4 < b.x - b.width / 2 || b.x + b.width / 2 + 4 < a.x - a.width / 2 || a.y + a.height / 2 + 2 < b.y - b.height / 2 || b.y + b.height / 2 + 2 < a.y - a.height / 2);
    words.forEach((row, index) => {
      const size = sizeOf(row.count);
      const box = measure(row.word, size);
      let angle = index * 2.4, radius = 0, x = cx, y = cy, found = false;
      for (let step = 0; step < 900; step++) {
        x = cx + Math.cos(angle) * radius;
        y = cy + Math.sin(angle) * radius * 0.72;
        const candidate = { x, y, width: box.width, height: box.height };
        const inside = x - box.width / 2 > 8 && x + box.width / 2 < w - 8 && y - box.height / 2 > 8 && y + box.height / 2 < h - 8;
        if (inside && !placed.some(p => overlaps(candidate, p))) { found = true; break; }
        angle += 0.35;
        radius += 0.55;
      }
      if (!found) { x = 24 + (index % 6) * (w / 6); y = 28 + Math.floor(index / 6) * 42; }
      placed.push({ ...row, x, y, size, width: box.width, height: box.height });
    });
    return { w, h, items: placed };
  }

  // Word colors are relative to the words on screen: gray is their average rating, orange words come from
  // lower-rated reviews and blue from higher-rated ones. A fixed 1-5 star scale left every top word gray-blue,
  // because common words all average about 2.8-4 stars.
  const ORANGE = [204, 85, 0], NEUTRAL = [148, 144, 133], BLUE = [24, 95, 170];
  let wordScale = { mid: 3, spread: 2, color: sentimentColor };
  function relativeScale(rows) {
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const mid = total ? rows.reduce((sum, row) => sum + row.count * row.meanStars, 0) / total : 3;
    const spread = Math.max(0.15, ...rows.map(row => Math.abs(row.meanStars - mid)));
    const mix = (from, to, t) => `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * t)).join(',')})`;
    const color = stars => {
      const t = Math.max(-1, Math.min(1, (stars - mid) / spread));
      const eased = Math.sign(t) * Math.abs(t) ** 0.7;   // small differences still get visible color
      return eased < 0 ? mix(NEUTRAL, ORANGE, -eased) : mix(NEUTRAL, BLUE, eased);
    };
    return { mid, spread, color };
  }

  function orderedRows(rows) {
    if (!selectedWord || !rows.some(row => row.word === selectedWord)) return rows;
    const chosen = rows.find(row => row.word === selectedWord);
    return [chosen, ...rows.filter(row => row.word !== selectedWord)];
  }

  function cloudSvg(rows) {
    const { w, h, items } = placeCloud(rows);
    const marks = items.map(item => {
      const active = selectedWord === item.word;
      const muted = selectedWord && !active;
      const padX = 8, padY = 6;
      const rectX = item.x - item.width / 2 - padX;
      const rectY = item.y - item.height / 2 - padY;
      const rectW = item.width + padX * 2;
      const rectH = item.height + padY * 2;
      return `<g class="language-cloud-word ${active ? 'is-selected' : ''} ${muted ? 'is-muted' : ''}" role="button" tabindex="0" data-word="${esc(item.word)}" aria-pressed="${active}" aria-label="${esc(item.word)}, ${number(item.count)} mentions, average ${stars1(item.meanStars)} stars, ${esc(item.genre)}">
        <title>${esc(item.word)} · ${number(item.count)} mentions · average ${stars1(item.meanStars)} stars · ${esc(item.genre)}. Select to highlight.</title>
        <rect class="language-cloud-hit" x="${rectX.toFixed(1)}" y="${rectY.toFixed(1)}" width="${rectW.toFixed(1)}" height="${rectH.toFixed(1)}" rx="4"></rect>
        <text x="${item.x.toFixed(1)}" y="${item.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${wordScale.color(item.meanStars)}" font-size="${item.size.toFixed(1)}" font-family="Georgia, 'Times New Roman', serif" font-weight="700">${esc(item.word)}</text>
      </g>`;
    }).join('');
    return `<svg class="language-cloud" viewBox="0 0 ${w} ${h}" role="group" aria-label="Word cloud of the most common IMDb review words for the current filters. Select a word to highlight it and bring it to the top of the frequency list.">${marks}</svg>`;
  }

  function wordBars(rows) {
    const display = orderedRows(rows);
    const max = Math.max(...rows.map(row => row.count), 1);
    const ticks = [0, Math.round(max / 2), max];
    const bars = display.map(row => {
      const active = selectedWord === row.word;
      const genreLabel = selectedFilms.size === 1 ? '' : `<small>${esc(row.genre)}</small>`;
      return `<button type="button" class="genre-bar language-word-bar ${active ? 'chosen' : ''}" data-word="${esc(row.word)}" aria-pressed="${active}" title="${esc(row.word)} · average ${stars1(row.meanStars)} stars" style="--genre-color:${wordScale.color(row.meanStars)}"><span>${esc(row.word)}${genreLabel}</span><span class="bar-track"><i style="width:${row.count / max * 100}%"></i></span><strong>${number(row.count)}</strong></button>`;
    }).join('');
    return `<div class="genre-bars language-word-bars">${bars}<div class="bar-axis language-bar-axis"><span>${ticks[0]}</span><span>${number(ticks[1])}</span><span>${number(ticks[2])}</span></div></div>`;
  }

  function legend() {
    const { mid, spread, color } = wordScale;
    const stops = [-1, -0.5, 0, 0.5, 1].map(t => color(mid + t * spread)).join(', ');
    const low = stars1(Math.max(0.5, mid - spread)), high = stars1(Math.min(5, mid + spread));
    return `<div class="sentiment-legend" role="img" aria-label="Color scale: orange for words from lower-rated reviews (${low} stars), gray at the ${stars1(mid)}-star average of these words, blue for higher-rated reviews (${high} stars)"><span>${low} stars</span><i style="background:linear-gradient(90deg, ${stops})"></i><span>${high} stars</span><small>Average rating of reviews using the word · gray = ${stars1(mid)} stars, the average for these words</small></div>`;
  }

  function selectWord(word, source = 'cloud') {
    if (!word) return;
    selectedWord = selectedWord === word ? null : word;
    render();
    const focusRoot = source === 'bars' ? $('language-bars') : $('language-cloud');
    const escapeWord = window.CSS && CSS.escape ? CSS.escape(word) : word.replace(/"/g, '\\"');
    focusRoot.querySelector(`[data-word="${escapeWord}"]`)?.focus({ preventScroll: true });
    if (selectedWord || source === 'bars') $('language-bars').querySelector(`[data-word="${escapeWord}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function wordFromEvent(event) {
    const target = event.target instanceof Element ? event.target : null;
    return target?.closest?.('[data-word]') || null;
  }

  function bindSelection(root, source) {
    if (!root || root.dataset.selectionBound === 'true') return;
    root.dataset.selectionBound = 'true';
    root.addEventListener('pointerdown', event => {
      const hit = wordFromEvent(event);
      if (!hit) return;
      event.preventDefault();
    });
    root.addEventListener('click', event => {
      const hit = wordFromEvent(event);
      if (!hit) return;
      event.preventDefault();
      selectWord(hit.getAttribute('data-word'), source);
    });
    root.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const hit = wordFromEvent(event);
      if (!hit) return;
      event.preventDefault();
      selectWord(hit.getAttribute('data-word'), source);
    });
  }

  function syncGenreButtons() {
    $('language-genre-buttons').querySelectorAll('[data-genre]').forEach(button => {
      const on = selectedGenres.has(button.dataset.genre);
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
    // No genre selected means every genre, so "All" is pressed exactly then.
    const all = $('language-genre-buttons').querySelector('[data-all-genres]');
    all.classList.toggle('is-selected', selectedGenres.size === 0);
    all.setAttribute('aria-pressed', String(selectedGenres.size === 0));
  }

  function syncRatingUi() {
    const slider = $('language-rating');
    const control = document.querySelector('.language-rating-control');
    const knob = $('language-rating-knob');
    const label = ratingLabel();
    const pct = ratingIndex / RATING_ALL;
    slider.value = String(ratingIndex);
    slider.setAttribute('aria-valuetext', label);
    $('language-rating-value').textContent = label;
    control?.style.setProperty('--rating-pct', String(pct));
    control?.style.setProperty('--rating-max', String(RATING_ALL));
    if (knob) {
      knob.textContent = ratingKnobLabel();
      knob.classList.toggle('is-all', ratingIndex >= RATING_ALL);
    }
  }

  function selectedFilmList() {
    return [...selectedFilms].map(id => movies.find(movie => movie.id === id)).filter(Boolean);
  }

  function filmQuery() {
    return $('language-film-search').value.trim().toLowerCase();
  }

  function filmMatches() {
    const query = filmQuery();
    if (!query) return [];
    return filmsWithWords.filter(movie => !selectedFilms.has(movie.id) && movie.title.toLowerCase().includes(query)).slice(0, MATCH_CAP);
  }

  function syncCaptions() {
    const chosen = selectedFilmList();
    const cloud = $('language-cloud-caption');
    const bars = $('language-bars-caption');
    const color = 'Color shows the average star rating of the reviews that use each word: orange words come from lower-rated reviews and blue words from higher-rated ones, compared with the average for the words shown.';
    if (chosen.length === 1) {
      cloud.textContent = `Larger words appear more often in reviews of ${chosen[0].title}. ${color}`;
      bars.textContent = `The same words from reviews of ${chosen[0].title}, ranked by how often they appear. Bar color uses the same sentiment scale.`;
    } else if (chosen.length > 1) {
      cloud.textContent = `Larger words appear more often in reviews of the ${chosen.length} selected films. ${color}`;
      bars.textContent = `The same words from the ${chosen.length} selected films, ranked by how often they appear. Bar color uses the same sentiment scale; the small text under each word is the genre with the most mentions.`;
    } else {
      cloud.textContent = `Larger words appear more often in the filtered reviews. ${color}`;
      bars.textContent = 'The same words, ranked by how often they appear. Bar color uses the same sentiment scale; the small text under each word is the genre with the most mentions.';
    }
  }

  function renderFilmSearch() {
    const matches = filmMatches();
    const box = $('language-film-matches');
    const input = $('language-film-search');
    const open = matches.length > 0 && (document.activeElement === input || box.contains(document.activeElement));
    box.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    box.innerHTML = matches.map(movie => `<button type="button" class="language-film-match" role="option" data-id="${movie.id}">${esc(movie.title)}<small>${movie.year || '—'}</small></button>`).join('');
    $('language-film-chips').innerHTML = selectedFilmList().map(movie => `<span class="language-film-chip">${esc(movie.title)}<button type="button" data-remove-film="${movie.id}" aria-label="Remove ${esc(movie.title)}">×</button></span>`).join('');
  }

  function addFilm(id) {
    if (!reviewIds.has(id) || selectedFilms.has(id)) return;
    selectedFilms.add(id);
    selectedWord = null;
    $('language-film-search').value = '';
    render();
  }

  function render() {
    const genresFilter = [...selectedGenres];
    const stars = currentStars();
    const pool = selectedFilms.size ? movies.filter(movie => selectedFilms.has(movie.id)) : movies;
    const rows = reviewWords(pool, { genres: genresFilter, stars });
    if (selectedWord && !rows.some(row => row.word === selectedWord)) selectedWord = null;
    $('language-empty').textContent = selectedFilms.size
      ? 'No words match these films and filters. A film outside the chosen genres contributes no words. Try a different rating or reset the filters.'
      : 'No words match these filters. Try a different rating or reset the filters.';
    $('language-empty').hidden = rows.length > 0;
    $('language-tip').hidden = $('language-charts').hidden = rows.length === 0;
    wordScale = rows.length ? relativeScale(rows) : wordScale;
    $('language-cloud').innerHTML = rows.length ? cloudSvg(rows) + legend() : '';
    $('language-bars').innerHTML = rows.length ? wordBars(rows) : '';
    syncCaptions();
    renderFilmSearch();
    syncGenreButtons();
    syncRatingUi();
  }

  $('language-genre-buttons').innerHTML = `<button type="button" class="language-genre-chip" data-all-genres aria-pressed="true">All</button>` + genres.map(genre => {
    return `<button type="button" class="language-genre-chip" data-genre="${esc(genre)}" aria-pressed="false">${esc(genre)}</button>`;
  }).join('');
  $('language-rating-ticks').innerHTML = [...ratingSteps.map(starText), 'ALL'].map((label, index) =>
    `<span class="${index === RATING_ALL ? 'is-all' : ''}" style="--i:${index}">${esc(label)}</span>`
  ).join('');

  $('language-genre-buttons').addEventListener('click', event => {
    if (event.target.closest('[data-all-genres]')) {
      selectedGenres = new Set();   // back to every genre
      selectedWord = null;
      render();
      return;
    }
    const button = event.target.closest('[data-genre]');
    if (!button) return;
    const genre = button.dataset.genre;
    if (selectedGenres.has(genre)) selectedGenres.delete(genre);
    else selectedGenres.add(genre);
    selectedWord = null;
    render();
  });

  $('language-rating').addEventListener('input', event => {
    ratingIndex = Number(event.target.value);
    selectedWord = null;
    render();
  });

  $('language-film-search').addEventListener('input', () => renderFilmSearch());
  $('language-film-search').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const match = filmMatches()[0];
    if (!match) return;
    event.preventDefault();
    addFilm(match.id);
  });
  $('language-film-search').addEventListener('blur', () => {
    setTimeout(() => {
      if ($('language-film-matches').contains(document.activeElement)) return;
      $('language-film-matches').hidden = true;
      $('language-film-search').setAttribute('aria-expanded', 'false');
    }, 150);
  });
  $('language-film-search').addEventListener('focus', () => renderFilmSearch());
  $('language-film-matches').addEventListener('click', event => {
    const button = event.target.closest('[data-id]');
    if (!button) return;
    addFilm(Number(button.dataset.id));
    $('language-film-search').focus();
  });
  $('language-film-chips').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-film]');
    if (!button) return;
    selectedFilms.delete(Number(button.dataset.removeFilm));
    selectedWord = null;
    render();
  });

  bindSelection($('language-cloud'), 'cloud');
  bindSelection($('language-bars'), 'bars');
  $('language-reset').addEventListener('click', () => {
    selectedGenres = new Set();
    selectedFilms = new Set();
    ratingIndex = RATING_ALL;
    selectedWord = null;
    $('language-film-search').value = '';
    render();
  });
  render();
})();
