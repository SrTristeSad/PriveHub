#!/usr/bin/env python3
"""Cold, data-only backup/restore for the standard private TEST installation."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

BASE = Path("/opt/privehub")
APP = BASE / "api"
STORAGE = APP / "services/media/private-storage"
MARKER = BASE / ".restore-incomplete"
DBS = ("identity", "channels", "content", "media", "subscriptions", "wallet",
       "realtime", "notifications", "messaging")
UNITS = ["privehub-" + x + ".service" for x in (*DBS, "gateway", "admin")]
MEDIA = re.compile(r"media/[a-f0-9]{64}\Z")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C", "HOME": "/root"}
FORMAT = 1


def run(args, **kwargs):
    return subprocess.run(args, env=ENV, check=True, **kwargs)


def say(message):
    print(message, file=sys.stderr, flush=True)


def sql(query):
    return run(["mariadb", "--protocol=socket", "--batch", "--skip-column-names",
                "-e", query], stdout=subprocess.PIPE, text=True).stdout.strip()


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def config(service):
    values = {}
    for line in (APP / "services" / service / ".env").read_text().splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            values[k] = v
    return values


def preflight():
    if os.geteuid() != 0 or not (BASE / ".prepared").is_file():
        raise RuntimeError("Instalação padrão do PriveHub necessária.")
    if MARKER.exists():
        raise RuntimeError("Restauração anterior incompleta. Não inicie os serviços.")
    if STORAGE.resolve() != STORAGE or not STORAGE.is_dir():
        raise RuntimeError("Armazenamento privado fora do padrão.")
    for service in DBS:
        c = config(service)
        expected = {"DB_HOST": "127.0.0.1", "DB_PORT": "3306",
                    "DB_NAME": "privehub_" + service, "DB_USER": "privehub_" + service}
        if any(c.get(k) != v for k, v in expected.items()) or not re.fullmatch(r"[a-f0-9]{64}", c.get("DB_PASSWORD", "")):
            raise RuntimeError("Banco personalizado não suportado: " + service)
    if (config("media").get("MEDIA_ROOT") != "./private-storage"
            or config("wallet").get("WALLET_MODE") != "TEST"
            or config("realtime").get("REALTIME_MODE") != "TEST"):
        raise RuntimeError("Somente instalação privada TEST padrão.")
    schema = {}
    for service in DBS:
        path = APP / "services" / service / "schema.sql"
        expected_tables = set(re.findall(r"CREATE TABLE IF NOT EXISTS\s+([a-z_]+)\s*\(", path.read_text()))
        tables = set(sql("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='privehub_"
                         + service + "' AND TABLE_TYPE='BASE TABLE'").splitlines())
        if not expected_tables or tables != expected_tables:
            raise RuntimeError("Tabelas fora do padrão: " + service)
        schema[service] = digest(path)
    return schema


def active_units():
    return [unit for unit in UNITS if subprocess.run(
        ["systemctl", "is-active", "--quiet", unit], env=ENV).returncode == 0]


def stop():
    run(["systemctl", "stop", "privehub.target", *UNITS], stdout=sys.stderr)
    if active_units():
        raise RuntimeError("Não foi possível parar todos os serviços.")


def quiescent():
    if sql("SELECT COUNT(*) FROM privehub_realtime.rooms WHERE status IN ('ACTIVE','INVITED') OR cleanup_pending=1") != "0":
        raise RuntimeError("Encerre lives/chamadas e aguarde a limpeza antes do backup.")
    if sql("SELECT COUNT(*) FROM privehub_realtime.live_gifts WHERE status='PENDING'") != "0":
        raise RuntimeError("Aguarde a reconciliação dos presentes antes do backup.")
    if sql("SELECT COUNT(*) FROM privehub_wallet.wallet_holds WHERE status='HELD'") != "0":
        raise RuntimeError("Existem reservas financeiras abertas. Resolva antes do backup.")


def media_paths():
    paths = sorted(STORAGE.iterdir())
    for p in paths:
        if not MEDIA.fullmatch("media/" + p.name) or p.is_symlink() or not p.is_file():
            raise RuntimeError("Arquivo de mídia fora do padrão.")
    return paths


def backup(schema):
    before = active_units()
    if before and set(before) != set(UNITS):
        raise RuntimeError("Inicie ou pare todos os serviços antes do backup.")
    with tempfile.TemporaryDirectory(prefix="privehub-backup-", dir=BASE) as tmp:
        root = Path(tmp)
        try:
            say("Pausando APIs para obter uma cópia consistente...")
            stop()
            quiescent()
            (root / "sql").mkdir()
            for service in DBS:
                db = "privehub_" + service
                say("Exportando banco " + service)
                args = ["mariadb-dump", "--protocol=socket", "--single-transaction",
                        "--skip-lock-tables", "--no-create-info", "--skip-triggers",
                        "--skip-add-locks", "--skip-disable-keys", "--complete-insert",
                        "--hex-blob", "--skip-comments"]
                # Force reauthentication in the destination; transient rate limits are not portable.
                if service == "identity":
                    args += ["--ignore-table=" + db + ".sessions", "--ignore-table=" + db + ".rate_limits"]
                with (root / "sql" / (service + ".sql")).open("wb") as out:
                    run(args + [db], stdout=out)
            payload = [(p, "sql/" + p.name) for p in sorted((root / "sql").iterdir())]
            payload += [(p, "media/" + p.name) for p in media_paths()]
            manifest = {"format": FORMAT, "schema": schema,
                        "files": {name: {"size": p.stat().st_size, "sha256": digest(p)}
                                  for p, name in payload}}
            (root / "manifest.json").write_text(json.dumps(manifest, sort_keys=True), encoding="utf-8")
            say("Compactando e transferindo os dados; mantenha a conexão aberta.")
            with tarfile.open(fileobj=sys.stdout.buffer, mode="w|gz") as archive:
                archive.add(root / "manifest.json", arcname="manifest.json", recursive=False)
                for p, name in payload:
                    archive.add(p, arcname=name, recursive=False)
            sys.stdout.buffer.flush()
        finally:
            if before:
                say("Reiniciando os serviços da origem...")
                run(["systemctl", "start", "privehub.target", *UNITS], stdout=sys.stderr)


def allowed(name):
    return name == "manifest.json" or name in {"sql/" + s + ".sql" for s in DBS} or bool(MEDIA.fullmatch(name))


def unpack(source, root):
    """Never use extractall: only fixed, regular files with verified digests."""
    seen = set()
    with tarfile.open(source, mode="r|gz") as archive:
        for member in archive:
            name = member.name
            if not allowed(name) or not member.isfile() or name in seen or member.size < 0:
                raise ValueError("Entrada inválida ou repetida no backup.")
            seen.add(name)
            if name == "manifest.json" and member.size > 16 * 1024 * 1024:
                raise ValueError("Manifesto demasiado grande.")
            if member.size > shutil.disk_usage(root).free:
                raise ValueError("Espaço insuficiente para restaurar o backup.")
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as src, target.open("xb") as out:
                shutil.copyfileobj(src, out, 1024 * 1024)
    if "manifest.json" not in seen:
        raise ValueError("Manifesto ausente.")
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("format") != FORMAT or not isinstance(manifest.get("files"), dict):
        raise ValueError("Formato de backup incompatível.")
    names = set(manifest["files"])
    if names != seen - {"manifest.json"} or not {"sql/" + s + ".sql" for s in DBS} <= names:
        raise ValueError("Backup incompleto.")
    for name in names:
        p = root / name
        if manifest["files"][name] != {"size": p.stat().st_size, "sha256": digest(p)}:
            raise ValueError("Integridade do backup inválida: " + name)
    return manifest


def empty_target():
    if any(STORAGE.iterdir()):
        raise RuntimeError("Destino contém mídia. Restauração bloqueada.")
    for service in DBS:
        db = "privehub_" + service
        tables = sql("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='" + db
                     + "' AND TABLE_TYPE='BASE TABLE'").splitlines()
        for table in tables:
            if not re.fullmatch(r"[a-z_]+", table):
                raise RuntimeError("Tabela inesperada.")
            # Startup may create transient housekeeping records; never overwrite real data.
            if sql("SELECT EXISTS(SELECT 1 FROM " + db + "." + table + " LIMIT 1)") != "0":
                raise RuntimeError("Destino não vazio: " + service + "/" + table)


def restore(schema, source):
    # The new installer/CLI recognize the persistent failure marker.
    if (not (APP / "deploy/backup.py").is_file()
            or ".restore-incomplete" not in Path("/usr/local/bin/privehub").read_text()
            or any("ConditionPathExists=!/opt/privehub/.restore-incomplete" not in
                   (Path("/etc/systemd/system") / unit).read_text() for unit in UNITS)):
        raise RuntimeError("Restaure somente numa instalação nova com suporte ao backup v0.3.")
    with tempfile.TemporaryDirectory(prefix="privehub-restore-", dir=BASE) as tmp:
        root = Path(tmp)
        say("Verificando integridade e versão do backup...")
        manifest = unpack(source, root)
        if manifest.get("schema") != schema:
            raise RuntimeError("Schemas diferentes. Instale a mesma versão da API.")
        before = active_units()
        if before and set(before) != set(UNITS):
            raise RuntimeError("Inicie ou pare todos os serviços antes de restaurar.")
        stop()
        try:
            empty_target()
        except Exception:
            if before:
                run(["systemctl", "start", "privehub.target", *UNITS], stdout=sys.stderr)
            raise
        # Do not let an incomplete restore boot automatically.
        MARKER.touch(exist_ok=False)
        run(["systemctl", "disable", "privehub.target"], stdout=sys.stderr)
        for service in DBS:
            say("Importando banco " + service)
            c = config(service)
            # Use the target's existing restricted SQL account, not root.
            env = dict(ENV, MYSQL_PWD=c["DB_PASSWORD"])
            with (root / "sql" / (service + ".sql")).open("rb") as src:
                subprocess.run(["mariadb", "--binary-mode", "--local-infile=0",
                                "--protocol=tcp", "-h", "127.0.0.1", "-u", c["DB_USER"],
                                c["DB_NAME"]], env=env, stdin=src, stdout=sys.stderr, check=True)
        for p in sorted((root / "media").iterdir()) if (root / "media").exists() else []:
            destination = STORAGE / p.name
            with p.open("rb") as src, destination.open("xb") as out:
                shutil.copyfileobj(src, out, 1024 * 1024)
            os.chmod(destination, 0o600)
            shutil.chown(destination, user="privehub", group="privehub")
        # No old credentials/config copied; app accounts and password hashes remain intact.
        MARKER.unlink()
        run(["systemctl", "enable", "--now", "privehub.target"], stdout=sys.stderr)
        run(["systemctl", "start", *UNITS], stdout=sys.stderr)
        say("Dados restaurados. Verifique o status e faça login novamente.")


def main():
    os.umask(0o077)
    if len(sys.argv) not in (2, 3):
        raise ValueError("Uso: backup.py backup | restore ARQUIVO")
    with open("/run/lock/privehub-install.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        schema = preflight()
        if sys.argv[1:] == ["backup"]:
            backup(schema)
        elif sys.argv[1] == "restore" and len(sys.argv) == 3:
            restore(schema, Path(sys.argv[2]))
        else:
            raise ValueError("Operação inválida.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        say("ERRO: " + str(exc))
        if MARKER.exists():
            say("Restauração incompleta: mantenha a VPS desligada para o PriveHub; use outro destino limpo ou recupere com assistência.")
        sys.exit(1)
