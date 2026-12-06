import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from livekit_setup import settings, yaml_config, render, DIGESTS


class LiveKitSetupTests(unittest.TestCase):
    def test_settings(self):
        api = {"domain": "api.example.org", "address": "8.8.8.8", "email": "a@example.org"}
        self.assertEqual(settings("live.example.org", "1.1.1.1", api)["address"], "8.8.8.8")
        for d, ip in [("api.example.org", "1.1.1.1"), ("live.example.org", "127.0.0.1"),
                      ("live.example.org;include", "1.1.1.1")]:
            with self.assertRaises(ValueError):
                settings(d, ip, api)

    def test_yaml(self):
        text = yaml_config("ph_" + "a"*24, "b"*64, "1.1.1.1")
        for expected in ("127.0.0.1", "auto_create: false", "tcp_port: 7881",
                         "udp_port: 7882", "node_ip: 1.1.1.1", "enabled: false"):
            self.assertIn(expected, text)
        with self.assertRaises(ValueError):
            yaml_config("invalid", "b"*64, "1.1.1.1")

    def test_proxy(self):
        self.assertNotIn("proxy_pass", render("live.example.org", "8.8.8.8"))
        text = render("live.example.org", "8.8.8.8", True)
        for expected in ("allow 8.8.8.8;", "deny all;", "location = /rtc",
                         "127.0.0.1:7880", "location / { return 404; }"):
            self.assertIn(expected, text)
        self.assertNotIn("location /twirp", text)
        self.assertTrue(all(len(x) == 64 for x in DIGESTS.values()))
