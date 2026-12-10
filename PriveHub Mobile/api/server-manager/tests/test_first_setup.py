import unittest
from unittest.mock import Mock
from first_setup import SetupPlan, execute

PASSWORD = "long password for tests"


class SetupTests(unittest.TestCase):
    def fresh(self, **kwargs):
        return SetupPlan(admin_email="a@example.org", password=PASSWORD, **kwargs)

    def test_private_no_network(self):
        remote = Mock()
        remote.setup_preflight.return_value = "new"
        remote.admin_count.return_value = 0
        progress = Mock()
        execute(remote, "payload", self.fresh(), Mock(), progress)
        remote.install.assert_called_once()
        remote.create_admin.assert_called_once()
        remote.https.assert_not_called()
        remote.livekit.assert_not_called()
        self.assertEqual(progress.call_args.args[-1], "done")

    def test_preserve_existing(self):
        remote = Mock()
        remote.setup_preflight.return_value = "prepared"
        remote.admin_count.return_value = 1
        execute(remote, "payload", self.fresh(), Mock(), Mock())
        remote.install.assert_not_called()
        remote.create_admin.assert_not_called()

    def test_migration(self):
        remote = Mock()
        remote.setup_preflight.return_value = "new"
        execute(remote, "payload", SetupPlan(purpose="migration"), Mock(), Mock())
        remote.admin_count.assert_not_called()
        remote.create_admin.assert_not_called()
        remote.https.assert_not_called()

    def test_fail_stops_following_steps(self):
        remote = Mock()
        remote.setup_preflight.return_value = "partial"
        remote.install.side_effect = RuntimeError("failure")
        progress = Mock()
        with self.assertRaises(RuntimeError):
            execute(remote, "payload", self.fresh(), Mock(), progress)
        self.assertEqual(progress.call_args.args[-1], "failed")
        remote.admin_count.assert_not_called()
        remote.action.assert_not_called()

    def test_network_validation(self):
        with self.assertRaises(ValueError):
            self.fresh(network="https", api_domain="api.example.org",
                       cert_email="a@example.org", allowed_ip="8.8.8.8").validate()
        with self.assertRaises(ValueError):
            SetupPlan(purpose="migration", network="https").validate()
        plan = self.fresh(network="livekit", api_domain="api.example.org",
                          cert_email="a@example.org", allowed_ip="8.8.8.8",
                          media_domain="live.example.org", vps_ip="1.1.1.1", confirmed=True)
        remote = Mock()
        remote.setup_preflight.return_value = "new"
        remote.admin_count.return_value = 0
        execute(remote, "payload", plan, Mock(), Mock())
        names = [x[0] for x in remote.method_calls]
        self.assertLess(names.index("https"), names.index("livekit"))
        self.assertNotIn(PASSWORD, repr(plan))
