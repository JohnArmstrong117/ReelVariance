"""Pure helpers for MovieLens histograms, TMDB finance, and IMDb word counts."""

from __future__ import annotations

import math
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

TOKEN = re.compile(r"[a-z]{3,}")
TITLE_YEAR = re.compile(r"^(.*)\s\((\d{4})\)\s*$")
TRAILING_ARTICLE = re.compile(
    r"(^|\()([^()]+?), (L['’]|A|An|The|Das|Der|Det|Die|El|Il|La|Le|Les|Lo|Los|Un)(?=\s*(?:[()]|$))"
)
NO_GENRE = "(no genres listed)"
# IMAX is a MovieLens format tag, not a genre.
EXCLUDED_GENRES = {NO_GENRE, "IMAX"}
POSTER_BASE = "https://image.tmdb.org/t/p/w342"


def rating_to_bin(rating) -> int:
    """Map a MovieLens half-star rating onto bins 0..9 (0.5 through 5.0)."""
    return int(round(float(rating) * 2)) - 1


def year_from_timestamp(timestamp) -> int:
    return datetime.fromtimestamp(int(timestamp), timezone.utc).year


def parse_title(title: str) -> tuple[str, int | None]:
    text = (title or "").strip()
    match = TITLE_YEAR.match(text)
    name, year = (match.group(1).strip(), int(match.group(2))) if match else (text, None)
    # MovieLens moves leading articles after a comma for sorting, including in alternate titles.
    def restore_article(match: re.Match[str]) -> str:
        boundary, title, article = match.groups()
        separator = "" if article.endswith(("'", "’")) else " "
        return f"{boundary}{article}{separator}{title}"

    return TRAILING_ARTICLE.sub(restore_article, name), year


def parse_genres(raw: str) -> list[str]:
    return [genre for genre in (raw or "").split("|") if genre and genre not in EXCLUDED_GENRES]


def normalize_imdb(imdb_id: str | None) -> str | None:
    text = (imdb_id or "").strip()
    if text.lower().startswith("tt"):
        text = text[2:]
    if not text.isdigit():
        return None
    return "tt" + text.zfill(7)


def parse_money(value) -> int:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0
    if number <= 0:
        return 0
    return int(number)


def finance_fields(meta: dict | None) -> tuple[int | None, int | None, str | None]:
    """Budget and revenue are kept only when both are positive. Poster is independent."""
    if not meta:
        return None, None, None
    poster_path = meta.get("poster_path") or None
    poster = POSTER_BASE + poster_path if poster_path else None
    budget = int(meta.get("budget") or 0)
    revenue = int(meta.get("revenue") or 0)
    if budget > 0 and revenue > 0:
        return budget, revenue, poster
    return None, None, poster


def load_stopwords(path: Path) -> set[str]:
    words = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        word = line.split("#", 1)[0].strip().lower()
        if word:
            words.add(word)
    return words


def tokenize(text: str, stopwords: set[str]) -> list[str]:
    cleaned = (text or "").lower().replace("'", "").replace("\u2019", "")
    return [word for word in TOKEN.findall(cleaned) if word not in stopwords]


def aggregate_rows(rows, keep_ids: set[int] | None = None):
    """Lifetime and yearly 10-bin histograms.

    rows yields (movie_id, rating, unix_timestamp). keep_ids limits the pass.
    Yearly bins are stored only for years that received ratings, so they sum
    to the lifetime bins for every movie that is kept.
    """
    lifetime: dict[int, list[int]] = {}
    yearly: dict[int, dict[int, list[int]]] = {}
    for movie_id, rating, timestamp in rows:
        mid = int(movie_id)
        if keep_ids is not None and mid not in keep_ids:
            continue
        bin_index = rating_to_bin(rating)
        if bin_index < 0 or bin_index > 9:
            continue
        bins = lifetime.get(mid)
        if bins is None:
            bins = [0] * 10
            lifetime[mid] = bins
            yearly[mid] = {}
        bins[bin_index] += 1
        year = year_from_timestamp(timestamp)
        year_bins = yearly[mid].get(year)
        if year_bins is None:
            year_bins = [0] * 10
            yearly[mid][year] = year_bins
        year_bins[bin_index] += 1
    return lifetime, yearly


