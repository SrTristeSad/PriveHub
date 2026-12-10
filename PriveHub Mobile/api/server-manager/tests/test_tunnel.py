import unittest
from unittest.mock import Mock, patch
from tunnel import AdminTunnel, ADMIN_PORT, _Forwarder


class TunnelTests(unittest.TestCase):
    def test_fixed_loopback(self):
        transport = Mock()
        with patch("tunnel._Forwarder") as server, patch("tunnel.threading.Thread") as thread:
            tunnel = AdminTunnel(transport)
            transport.open_channel.assert_called_once_with("direct-tcpip", ("127.0.0.1", ADMIN_PORT),
                                                           ("127.0.0.1", 0), timeout=8)
            server.assert_called_once_with(transport)
            tunnel.close()
            server.return_value.server_close.assert_called_once()
            thread.return_value.join.assert_called_once()

    def test_port_collision_is_not_ignored(self):
        with patch("tunnel._Forwarder", side_effect=OSError("busy")):
            with self.assertRaisesRegex(RuntimeError, "8090"):
                AdminTunnel(Mock())

    def test_no_remote_forwarding_if_offline(self):
        transport = Mock()
        transport.is_active.return_value = False
        with self.assertRaises(RuntimeError):
            AdminTunnel(transport)
        transport.open_channel.assert_not_called()
