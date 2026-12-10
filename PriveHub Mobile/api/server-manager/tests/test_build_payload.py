"""Regression tests for building the VPS payload from the nested desktop folder."""
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "build_payload.py"


class PayloadTests(unittest.TestCase):
    def test_nested_build_only_packages_committed_server_files(self):
        with tempfile.TemporaryDirectory(prefix="privehub build ") as tmp:
            root = Path(tmp)
            api = root / "PriveHub Mobile" / "api"
            desktop = api / "server-manager"
            desktop.mkdir(parents=True)
            shutil.copyfile(SCRIPT, desktop / SCRIPT.name)

            def git(*args):
                subprocess.run(["git", "-C", str(root), *args], check=True,
                               capture_output=True, text=True)

            git("init", "-q")
            for name in ("services", "shared", "manager", "admin", "deploy", "tests"):
                folder = api / name
                folder.mkdir()
                (folder / "tracked.txt").write_text(name, encoding="utf-8")
            for name in ("package.json", "package-lock.json", "README.md", "install.sh"):
                (api / name).write_text(name, encoding="utf-8")
            mobile = api.parent / "mobile"
            mobile.mkdir()
            (mobile / "App.tsx").write_text("mobile", encoding="utf-8")
            git("add", ".")
            git("-c", "user.name=Payload Test", "-c", "user.email=test@example.invalid",
                "commit", "-qm", "fixture")
            (api / "services" / ".env").write_text("SECRET=test", encoding="utf-8")
            (api / "services" / "tracked.txt").write_text("uncommitted", encoding="utf-8")

            subprocess.run([sys.executable, SCRIPT.name], cwd=desktop, check=True,
                           capture_output=True, text=True)
            with tarfile.open(desktop / "api.tar.gz", "r:gz") as archive:
                files = {item.name for item in archive if item.isfile()}
                expected = {f"{name}/tracked.txt" for name in
                            ("services", "shared", "manager", "admin", "deploy", "tests")}
                expected.update(("package.json", "package-lock.json", "README.md", "install.sh"))
                self.assertEqual(files, expected)
                self.assertEqual(archive.extractfile("services/tracked.txt").read(), b"services")


if __name__ == "__main__":
    unittest.main()
