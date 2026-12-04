# Reel Variance: Prototype 1.0

A web prototype for exploring audience disagreement about films. Based on the 1.0 version, you can integrate real data, add review analysis, and refine the interface. It uses plain HTML, CSS, and JavaScript.

## Run

Open the link `https://johnarmstrong117.github.io/ReelVariance/` in a browser, as the website has already been deployed in Github.

## Views

- **Overview:** five coordinated charts: Controversy Score by genre, Controversy Score over time, rating-distribution violins, average film rating, and a per-film scatter of average MovieLens rating against average IMDb review sentiment. Shared controls set the genres, minimum lifetime rating count, and time grouping. Selecting a genre highlights it in all five charts. Exact values and methods are expandable.
- **Language of reviews:** synthetic review-word cloud and horizontal frequency bars, filtered by genre and star rating. Stopwords are excluded. Demo language only.
- **Controversy and profits:** four demo finance charts linking Controversy Score, budget, ratings, and genre profits. Shared All / genre chip overlays. Synthetic budgets and profits only.
- **Reviewer bias:** placeholder view reserved for future rater-pattern analysis.
- **Review sentiment:** two side-by-side genre charts built from IMDb review sentiment: how much kinder or harsher each genre's review text reads than its star scores predict, and average review sentiment by review year (Year, 3-year, or 5-year periods). Its own genre chips and minimum-rating filter, separate from the Overview. Selecting a genre highlights it in both charts. A third card drills into one genre: the films whose reviews read kindest and harshest compared with their star scores, or the most and least positive reviews, filtered by release decade, minimum IMDb reviews, list size, and title search.
- **Explore a film:** search and genre filtering, a scrollable film list, a poster and film details, average rating, sample variance, rating count, and a percentage histogram. Additional filters, sorting, and exact counts are expandable.
- **Compare films:** two directly selectable A/B slots, aligned rating statistics, histograms with shared axes, and a short numerical comparison. Selections stay synchronized with Explore a film.
- **How to read this:** an auxiliary explanation of the metrics, data limitations, and sources.

The layout adapts to desktop and mobile. Overview uses a compact 2-by-2 chart grid on desktop; mobile stacks charts and allows horizontal scrolling where needed.

## Files and their Purpose

| Path | Purpose |
| --- | --- |
| `index.html` | Page structure, navigation, controls, and visible explanatory text. |
| `styles.css` | Colors, typography, layout, responsive rules, and focus styles. |
| `data.js` | Synthetic fixtures, summary statistics, filtering, genre aggregation, violin densities, and simulated time partitions. Exposes `window.ReelData` in the browser and CommonJS exports for tests. |
| `app.js` | Film browser, selected-film details, percentage histograms, navigation, and shared comparison slots. |
| `charts.js` | The five Overview charts and coordinated genre selection. |
| `language.js` | Language of Reviews filters, word cloud, and frequency bars. |
| `sentiment.js` | The Review sentiment tab: sentiment gap bars, sentiment-over-time lines, the one-genre drill-down, and their filters. |
| `controversy.js` | Controversy and Profits finance charts with All / genre overlays. |
| `tests/data.test.cjs` | Tests covering statistics, filtering, language words, and finance helpers. |
| `posters/movielens/` | TMDB posters stored locally and named by MovieLens ID. |
| `posters/README.md` | Poster naming and image source credits. |
| `README.md` | Setup, architecture, calculation definitions, and data-integration guidance. |

## Data status and calculation definitions

**All numerical charts currently use synthetic data for 12 films. They are NOT from actual data.** Film titles and posters correspond to actual films. No real rating records or review text are included.

