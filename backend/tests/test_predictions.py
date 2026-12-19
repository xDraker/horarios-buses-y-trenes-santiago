import asyncio
import json
import threading
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import httpx
from backend import main


class PredictionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        p = main.Predictor(max_upstream=2)
        self.addCleanup(p.executor.shutdown, wait=True)
        replace = patch.object(main, "predictor", p)
        replace.start()
        self.addCleanup(replace.stop)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        self.release = threading.Event()
        self.started = threading.Event()
        self.addCleanup(self.release.set)
        self.calls = []
        mock = patch.object(main, "request", side_effect=self.provider)
        self.request = mock.start()
        self.addCleanup(mock.stop)

    def provider(self, path, params, referer=None, *, timeout):
        self.calls.append((path, params.get("codsimt"), params.get("codser"), timeout))
        if path == main.PAGE:
            return "eyJabc.payload.signature", None
        stop = params["codsimt"]
        if stop == "SLOW":
            self.started.set()
            if not self.release.wait(5):
                raise TimeoutError("fixture not released")
        return json.dumps({"servicios": {"item": {"servicio": params["codser"], "horaprediccionbus1": "3 min"}}}), None

    async def lookup(self, stop, service=""):
        return await self.client.get(f"/api/predictions/{stop}", params={"service": service})

    def count(self, path, stop=None):
        return sum(p == path and (stop is None or s == stop) for p, s, _, _ in self.calls)

    async def start_slow(self):
        task = asyncio.create_task(self.lookup("SLOW", "b12"))
        self.assertTrue(await asyncio.to_thread(self.started.wait, 2))
        return task

    async def test_health_and_cors_contract_without_upstream(self):
        allowed = (
            "https://horariosbustrenmetrostgo.runs-on.dev",
            "https://xdraker.github.io",
            "https://horarios-transporte-preview.onrender.com",
            "https://horarios-transporte-preview-pr-96.onrender.com",
        )
        for origin in allowed:
            with self.subTest(origin=origin):
                response = await self.client.get("/health", headers={"Origin": origin})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), {"status": "ok"})
                self.assertEqual(response.headers.get("access-control-allow-origin"), origin)
        other = await self.client.get("/health", headers={"Origin": "https://example.org"})
        self.assertEqual(other.status_code, 200)
        self.assertNotIn("access-control-allow-origin", other.headers)
        self.request.assert_not_called()

    async def test_slow_stop_does_not_block_another_or_health_and_duplicates_share(self):
        slow = await self.start_slow()
        duplicate = asyncio.create_task(self.lookup("slow", "B12"))
        self.assertEqual((await asyncio.wait_for(self.client.get("/health"), 2)).json(), {"status": "ok"})
        other = await asyncio.wait_for(self.lookup("FAST"), 2)
        self.assertEqual(other.status_code, 200)
        self.assertFalse(slow.done())
        self.assertFalse(duplicate.done())
        self.release.set()
        first, second = await asyncio.gather(slow, duplicate)
        self.assertEqual(first.json(), second.json())
        self.assertEqual(first.json()["services"][0]["buses"][0]["eta"], "3 min")
        self.assertEqual(self.count(main.API, "SLOW"), 1)
        self.assertEqual(self.count(main.PAGE), 1)
        await self.lookup("SLOW", "B12")
        self.assertEqual(self.count(main.API, "SLOW"), 1)

    async def test_capacity_does_not_queue_another_fetch(self):
        with patch.object(main.predictor, "max_upstream", 1):
            slow = await self.start_slow()
            self.assertEqual((await self.lookup("FAST")).status_code, 503)
            self.assertEqual(self.count(main.API, "FAST"), 0)
            self.release.set()
            self.assertEqual((await slow).status_code, 200)
            self.assertEqual((await self.lookup("FAST")).status_code, 200)

    async def test_response_deadline_and_late_result_not_cached(self):
        with patch.object(main, "RESPONSE_TIMEOUT", 0.1):
            slow = await self.start_slow()
            future = main.predictor.inflight[("SLOW", "B12")]
            self.assertEqual((await asyncio.wait_for(slow, 2)).status_code, 503)
            self.assertFalse(future.done())
            self.release.set()
            with self.assertRaises(TimeoutError):
                await asyncio.wrap_future(future)
        self.assertEqual((await self.lookup("SLOW", "B12")).status_code, 200)
        self.assertEqual(self.count(main.API, "SLOW"), 2)

    async def test_cache_expiry_lru_and_service_isolation(self):
        with patch.object(main, "CACHE_TTL", 0):
            await self.lookup("FAST", "b1")
        await self.lookup("FAST", "B1")
        await self.lookup("FAST", "b1")
        self.assertEqual(self.count(main.API, "FAST"), 2)
        with patch.object(main, "CACHE_MAX", 2):
            await self.lookup("FAST", "B2")
            await self.lookup("FAST", "B1")
            await self.lookup("FAST", "B3")
            self.assertEqual(list(main.predictor.cache), [("FAST", "B1"), ("FAST", "B3")])

    async def test_auth_retry_once_and_transport_failure_not_cached(self):
        error = lambda code: HTTPError("http://fixture", code, "fixture", None, None)
        page = ("eyJabc.payload.signature", None)
        valid = ('{"servicios":{"item":[]}}', None)
        self.request.side_effect = [page, error(403), page, valid, error(503), valid]
        self.assertEqual((await self.lookup("AUTH")).status_code, 200)
        self.assertEqual((await self.lookup("DOWN")).status_code, 503)
        self.assertEqual((await self.lookup("DOWN")).status_code, 200)
        self.assertEqual(self.request.call_count, 6)
        self.assertTrue(all(0 < call.kwargs["timeout"] <= main.SOCKET_TIMEOUT for call in self.request.call_args_list))

    async def test_token_ttl_and_renewal_identity(self):
        deadline = main.time.monotonic() + 3
        first = main.predictor.get_token("FAST", deadline)
        with patch.object(main, "TOKEN_TTL", 0):
            second = main.predictor.get_token("FAST", deadline)
        self.assertIsNot(first, second)
        self.assertIs(main.predictor.get_token("FAST", deadline, rejected=first), second)
        self.assertEqual(self.count(main.PAGE), 2)

    async def test_rate_limit_does_not_call_provider_or_block_health(self):
        with patch.object(main, "admission", main.Admission(capacity=1, refill_per_second=0)):
            self.assertEqual((await self.lookup("FAST")).status_code, 200)
            r = await self.lookup("NEXT")
            self.assertEqual(r.status_code, 429)
            self.assertEqual(r.headers["retry-after"], "1")
            self.assertEqual(self.count(main.API, "NEXT"), 0)
            self.assertEqual((await self.client.get("/health")).status_code, 200)

    async def test_provider_cooldown_keeps_valid_cache(self):
        self.assertEqual((await self.lookup("FAST")).status_code, 200)
        self.request.side_effect = HTTPError("http://fixture", 429, "fixture", {"Retry-After": "20"}, None)
        self.assertEqual((await self.lookup("NEXT")).status_code, 503)
        calls = self.request.call_count
        self.assertEqual((await self.lookup("FAST")).status_code, 200)
        self.assertEqual((await self.lookup("LAST")).status_code, 503)
        self.assertEqual(self.request.call_count, calls)
        main.predictor.cooldown_until = time.monotonic() - 1
        self.request.side_effect = self.provider
        self.assertEqual((await self.lookup("LAST")).status_code, 200)

    async def test_structured_logs_exclude_request_values_and_health_noise(self):
        with self.assertLogs("uvicorn.error", level="INFO") as logs:
            await self.client.get("/health")
            self.assertEqual((await self.lookup("FAST", "PRIVATE")).status_code, 200)
            self.assertEqual((await self.lookup("INVALIDSTOPLONG")).status_code, 422)
        payloads = [json.loads(record.getMessage()) for record in logs.records]
        self.assertEqual([x["status"] for x in payloads], [200, 422])
        for event in payloads:
            self.assertEqual(set(event), {"event", "status", "duration_ms"})
            self.assertEqual(event["event"], "red_prediction_response")
            self.assertGreaterEqual(event["duration_ms"], 0)
