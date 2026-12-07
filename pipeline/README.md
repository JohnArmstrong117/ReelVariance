# Static catalog

GitHub Pages only receives precomputed aggregates. This package reads the local datasets and writes [`prototype/data/catalog.js`](../prototype/data/catalog.js). The browser does not load the raw rating or review files.

From the repository root:

```sh
python -m pipeline
python -m pipeline.tests
```

`python -m pipeline` keeps MovieLens films with at least 1,000 ratings. For each film it writes a 10-bin lifetime histogram (0.5 through 5.0 stars) and the same histogram for each rating-submission year. Yearly bins sum to the lifetime bins.

Genres come from `movies.csv`. `(no genres listed)` and `IMAX` are dropped, because IMAX is a format tag rather than a genre.

TMDB budget and revenue are attached only when both are greater than zero. The catalog writer uses checked-in poster files from `prototype/posters/movielens/` named by MovieLens ID, such as `1.jpg`. It rebuilds poster references on every run. Films without a matching image get `poster: null`. Films join to IMDb reviews through `links.csv` IMDb ids, not titles. Review words are lowercase tokens of at least three letters, with the stopwords in `stopwords.txt` removed. A word must occur at least 30 times in the linked reviews. The page shows 24 words at a time, so the catalog then keeps the 30 most common words for the whole set, for each genre, for each IMDb rating, and for each genre-rating pair. Each linked film also keeps its own 30 most common words, summed across star ratings, and those words stay on that film so a single-film cloud is not limited to the shared vocabulary. Counts for the words that remain are exact. A combination of genres can omit a word that falls outside the slice cutoff in every selected genre and outside each selected film's own list. Each linked movie stores sparse `[wordIndex, stars, count]` triples. IMDb scores (1–10) are divided by 2, so they sit on the same 0.5–5 half-star scale as MovieLens. A word's average rating on the page is computed from the stored triples, so it is approximate for words whose rarer ratings were pruned. Spoiler reviews are included as counts; review text is not written out.

Review sentiment: each review's `review_sentiment_score` (DistilBERT SST-2 on the full review text, -1 to +1, written into `IMDB_reviews.json` by `NLP_Analysis.ipynb`) is averaged per linked film and stored as `sentiment: { reviews, mean, gap, years }`, or `null` for films without scored reviews. Reviews without a valid score are skipped. `gap` is the film's average of (review sentiment − the mean sentiment of all linked reviews with the same IMDb score): positive means the text reads kinder than the stars predict. `years` is `[[reviewYear, reviews, meanSentiment, meanGap], ...]` from each review's `review_date`. `meanGap` is that year's average gap against the same all-years expectation, or `null` when no review that year has a valid IMDb score.

The generated file is:

```js
window.REEL_CATALOG = {
  meta: { ratingCountMin, movieCount, ratingYearMin, ratingYearMax, financeMovies, imdbMoviesLinked, imdbReviewsUsed, sentimentMovies },
  movies: [{ id, title, year, genres, poster, bins, timeline: [{ year, bins }], budget, revenue, sentiment: { reviews, mean, gap, years: [[year, reviews, mean, gap]] } | null }],
  language: { words: ["masterpiece"], movies: { "318": [[wordIndex, rating, count]] } }
};
```

Inputs, relative to the repository root:

- `Data/MoviLens_32M_Dataset/ml-32m/ratings.csv`
- `Data/MoviLens_32M_Dataset/ml-32m/movies.csv`
- `Data/MoviLens_32M_Dataset/ml-32m/links.csv`
- `Data/Additional_Film_Data/movies_metadata.csv`
- `Data/IMDB_Spoilers_DataSet/IMDB_reviews.json`

`python -m pipeline.tests` uses tiny in-memory rows and does not read those files.
