"""Package only tracked API files from the reviewed Git commit."""
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
subprocess.run([
    "git", "-C", str(HERE), "archive", "--format=tar.gz",
    "-o", str(HERE / "api.tar.gz"), "HEAD:PriveHub Mobile/api"
], check=True)