def build_movie_records(keep_ids, lifetime, yearly, movie_info, links, metadata, threshold: int):
    records = []
    year_min = None
    year_max = None
    finance_movies = 0
    for mid in sorted(keep_ids):
        info = movie_info.get(mid)
        bins = lifetime.get(mid)
        if info is None or bins is None or sum(bins) < threshold:
            continue
        timeline = []
        for year in sorted(yearly.get(mid, {})):
            year_bins = yearly[mid][year]
            if not any(year_bins):
                continue
            timeline.append({"year": year, "bins": year_bins})
            year_min = year if year_min is None else min(year_min, year)
            year_max = year if year_max is None else max(year_max, year)
        imdb = links.get(mid)
        budget, revenue, _poster = finance_fields(metadata.get(imdb) if imdb else None)
        if budget is not None:
            finance_movies += 1
        # The catalog writer attaches checked-in posters by MovieLens ID.
        records.append({
            "id": mid,
            "title": info["title"],
            "year": info["year"],
            "genres": info["genres"],
            "poster": None,
            "bins": bins,
            "timeline": timeline,
            "budget": budget,
            "revenue": revenue,
        })
    return records, year_min, year_max, finance_movies


def language_triples(review_iter_factory, imdb_to_movie: dict[str, int], stopwords: set[str], min_count: int = 30):
    """Sparse [wordIndex, stars, count] triples for linked movies.

    review_iter_factory() is called twice. Each review is a dict with movie_id,
    rating (IMDb 1-10), and review_text. Ratings are stored on the 0.5-5 star
    scale (IMDb score divided by 2). A review is stored once on its MovieLens id.
    Returns (words, movies, reviews_used).
    """
    counts: Counter[str] = Counter()
    for review in review_iter_factory():
        if imdb_to_movie.get(review.get("movie_id")) is None:
            continue
        if _imdb_rating(review.get("rating")) is None:
            continue
        counts.update(tokenize(review.get("review_text") or "", stopwords))
    words = sorted(word for word, count in counts.items() if count >= min_count)
    index = {word: position for position, word in enumerate(words)}
    cells: dict[int, dict[tuple[int, float], int]] = {}
    reviews_used = 0
    for review in review_iter_factory():
        mid = imdb_to_movie.get(review.get("movie_id"))
        rating = _imdb_rating(review.get("rating"))
        if mid is None or rating is None:
            continue
        reviews_used += 1
        bucket = cells.setdefault(mid, {})
        for word in tokenize(review.get("review_text") or "", stopwords):
            word_index = index.get(word)
            if word_index is None:
                continue
            key = (word_index, rating)
            bucket[key] = bucket.get(key, 0) + 1
    movies = {}
    for mid, bucket in cells.items():
        triples = [[word_index, rating, count] for (word_index, rating), count in sorted(bucket.items()) if count]
        if triples:
            movies[str(mid)] = triples
    return words, movies, reviews_used


REVIEW_YEAR = re.compile(r"(\d{4})\s*$")


def review_year(review_date) -> int | None:
    """Year from an IMDb review date such as '10 February 2006'."""
    match = REVIEW_YEAR.search(str(review_date or "").strip())
    return int(match.group(1)) if match else None


def _sentiment_score(review) -> float | None:
    score = review.get("review_sentiment_score")
    if isinstance(score, bool) or not isinstance(score, (int, float)):
        return None
    if not math.isfinite(score) or not -1 <= score <= 1:
        return None
    return float(score)


