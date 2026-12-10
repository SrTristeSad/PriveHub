import unittest
from remote import validate, root_command, log_command, admin_command, fingerprint, PinnedHost
import paramiko


class RemoteTests(unittest.TestCase):
    def test_validate(self):
        pin = "SHA256:" + "A" * 43
        self.assertEqual(validate("192.0.2.1", "22", "root", pin), 22)
        for host, port, user, value in [
            ("host;ls", 22, "root", pin), ("host", 0, "root", pin),
            ("host", 22, "root;ls", pin), ("host", 22, "root", "bad")
        ]:
            with self.assertRaises(ValueError):
                validate(host, port, user, value)

    def test_pin(self):
        key = paramiko.RSAKey.generate(2048)
        PinnedHost(fingerprint(key)).missing_host_key(None, "test", key)
        with self.assertRaises(paramiko.SSHException):
            PinnedHost("SHA256:" + "A" * 43).missing_host_key(None, "test", key)

    def test_commands(self):
        self.assertEqual(root_command("root", "id -u"), "id -u")
        self.assertEqual(root_command("user", "id -u"), "sudo -n -- id -u")
        self.assertEqual(log_command("identity"), "/usr/local/bin/privehub logs identity")
        with self.assertRaises(ValueError):
            log_command("identity;ls")
        self.assertIn("'a;ls@example.org'", admin_command("a;ls@example.org"))
        with self.assertRaises(ValueError):
            admin_command("invalid")


if __name__ == "__main__":
    unittest.main()
