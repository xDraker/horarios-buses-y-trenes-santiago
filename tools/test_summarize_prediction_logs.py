from io import StringIO
import json
import unittest

from tools.summarize_prediction_logs import MAX_LINE, summarize


def sample(status=200, duration=50, **other):
    return json.dumps(dict(event="red_prediction_response", status=status, duration_ms=duration, **other))


class PredictionLogSummaryTests(unittest.TestCase):
    def test_aggregate_and_ignore_sensitive_dimensions(self):
        lines = [sample(cache_status="hit", stop="PRIVATE"), sample(503, 10001, cache_status="x")]
        report = summarize(StringIO("\n".join(lines)))
        self.assertEqual(report["status_counts"], {"200": 1, "503": 1})
        self.assertEqual(report["server_error_fraction"], 0.5)
        self.assertEqual(report["cache_counts"], {"hit": 1, "unknown": 1})
        self.assertEqual(report["latency"]["p50"]["upper_bound_ms"], 50)
        self.assertTrue(report["latency"]["p95"]["overflow"])
        self.assertNotIn("PRIVATE", json.dumps(report))

    def test_accepts_uvicorn_info_prefix_without_searching_raw_text(self):
        report = summarize(StringIO("INFO:     " + sample() + "\nanything " + sample()))
        self.assertEqual(report["requests"], 1)
        self.assertEqual(report["invalid_lines"], 1)

    def test_invalid_records_dont_count(self):
        text = "\n".join([sample(True), sample(duration=-1), sample(duration=float("nan")), "[]", "{", '{"event":"other"}', ""])
        report = summarize(StringIO(text))
        self.assertEqual(report["requests"], 0)
        self.assertEqual(report["invalid_lines"], 5)
        self.assertEqual(report["ignored_events"], 1)
        self.assertIsNone(report["server_error_fraction"])

    def test_oversized_record_drained_before_resuming(self):
        report = summarize(StringIO("x" * (2 * MAX_LINE) + "\n" + sample()))
        self.assertEqual(report["invalid_lines"], 1)
        self.assertEqual(report["requests"], 1)
