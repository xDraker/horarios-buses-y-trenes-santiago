from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import main


class HTTPContractTests(TestCase):
    def test_health(self):
        self.assertEqual(TestClient(main.app).get("/health").json(), {"status": "ok"})

    def test_invalid_query_does_not_contact_provider(self):
        with patch.object(main, "request") as request:
            self.assertEqual(TestClient(main.app).get("/api/predictions/PA1?service=bad!").status_code, 422)
            request.assert_not_called()
