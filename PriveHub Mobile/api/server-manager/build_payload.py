"""Package only tracked server files from the reviewed Git commit."""
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
TREE = "HEAD:PriveHub Mobile/api"
# The desktop manager lives inside api/ but is not part of the VPS payload.
REQUIRED = {"services", "shared", "manager", "admin", "deploy", "tests",
            "package.json", "README.md", "install.sh"}
OPTIONAL = {"package-lock.json"}
tracked = set(subprocess.check_output(
    ["git", "-C", str(HERE), "ls-tree", "--name-only", TREE], text=True
).splitlines())
if not REQUIRED <= tracked:
    raise RuntimeError("Missing server files: " + ", ".join(sorted(REQUIRED - tracked)))
subprocess.run([
    "git", "-C", str(HERE), "archive", "--format=tar.gz",
    "-o", str(HERE / "api.tar.gz"), TREE,
    *sorted(REQUIRED | (OPTIONAL & tracked))
], check=True)
