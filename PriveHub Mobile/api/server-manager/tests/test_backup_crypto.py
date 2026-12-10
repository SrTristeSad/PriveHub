import io
import unittest
from unittest.mock import patch

from backup_crypto import CHUNK, HEADER_SIZE, EncryptedWriter, decrypt, verify, password_bytes

PASSWORD = "senha longa para teste"


class BackupCryptoTests(unittest.TestCase):
    def setUp(self):
        # Fast unit tests for framing; separate test exercises actual KDF.
        self.mock = patch("backup_crypto.key", side_effect=lambda password, salt:
                          __import__("hashlib").sha256(password.encode() + salt).digest())
        self.mock.start()
        self.addCleanup(self.mock.stop)

    def encrypted(self, data):
        out = io.BytesIO()
        w = EncryptedWriter(out, PASSWORD)
        for start in range(0, len(data), 65536):
            w.write(data[start:start + 65536])
        w.finish()
        return out.getvalue()

    def test_roundtrip_multiple_frames(self):
        data = b"x" * (CHUNK + 33)
        encrypted = self.encrypted(data)
        self.assertNotEqual(encrypted, self.encrypted(data))
        self.assertEqual(b"".join(decrypt(io.BytesIO(encrypted), PASSWORD)), data)
        self.assertEqual(verify(io.BytesIO(encrypted), PASSWORD), len(data))

    def test_wrong_password_and_corruption(self):
        encrypted = self.encrypted(b"private")
        altered = bytearray(encrypted)
        altered[HEADER_SIZE + 5] ^= 1
        for data, password in [(encrypted, "wrong password"), (altered, PASSWORD),
                               (encrypted[:-1], PASSWORD), (encrypted + b"x", PASSWORD),
                               (encrypted[:HEADER_SIZE] + b"\xff\xff\xff\xff", PASSWORD)]:
            with self.assertRaises(ValueError):
                verify(io.BytesIO(data), password)

    def test_reordered_frames(self):
        data = b"x" * CHUNK + b"y" * CHUNK
        encrypted = self.encrypted(data)
        size = 4 + CHUNK + 16
        h = HEADER_SIZE
        altered = encrypted[:h] + encrypted[h+size:h+2*size] + encrypted[h:h+size] + encrypted[h+2*size:]
        with self.assertRaises(ValueError):
            verify(io.BytesIO(altered), PASSWORD)

    def test_password_validation(self):
        with self.assertRaises(ValueError):
            password_bytes("short")


class ActualKdfTest(unittest.TestCase):
    def test_real_crypto(self):
        out = io.BytesIO()
        writer = EncryptedWriter(out, PASSWORD)
        writer.write(b"test")
        writer.finish()
        self.assertEqual(verify(io.BytesIO(out.getvalue()), PASSWORD), 4)
