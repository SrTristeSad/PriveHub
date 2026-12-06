import io
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from update import allowed, extract, compat, COMPAT, DBS


class UpdateTests(unittest.TestCase):
    def test_archive_paths(self):
        self.assertTrue(allowed("services/identity/.env.example"))
        self.assertFalse(allowed("app-user/App.tsx"))
        for name in ("../escape", "/etc/passwd", "services/media/private-storage/x",
                     "services/identity/.env", "manager/.runtime/x", "shared/node_modules/x"):
            with self.assertRaises(ValueError):
                allowed(name)

    def test_extract_rejects_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = root / "bad.tar.gz"
            with tarfile.open(archive, "w:gz") as t:
                m = tarfile.TarInfo("shared/unsafe")
                m.type = tarfile.SYMTYPE
                m.linkname = "/etc/passwd"
                t.addfile(m)
            target = root / "out"
            target.mkdir()
            with self.assertRaises(ValueError):
                extract(archive, target)

    def test_compatible_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            a, b = root / "a", root / "b"
            for folder in (a, b):
                for name in [*COMPAT, *(f"services/{s}/server.mjs" for s in (*DBS, "gateway"))]:
                    p = folder / name
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_text("same")
            compat(a, b)
            (b / COMPAT[0]).write_text("changed")
            with self.assertRaisesRegex(RuntimeError, "Mudança"):
                compat(a, b)
