import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backup import DBS, unpack


def make_archive(path, extra=None, bad=False):
    files = {"sql/" + s + ".sql": b"INSERT;" for s in DBS}
    manifest = {"format": 1, "schema": {}, "files": {
        n: {"size": len(v), "sha256": hashlib.sha256(v).hexdigest()} for n, v in files.items()}}
    if bad:
        manifest["files"]["sql/identity.sql"]["sha256"] = "0" * 64
    files["manifest.json"] = json.dumps(manifest).encode()
    if extra:
        files[extra] = b"bad"
    with tarfile.open(path, "w:gz") as tar:
        for name, data in files.items():
            item = tarfile.TarInfo(name)
            item.size = len(data)
            tar.addfile(item, io.BytesIO(data))


class BackupTests(unittest.TestCase):
    def test_manifest_and_path_validation(self):
        for extra, bad in [(None, False), ("../escape", False), ("media/not-a-key", False), (None, True)]:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                archive = root / "backup.tar.gz"
                dest = root / "out"
                dest.mkdir()
                make_archive(archive, extra, bad)
                if extra or bad:
                    with self.assertRaises(ValueError):
                        unpack(archive, dest)
                else:
                    self.assertEqual(unpack(archive, dest)["format"], 1)
                self.assertFalse((root / "escape").exists())