def review_sentiment(review_iter_factory, imdb_to_movie: dict[str, int]) -> dict[int, dict]:
    """Full-text review sentiment for each linked movie.

    Each review may carry ``review_sentiment_score`` in [-1, 1] (DistilBERT
    SST-2 on the full review text, from NLP_Analysis.ipynb). Reviews without a
    valid score are skipped. review_iter_factory() is called twice.

    Returns {movie_id: {"reviews", "mean", "gap", "years"}}:
    - mean: average sentiment of the film's scored reviews.
    - gap: average of (sentiment - expected sentiment for that review's IMDb
      score), where the expectation is the mean sentiment of every linked
      review with the same score. Positive means the text reads kinder than the
      stars predict. None when no scored review has a valid IMDb score.
    - years: [[review year, reviews, mean sentiment, mean gap], ...] sorted by
      year. The gap uses the same all-years expectation as the film's gap and
      is None when no review that year has a valid IMDb score.
    """
    by_score: dict[float, list] = {}
    for review in review_iter_factory():
        if imdb_to_movie.get(review.get("movie_id")) is None:
            continue
        score, stars = _sentiment_score(review), _imdb_rating(review.get("rating"))
        if score is None or stars is None:
            continue
        entry = by_score.setdefault(stars, [0.0, 0])
        entry[0] += score
        entry[1] += 1
    expected = {stars: total / n for stars, (total, n) in by_score.items()}

    films: dict[int, dict] = {}
    for review in review_iter_factory():
        mid = imdb_to_movie.get(review.get("movie_id"))
        score = _sentiment_score(review) if mid is not None else None
        if score is None:
            continue
        film = films.setdefault(mid, {"sum": 0.0, "n": 0, "gap": 0.0, "gap_n": 0, "years": {}})
        film["sum"] += score
        film["n"] += 1
        stars = _imdb_rating(review.get("rating"))
        gap = score - expected[stars] if stars is not None else None
        if gap is not None:
            film["gap"] += gap
            film["gap_n"] += 1
        year = review_year(review.get("review_date"))
        if year is not None:
            cell = film["years"].setdefault(year, [0.0, 0, 0.0, 0])
            cell[0] += score
            cell[1] += 1
            if gap is not None:
                cell[2] += gap
                cell[3] += 1
    return {
        mid: {
            "reviews": film["n"],
            "mean": round(film["sum"] / film["n"], 3),
            "gap": round(film["gap"] / film["gap_n"], 3) if film["gap_n"] else None,
            "years": [
                [year, n, round(total / n, 3), round(gap / gap_n, 3) if gap_n else None]
                for year, (total, n, gap, gap_n) in sorted(film["years"].items())
            ],
        }
        for mid, film in films.items()
    }


def prune_language(words, language_movies, movie_genres, per_slice=30, per_movie=30):
    """Keep words that can appear in a top-word cloud, with exact counts.

    The page shows 24 words. For each genre, each star rating, each genre-rating
    pair, and the whole catalog, the ``per_slice`` most common words are kept.
    Each film also keeps its own ``per_movie`` most common words, summed across
    star ratings, so a single-film cloud is not limited to the shared vocabulary.
    Those film-only words stay on that film. A multi-genre selection can still
    miss a word that is outside the slice cutoff in every selected genre and
    outside each selected film's own list. Counts for the words that remain are
    exact, and each kept word still stores one triple per star rating.
    """
    global_counts = Counter()
    by_rating = {}
    by_genre = {}
    by_genre_rating = {}
    movie_counts = {}
    for movie_id, triples in language_movies.items():
        genres = movie_genres.get(int(movie_id), [])
        counts = Counter()
        for word_index, rating, count in triples:
            global_counts[word_index] += count
            counts[word_index] += count
            by_rating.setdefault(rating, Counter())[word_index] += count
            for genre in genres:
                by_genre.setdefault(genre, Counter())[word_index] += count
                by_genre_rating.setdefault((genre, rating), Counter())[word_index] += count
        movie_counts[movie_id] = counts
    keep = set()

    def take(counter):
        keep.update(word_index for word_index, _count in counter.most_common(per_slice))

    take(global_counts)
    for counter in by_rating.values():
        take(counter)
    for counter in by_genre.values():
        take(counter)
    for counter in by_genre_rating.values():
        take(counter)
    movie_keep = {
        movie_id: {word_index for word_index, _count in counts.most_common(per_movie)} if per_movie else set()
        for movie_id, counts in movie_counts.items()
    }
    kept_indexes = set(keep)
    for extra in movie_keep.values():
        kept_indexes.update(extra)
    ordered = [index for index in range(len(words)) if index in kept_indexes]
    remap = {old: new for new, old in enumerate(ordered)}
    kept_words = [words[index] for index in ordered]
    kept_movies = {}
    for movie_id, triples in language_movies.items():
        allowed = keep | movie_keep.get(movie_id, set())
        compact = [[remap[word_index], rating, count] for word_index, rating, count in triples if word_index in allowed]
        if compact:
            kept_movies[movie_id] = compact
    return kept_words, kept_movies


def imdb_to_stars(score: int) -> float:
    """Convert an IMDb 1-10 score to the 0.5-5 star scale used by MovieLens."""
    return score / 2


def _imdb_rating(value) -> float | None:
    """Validate an IMDb 1-10 score and return it as 0.5-5 stars."""
    try:
        rating = int(str(value).strip())
    except (TypeError, ValueError):
        return None
    if 1 <= rating <= 10:
        return imdb_to_stars(rating)
    return None
