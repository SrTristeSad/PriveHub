#!/usr/bin/env python3
"""Code-only update and one retained rollback for the private TEST VPS."""
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time

BASE = Path("/opt/privehub")
APP = BASE / "api"
WORK = BASE / ".updates"
PENDING = WORK / "pending"
PREVIOUS = WORK / "previous"
MARKER = BASE / ".restore-incomplete"
MARK = "privehub-code-update-v1\n"
NODE = BASE / "node/bin/node"
CLI = Path("/usr/local/bin/privehub")
DBS = ("identity", "channels", "subscriptions", "notifications", "content",
       "media", "wallet", "realtime", "messaging")
UNITS = tuple("privehub-" + s + ".service" for s in (*DBS, "gateway", "admin"))
LIVEKIT = "privehub-livekit.service"
DIRS = {"services", "shared", "manager", "admin", "deploy", "tests"}
ROOT_FILES = {"package.json", "package-lock.json", "README.md", "install.sh"}
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root", "LANG": "C"}
EXCLUDES = ["--include=.env.example", "--exclude=.env*", "--exclude=.runtime",
            "--exclude=private-storage", "--exclude=*.log", "--exclude=__pycache__",
            "--exclude=.git", "--exclude=app-user", "--exclude=app-studio"]
COMPAT = [f"services/{s}/{name}" for s in DBS for name in ("schema.sql", "migrate.mjs")]
COMPAT += [f"services/{s}/.env.example" for s in (*DBS, "gateway")]
COMPAT += ["admin/.env.example"]


def say(msg):
    print(msg, flush=True)


def run(*args, **kwargs):
    return subprocess.run(args, check=True, env=ENV, **kwargs)


def active(unit):
    return subprocess.run(["systemctl", "is-active", "--quiet", unit],
                          env=ENV).returncode == 0


def active_units():
    before = [u for u in UNITS if active(u)]
    if len(before) != len(UNITS):
        raise RuntimeError("Inicie todas as APIs e o Admin antes de atualizar.")
    if active(LIVEKIT):
        before.append(LIVEKIT)
    return before


def stop():
    targets = [*UNITS]
    if (Path("/etc/systemd/system") / LIVEKIT).exists():
        targets.append(LIVEKIT)
    run("systemctl", "stop", "privehub.target", *targets)
    if any(active(u) for u in targets):
        raise RuntimeError("Não foi possível parar os serviços.")


def start(before):
    if set(before) not in (set(UNITS), set((*UNITS, LIVEKIT))):
        raise ValueError("Estado anterior inválido.")
    run("systemctl", "reset-failed", *before)
    run("systemctl", "start", "privehub.target", *before)
    for _ in range(20):
        try:
            run(str(CLI), "check", stdout=subprocess.DEVNULL, timeout=30)
            if not all(active(u) for u in before):
                raise RuntimeError("Serviço não ativo.")
            run("curl", "-fsS", "--max-time", "5", "http://127.0.0.1:8090/",
                stdout=subprocess.DEVNULL)
            return
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, RuntimeError):
            time.sleep(2)
    raise RuntimeError("A versão não passou na verificação HTTP.")


def idle():
    query = (
        "SELECT (SELECT COUNT(*) FROM privehub_realtime.rooms "
        "WHERE status IN ('ACTIVE','INVITED') OR cleanup_pending=1) + "
        "(SELECT COUNT(*) FROM privehub_realtime.live_gifts WHERE status='PENDING') + "
        "(SELECT COUNT(*) FROM privehub_wallet.wallet_live_gifts WHERE status='PENDING') + "
        "(SELECT COUNT(*) FROM privehub_wallet.wallet_holds WHERE status='HELD')"
    )
    result = run("mariadb", "--protocol=socket", "--batch", "--skip-column-names",
                 "-e", query, stdout=subprocess.PIPE, text=True)
    if result.stdout.strip() != "0":
        raise RuntimeError("Encerre salas e aguarde reconciliação das operações pendentes.")


def safe_dir(path):
    if path.is_symlink() or (path.exists() and not path.is_dir()):
        raise RuntimeError("Diretório de atualização inválido: " + str(path))


