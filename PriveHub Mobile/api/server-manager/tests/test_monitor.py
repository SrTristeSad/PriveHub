import unittest
from monitor import parse_metrics

SAMPLE = """cpu  10 0 10 80 0 0 0 0 0 0
cpu  30 0 20 140 10 0 0 0 0 0
MemTotal: 4194304 kB
MemAvailable: 3145728 kB
/dev/vda1 10000 5000 4000 56% /
"""


class MonitorTests(unittest.TestCase):
    def test_snapshot(self):
        d = parse_metrics(SAMPLE)
        self.assertEqual(d["cpu"], 30.0)
        self.assertEqual(d["ram"], 25.0)
        self.assertEqual(d["disk"], 56)
        self.assertEqual(d["disk_free_kib"], 4000)

    def test_bad_response(self):
        for output in ("", SAMPLE.replace("MemAvailable: 3145728", "MemAvailable: 9999999"),
                       SAMPLE.replace("30 0 20", "0 0 0")):
            with self.assertRaises(ValueError):
                parse_metrics(output)
