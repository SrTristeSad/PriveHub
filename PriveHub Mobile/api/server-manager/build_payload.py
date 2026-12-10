"""Package only tracked server files from the reviewed Git commit."""
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
TREE = "HEAD:PriveHub Mobile/api"
REQUIRED = {"services", "shared", "manager", "admin", "deploy", "tests",
            "package.json", "README.md", "install.sh"}
OPTIONAL = {"package-lock.json"}


def main():
    # Tree paths are relative to the repository root, not the desktop folder.
    repo = Path(subprocess.check_output(
        ["git", "-C", str(HERE), "rev-parse", "--show-toplevel"], text=True
    ).strip())
    tracked = set(subprocess.check_output(
        ["git", "-C", str(repo), "ls-tree", "--name-only", TREE], text=True
    ).splitlines())
    if not REQUIRED <= tracked:
        raise RuntimeError("Missing server files: " + ", ".join(sorted(REQUIRED - tracked)))
    subprocess.run([
        "git", "-C", str(repo), "archive", "--format=tar.gz",
        "-o", str(HERE / "api.tar.gz"), TREE,
        *sorted(REQUIRED | (OPTIONAL & tracked))
    ], check=True)


if __name__ == "__main__":
    main()