def preflight():
    if os.geteuid() != 0 or not (BASE / ".prepared").is_file():
        raise RuntimeError("Instale o PriveHub primeiro.")
    for p in (BASE, APP, WORK, PENDING, PREVIOUS):
        safe_dir(p)
    if APP.resolve() != APP:
        raise RuntimeError("Instalação fora do padrão.")
    if MARKER.is_symlink() or (MARKER.exists() and MARKER.read_text() != MARK):
        raise RuntimeError("Restauração anterior incompleta; atualização recusada.")
    for unit in UNITS:
        text = (Path("/etc/systemd/system") / unit).read_text()
        if "ConditionPathExists=!/opt/privehub/.restore-incomplete" not in text:
            raise RuntimeError("Instalação antiga sem proteção de inicialização. Use uma VPS nova ou backup/migração.")
    for svc in ("wallet", "realtime"):
        if f"{svc.upper()}_MODE=TEST" not in (APP / "services" / svc / ".env").read_text().splitlines():
            raise RuntimeError("Atualização disponível apenas em TEST.")
    if "MEDIA_ROOT=./private-storage" not in (APP / "services/media/.env").read_text().splitlines():
        raise RuntimeError("Armazenamento personalizado não suportado.")
    WORK.mkdir(mode=0o700, exist_ok=True)
    if WORK.stat().st_uid != 0 or WORK.stat().st_mode & 0o077:
        raise RuntimeError("Diretório de atualização não é privado do root.")


def allowed(name):
    p = PurePosixPath(name)
    if not p.parts or p.is_absolute() or ".." in p.parts or "\\" in name:
        raise ValueError("Caminho inválido no pacote.")
    if p.parts[0] not in DIRS and name not in ROOT_FILES:
        return False
    if any(x in (".runtime", "private-storage", "node_modules", ".git", "__pycache__")
           or (x.startswith(".env") and x != ".env.example") for x in p.parts):
        raise ValueError("Pacote contém dados locais ou dependências não autorizadas.")
    return True


def extract(source, target):
    seen = set()
    with tarfile.open(source, "r:gz") as archive:
        for item in archive:
            name = item.name.rstrip("/")
            if not allowed(name):
                continue
            if name in seen or not (item.isfile() or item.isdir()):
                raise ValueError("Entrada duplicada ou não regular no pacote.")
            seen.add(name)
            path = target.joinpath(*PurePosixPath(name).parts)
            if item.isdir():
                path.mkdir(parents=True, exist_ok=True)
            else:
                if item.size > 32 * 1024 * 1024:
                    raise ValueError("Arquivo de código demasiado grande.")
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(item) as src, path.open("xb") as out:
                    shutil.copyfileobj(src, out)
                path.chmod(0o755 if item.mode & 0o111 else 0o644)
    if not (target / "package.json").is_file() or not (target / "deploy/privehub").is_file():
        raise ValueError("Pacote de API incompleto.")


def compat(source, target):
    for name in COMPAT:
        a, b = source / name, target / name
        if not a.is_file() or not b.is_file() or a.read_bytes() != b.read_bytes():
            raise RuntimeError("Mudança de esquema, migração ou configuração: " + name)
    for svc in (*DBS, "gateway"):
        if not (target / "services" / svc / "server.mjs").is_file():
            raise RuntimeError("Serviço ausente no pacote: " + svc)


def sync(source, target, delete=False):
    # Excluded data and secrets are protected from rsync deletion too.
    args = ["rsync", "-a", *EXCLUDES]
    if delete:
        args.append("--delete")
    run(*args, str(source) + "/", str(target) + "/")


def prepare(source, stage):
    extract(source, stage)
    compat(APP, stage)
    run("chown", "-R", "privehub:privehub", str(stage))
    stage.chmod(0o700)
    cmd = ["runuser", "-u", "privehub", "--", "env", "-i",
           "HOME=/var/lib/privehub", "PATH=/opt/privehub/node/bin:/usr/bin:/bin", str(NODE)]
    say("Preparando dependências e testes sem alterar a API ativa...")
    run(*cmd, "manager/manager.mjs", "install", cwd=stage, timeout=1800)
    run(*cmd, str(BASE / "node/lib/node_modules/npm/bin/npm-cli.js"), "test",
        cwd=stage, timeout=600)
    run("bash", "-n", str(stage / "install.sh"))
    run("bash", "-n", str(stage / "deploy/privehub"))
    run("chown", "-R", "--no-dereference", "root:privehub", str(stage))
    run("chmod", "-R", "g+rX,o-rwx", str(stage))