- Ratings use ten possible score: 0.5, 1.0, ..., 5.0 stars.
- Mean and count are calculated from the ratings. Sample variance uses `sum(count * (rating - mean)^2) / (n - 1)`. Variance is undefined (`null`) for fewer than two ratings.
- Genre bars give each film equal weight when averaging movie means and within-film variances. Multi-genre films appear in every listed genre.
- Violins pool rating counts within each genre. They use Gaussian smoothing with a 0.25-star bandwidth, reflected boundaries at 0.5 and 5, and one shared width scale. Exact counts remain available because smoothing can affect apparent peaks.
- Yearly bins are deterministic simulated partitions that preserve each film's lifetime histogram. They cover release year, or 1995 if later, through 2023. They are not observed historical trends.
- Genre time curves average within-film variances for each period, using only films with at least two ratings in that period. The contributing films can change over time. Calendar periods may be partial.
- Comparison histograms share the 0.5-5 star axis and 0-100% scale. Counts are shown separately because sample sizes differ.

A minimum-count filter is not a statistical confidence guarantee. High variance does not by itself establish two opposing camps. Historical rating cohorts do not show that the same people changed their minds. Review sentiment (Overview chart 05) is the mean `review_sentiment_score` of a film's IMDb reviews: DistilBERT SST-2 run on the full review text in `NLP_Analysis.ipynb`, from -1 (negative) to +1 (positive). Reviews longer than 512 tokens are scored on their first 128 and last 382 tokens. Only films with at least 20 scored reviews are plotted. There is no review-theme analysis or recommendation system yet.

## Integrating real data

Task for data engineer: prepare small, per-movie aggregates offline rather than load 32 million raw rating rows into the browser. The data contract for each movie is:

```js
{
  id: 123,                     // Unique number; use the real movieId after integration.
  title: 'Example film',
  year: 2020,                  // Release year, not rating submission year.
  genres: ['Drama'],
  poster: 'posters/movielens/123.jpg',
  bins: [0, 0, 1, 3, 4, 6, 12, 20, 18, 9], // Counts at 0.5, 1.0, ..., 5.0 stars.
  timeline: [
    { year: 2020, bins: [0, 0, 1, 1, 2, 3, 6, 10, 8, 4] },
    { year: 2021, bins: [0, 0, 0, 2, 2, 3, 6, 10, 10, 5] }
  ]
}
```

`timeline.year` is the year of rating submission. In `data.js`, replace the synthetic fixture data and the `makeTimeline` call with real yearly aggregates. Retain the computed `count`, `mean`, and `variance` fields using `summarize(movie.bins)`. Ensure yearly bins sum to the lifetime bins for the chosen coverage period. The catalog pipeline matches poster filenames to MovieLens IDs.

Validate the aggregates before replacing the demo labels in `index.html`, `app.js`, and `charts.js`. Update the documented date coverage when using another dataset version.

The planned rating source is [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/). Attribution: F. Maxwell Harper and Joseph A. Konstan. 2015. [The MovieLens Datasets: History and Context](https://doi.org/10.1145/2827872). Follow the dataset's existing README and license for actual data and derived aggregates.

The planned review-text source is the [IMDb Spoiler Dataset](https://www.kaggle.com/datasets/rmisra/imdb-spoiler-dataset). Use `links.csv` and IMDb IDs to link sources instead of matching titles. Keep their different rating scales explicit. Review text, spoiler handling, sentiment outputs, and theme evidence need a separate data contract; they are not implemented in this prototype.

## Continuing development

- **Data processing:** replace synthetic lifetime and yearly rating bins with verified MovieLens aggregates.
- **Machine learning:** connect IMDb reviews, evaluate sentiment results, and retain original review evidence for any theme summaries.
- **Visualization:** refine chart readability, interaction, and statistical explanations while preserving consistent comparison scales.
- **Frontend:** improve layout and navigation, add approved review interactions, and maintain keyboard and mobile support.

## Verification

With Node.js installed, run from the repository root:

```sh
node --check prototype/app.js
node --check prototype/charts.js
node --test prototype/tests/data.test.cjs
```

The automated tests cover data calculations, not browser layout. For UI changes, also check genre highlighting, search with no results, reset, keyboard film selection, direct A/B replacement, duplicate-film prevention, selection synchronization, and narrow mobile layouts. Manual browser checks during prototype development covered these flows and a 1366-by-768 Overview viewport.
