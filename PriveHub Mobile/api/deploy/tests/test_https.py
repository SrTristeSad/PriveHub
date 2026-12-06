import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from https import validate, render


class HttpsTests(unittest.TestCase):
    def test_validate(self):
        self.assertEqual(validate("API.Example.org", "a@example.org", "8.8.8.8"),
                         ("api.example.org", "a@example.org", "8.8.8.8"))
        for domain, email, ip in [
            ("example.org;include", "a@example.org", "8.8.8.8"),
            ("https://example.org", "a@example.org", "8.8.8.8"),
            ("example.org", "a@example.org\nx", "8.8.8.8"),
            ("example.org", "a@example.org", "127.0.0.1"),
            ("example.org", "a@example.org", "8.8.8.8/24"),
        ]:
            with self.assertRaises(ValueError):
                validate(domain, email, ip)

    def test_no_plain_http_gateway(self):
        config = render("api.example.org", "8.8.8.8")
        self.assertNotIn("proxy_pass", config)
        self.assertNotIn("listen 443", config)
        self.assertIn("acme-challenge", config)

    def test_restricted_tls(self):
        config = render("api.example.org", "8.8.8.8", tls=True)
        for expected in ("listen 443 ssl", "allow 8.8.8.8;", "deny all;",
                         "proxy_pass http://127.0.0.1:8100",
                         "proxy_set_header X-Forwarded-For $remote_addr",
                         "/(?:admin|internal)", "client_max_body_size 100m"):
            self.assertIn(expected, config)
        self.assertNotIn("127.0.0.1:8090", config)