def marker():
    if not MARKER.exists():
        with MARKER.open("x") as f:
            f.write(MARK)
            f.flush()
            os.fsync(f.fileno())


def deploy(source):
    sync(source, APP, delete=True)
    run("install", "-m", "0755", str(APP / "deploy/privehub"), str(CLI))


def prior():
    value = json.loads((PENDING / "state.json").read_text())
    before = value["units"]
    if not isinstance(before, list) or set(before) not in (set(UNITS), set((*UNITS, LIVEKIT))):
        raise RuntimeError("Registro de recuperação inválido.")
    return before


def recover():
    if not (PENDING / "code/package.json").is_file():
        raise RuntimeError("Cópia anterior ausente; recuperação manual necessária.")
    before = prior()
    marker()
    stop()
    say("Restaurando o código e as dependências anteriores...")
    deploy(PENDING / "code")
    os.sync()
    MARKER.unlink()
    try:
        start(before)
    except Exception:
        marker()
        stop()
        raise
    shutil.rmtree(PENDING)
    say("Versão anterior restaurada. Dados não foram revertidos.")


def transact(candidate):
    if PENDING.exists() or MARKER.exists():
        raise RuntimeError("Atualização anterior interrompida. Use Voltar versão.")
    before = active_units()
    compat(APP, candidate)
    # Snapshot code/dependencies only; databases, media, .env and runtime are excluded.
    PENDING.mkdir(mode=0o700)
    code = PENDING / "code"
    code.mkdir()
    try:
        sync(APP, code)
        state_tmp = PENDING / ".state.tmp"
        state_tmp.write_text(json.dumps({"units": before}))
        state_tmp.rename(PENDING / "state.json")
        say("Pausando serviços para trocar apenas o código...")
        stop()
        idle()
    except Exception:
        # No code mutation yet.
        try:
            start(before)
        finally:
            shutil.rmtree(PENDING)
        raise
    os.sync()
    marker()
    os.sync()
    try:
        deploy(candidate)
        os.sync()
        MARKER.unlink()
        start(before)
    except Exception:
        say("Falha ao atualizar; tentando recuperar a versão anterior.")
        recover()
        raise
    # Preserve the last usable code snapshot; no automatic database rollback.
    if PREVIOUS.exists():
        shutil.rmtree(PREVIOUS)
    PENDING.rename(PREVIOUS)
    say("Atualização concluída. Código anterior mantido para rollback.")


def update(source):
    if PENDING.exists() or MARKER.exists():
        raise RuntimeError("Atualização interrompida; use Voltar versão primeiro.")
    with tempfile.TemporaryDirectory(prefix=".update-stage-", dir=BASE) as name:
        stage = Path(name)
        prepare(source, stage)
        transact(stage)


def rollback():
    if PENDING.exists():
        # A crash before snapshot completion must not cause a partial code deployment.
        if not (PENDING / "state.json").is_file():
            if MARKER.exists():
                raise RuntimeError("Recuperação manual necessária.")
            shutil.rmtree(PENDING)
            say("Preparação interrompida descartada; código não foi alterado.")
            return
        recover()
        return
    if MARKER.exists():
        raise RuntimeError("Marcador sem cópia de recuperação; não inicie serviços.")
    if not (PREVIOUS / "code/package.json").is_file():
        raise RuntimeError("Nenhuma versão anterior disponível.")
    transact(PREVIOUS / "code")


def main():
    os.umask(0o077)
    with open("/run/lock/privehub-install.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        preflight()
        if len(sys.argv) == 3 and sys.argv[1] == "update":
            update(Path(sys.argv[2]))
        elif sys.argv[1:] == ["rollback"]:
            rollback()
        else:
            raise ValueError("Uso: update.py update PACOTE | rollback")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        say("ERRO: " + str(exc))
        if MARKER.exists() and MARKER.read_text() == MARK:
            say("Atualização incompleta; não inicie serviços. Use Voltar versão.")
        sys.exit(1)
