import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from pipeline.aggregate import (
    aggregate_rows,
    build_movie_records,
    finance_fields,
    imdb_to_stars,
    language_triples,
    normalize_imdb,
    parse_genres,
    parse_title,
    prune_language,
    rating_to_bin,
    review_sentiment,
    review_year,
    tokenize,
)


from pipeline import precompute


class AggregateTests(unittest.TestCase):
    def test_catalog_rebuild_resolves_checked_in_posters_by_id(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "1.webp").touch()
            (root / "2.txt").touch()
            output = root / "data" / "catalog.js"
            catalog = {"movies": [{"id": 1, "poster": None}, {"id": 2, "poster": "stale.jpg"}]}
            with patch.object(precompute, "POSTER_DIR", root):
                precompute.write_catalog(output, catalog)
            text = output.read_text(encoding="utf-8")
            movies = json.loads(text.removeprefix("window.REEL_CATALOG=").strip().removesuffix(";"))["movies"]
            self.assertEqual(movies, [{"id": 1, "poster": "posters/movielens/1.webp"}, {"id": 2, "poster": None}])

    def test_titles_restore_sorting_articles_and_preserve_title_punctuation(self):
        cases = {
            "Room, The (2003)": ("The Room", 2003),
            "Twilight Saga: Eclipse, The (2010)": ("The Twilight Saga: Eclipse", 2010),
            "Bear, The (Ours, L') (1988)": ("The Bear (L'Ours)", 1988),
            "Good, the Bad and the Ugly, The (Buono, il brutto, il cattivo, Il)":
                ("The Good, the Bad and the Ugly (Il Buono, il brutto, il cattivo)", None),
            "I, Robot (2004)": ("I, Robot", 2004),
            "Paris, Texas (1984)": ("Paris, Texas", 1984),
        }
        for source, expected in cases.items():
            with self.subTest(source=source):
                self.assertEqual(parse_title(source), expected)

    def test_imax_and_unlisted_genres_are_dropped(self):
        self.assertEqual(parse_genres("Action|IMAX|Sci-Fi"), ["Action", "Sci-Fi"])
        self.assertEqual(parse_genres("(no genres listed)"), [])
        self.assertEqual(parse_genres("IMAX"), [])

    def test_rating_bins_cover_half_stars(self):
        self.assertEqual([rating_to_bin(stars) for stars in (0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5)], list(range(10)))

    def test_yearly_bins_sum_to_the_lifetime_histogram(self):
        rows = [
            (7, 5.0, 1600000000),
            (7, 0.5, 1600000000),
            (7, 5.0, 1700000000),
            (8, 3.0, 1600000000),
        ]
        lifetime, yearly = aggregate_rows(rows, keep_ids={7})
        self.assertEqual(set(lifetime), {7})
        self.assertEqual(sum(lifetime[7]), 3)
        for index in range(10):
            self.assertEqual(sum(year_bins[index] for year_bins in yearly[7].values()), lifetime[7][index])

    def test_finance_requires_both_budget_and_revenue(self):
        budget, revenue, poster = finance_fields({"budget": 0, "revenue": 50, "poster_path": "/poster.jpg"})
        self.assertEqual((budget, revenue, poster), (None, None, "https://image.tmdb.org/t/p/w342/poster.jpg"))
        budget, revenue, poster = finance_fields({"budget": 20, "revenue": 80, "poster_path": None})
        self.assertEqual((budget, revenue, poster), (20, 80, None))

    def test_imdb_ids_join_across_padding(self):
        self.assertEqual(normalize_imdb("114709"), "tt0114709")
        self.assertEqual(normalize_imdb("0114709"), "tt0114709")
        self.assertEqual(normalize_imdb("tt0114709"), "tt0114709")
        self.assertIsNone(normalize_imdb(""))

    def test_stopwords_and_short_tokens_are_excluded(self):
        stopwords = {"the", "movie", "was", "a"}
        self.assertEqual(tokenize("The movie was a masterpiece!!", stopwords), ["masterpiece"])
        self.assertEqual(tokenize("I don't like it", {"dont", "like"}), [])

    def test_imdb_scores_become_half_star_ratings(self):
        self.assertEqual([imdb_to_stars(score) for score in (1, 2, 3, 10)], [0.5, 1.0, 1.5, 5.0])

    def test_language_counts_a_linked_review_once(self):
        reviews = [
            {"movie_id": "tt0114709", "rating": "10", "review_text": "A masterpiece masterpiece film"},
            {"movie_id": "tt0000001", "rating": "1", "review_text": "A dreadful dreadful film"},
            {"movie_id": "tt0114709", "rating": "nope", "review_text": "masterpiece"},
        ]
        words, movies, used = language_triples(lambda: iter(reviews), {"tt0114709": 1}, {"film"}, min_count=2)
        self.assertEqual(words, ["masterpiece"])
        self.assertEqual(movies, {"1": [[0, 5.0, 2]]})
        self.assertEqual(used, 1)

    def test_review_sentiment_averages_valid_scores_for_linked_films(self):
        reviews = [
            {"movie_id": "tt0114709", "rating": "10", "review_date": "1 May 2001", "review_sentiment_score": 0.9},
            {"movie_id": "tt0114709", "rating": "2", "review_date": "3 June 2004", "review_sentiment_score": -0.5},
            {"movie_id": "tt0114709", "rating": "10"},                                   # not scored
            {"movie_id": "tt0114709", "rating": "10", "review_sentiment_score": 3.0},    # out of range
            {"movie_id": "tt0114709", "rating": "10", "review_sentiment_score": True},   # not a number
            {"movie_id": "tt0000001", "rating": "10", "review_sentiment_score": 0.8},    # not linked
        ]
        result = review_sentiment(lambda: iter(reviews), {"tt0114709": 1})
        self.assertEqual(result[1]["reviews"], 2)
        self.assertEqual(result[1]["mean"], 0.2)
        # Each score has one review here, so every review matches its expectation: gap 0.
        self.assertEqual(result[1]["years"], [[2001, 1, 0.9, 0.0], [2004, 1, -0.5, 0.0]])

    def test_sentiment_gap_compares_text_with_reviews_at_the_same_score(self):
        reviews = [
            # At 10/10 the linked average is 0.6, so film 1 reads kinder (+0.2) and film 2 harsher (-0.2).
            {"movie_id": "tt0000001", "rating": "10", "review_sentiment_score": 0.8},
            {"movie_id": "tt0000002", "rating": "10", "review_sentiment_score": 0.4},
            {"movie_id": "tt0000002", "rating": "nope", "review_sentiment_score": 0.0},  # no score: mean only
        ]
        result = review_sentiment(lambda: iter(reviews), {"tt0000001": 1, "tt0000002": 2})
        self.assertEqual(result[1]["gap"], 0.2)
        self.assertEqual(result[2]["gap"], -0.2)
        self.assertEqual(result[2]["reviews"], 2)
        self.assertEqual(result[2]["years"], [])

    def test_sentiment_gap_is_also_kept_for_each_review_year(self):
        reviews = [
            # At 8/10 the linked average is 0.5.
            {"movie_id": "tt0000001", "rating": "8", "review_date": "1 May 2001", "review_sentiment_score": 0.8},
            {"movie_id": "tt0000001", "rating": "8", "review_date": "2 May 2005", "review_sentiment_score": 0.2},
            {"movie_id": "tt0000001", "rating": "nope", "review_date": "3 May 2005", "review_sentiment_score": 0.6},
            {"movie_id": "tt0000001", "rating": "nope", "review_date": "4 May 2009", "review_sentiment_score": 0.1},
        ]
        result = review_sentiment(lambda: iter(reviews), {"tt0000001": 1})
        # 2005 averages both reviews for the mean but only the rated one for the gap; 2009 has no rated review.
        self.assertEqual(result[1]["years"], [[2001, 1, 0.8, 0.3], [2005, 2, 0.4, -0.3], [2009, 1, 0.1, None]])

    def test_review_year_reads_imdb_dates(self):
        self.assertEqual(review_year("10 February 2006"), 2006)
        self.assertIsNone(review_year(""))

    def test_prune_keeps_only_words_that_can_reach_the_cloud(self):
        words, movies = prune_language(
            ["rare", "common"],
            {"1": [[0, 1, 1], [1, 1, 50]]},
            {1: ["Horror"]},
            per_slice=1,
            per_movie=0,
        )
        self.assertEqual(words, ["common"])
        self.assertEqual(movies, {"1": [[0, 1, 50]]})

    def test_prune_keeps_a_films_own_top_word(self):
        words, movies = prune_language(
            ["shared", "distinctive"],
            {
                "1": [[0, 5.0, 5], [1, 4.5, 80]],
                "2": [[0, 5.0, 100]],
            },
            {1: ["Comedy"], 2: ["Drama"]},
            per_slice=1,
            per_movie=1,
        )
        self.assertEqual(words, ["shared", "distinctive"])
        self.assertEqual(movies["1"], [[0, 5.0, 5], [1, 4.5, 80]])
        self.assertEqual(movies["2"], [[0, 5.0, 100]])

    def test_movie_records_drop_incomplete_histograms(self):
        lifetime = {1: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3]}
        yearly = {1: {2020: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3]}}
        info = {1: {"title": "Toy Story", "year": 1995, "genres": ["Adventure"]}}
        records, year_min, year_max, finance = build_movie_records(
            {1}, lifetime, yearly, info, {1: "tt0114709"},
            {"tt0114709": {"budget": 30, "revenue": 0, "poster_path": "/toy.jpg"}},
            threshold=2,
        )
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["budget"])
        self.assertIsNone(records[0]["poster"])
        self.assertEqual((year_min, year_max, finance), (2020, 2020, 0))
        self.assertEqual(records[0]["title"], "Toy Story")


if __name__ == "__main__":
    unittest.main()
