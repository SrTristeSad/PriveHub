"""SSH transport. No arbitrary commands are exposed to the graphical interface."""
import base64
import hashlib
import os
import re
import shlex
import time
import tarfile
from contextlib import contextmanager
from pathlib import Path

import paramiko
from monitor import COMMAND, parse_metrics
from first_setup import PREFLIGHT
from backup_crypto import EncryptedWriter, decrypt, verify
from tunnel import AdminTunnel, ADMIN_URL

ACTIONS = {
    "status": "/usr/local/bin/privehub check",
    "start": "/usr/local/bin/privehub start",
    "stop": "/usr/local/bin/privehub stop",
    "restart": "/usr/local/bin/privehub restart",
    "doctor": "/usr/local/bin/privehub doctor",
}
SERVICES = ("gateway", "identity", "channels", "content", "media",
            "subscriptions", "wallet", "realtime", "notifications", "messaging", "admin")


def fingerprint(key):
    return "SHA256:" + base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip("=")


def validate(host, port, user, pin):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.:\-]{0,252}", host):
        raise ValueError("Endereço IP ou nome DNS inválido.")
    if not 1 <= int(port) <= 65535:
        raise ValueError("Porta SSH inválida.")
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_.-]{0,63}", user):
        raise ValueError("Usuário SSH inválido.")
    if not re.fullmatch(r"SHA256:[A-Za-z0-9+/]{43}", pin):
        raise ValueError("Informe a impressão digital SHA256 da chave SSH da VPS.")
    return int(port)


class PinnedHost(paramiko.MissingHostKeyPolicy):
    def __init__(self, expected):
        self.expected = expected

    def missing_host_key(self, client, hostname, key):
        if fingerprint(key) != self.expected:
            raise paramiko.SSHException("A chave SSH da VPS não corresponde à impressão digital informada. Conexão recusada.")


def root_command(user, command):
    return command if user == "root" else "sudo -n -- " + command


def log_command(service):
    if service not in SERVICES:
        raise ValueError("Serviço desconhecido.")
    return "/usr/local/bin/privehub logs " + service


def admin_command(email):
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("E-mail inválido.")
    return (
        "/usr/sbin/runuser -u privehub -- /usr/bin/env -i "
        "HOME=/var/lib/privehub PATH=/opt/privehub/node/bin:/usr/bin:/bin "
        "/bin/bash -c " + shlex.quote(
            'test ! -e /opt/privehub/.restore-incomplete && '
            'cd /opt/privehub/api/services/identity && '
            'exec /opt/privehub/node/bin/node --env-file=.env create-admin.mjs "$1" Administrador'
        ) + " bash " + shlex.quote(email)
    )


class Remote:
    def __init__(self):
        self.client = None
        self.user = None
        self.tunnel = None

    def connect(self, host, port, user, pin, password=None, key=None, passphrase=None):
        port = validate(host, port, user, pin)
        self.close()
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(PinnedHost(pin))
        try:
            client.connect(host, port=port, username=user,
                           password=password, key_filename=key, passphrase=passphrase,
                           allow_agent=False, look_for_keys=False,
                           timeout=15, banner_timeout=15, auth_timeout=20)
            client.get_transport().set_keepalive(20)
            self.client, self.user = client, user
            result = []
            self.run("/usr/bin/id -u", result.append, elevated=True, timeout=20)
            if "".join(result).strip() != "0":
                raise RuntimeError("A conexão exige root ou sudo sem senha.")
        except Exception:
            client.close()
            self.client = self.user = None
            raise

    def close(self):
        self.close_admin()
        if self.client:
            self.client.close()
        self.client = self.user = None

    def run(self, command, emit, *, elevated=False, timeout=180, data=None):
        if not self.client:
            raise RuntimeError("Conecte-se à VPS primeiro.")
        transport = self.client.get_transport()
        if not transport or not transport.is_active():
            raise RuntimeError("Conexão SSH encerrada. Reconecte.")
        channel = transport.open_session(timeout=15)
        try:
            channel.set_combine_stderr(True)
            channel.exec_command(root_command(self.user, command) if elevated else command)
            if data is not None:
                channel.sendall(data)
            channel.shutdown_write()
            deadline = time.monotonic() + timeout
            import codecs
            decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
            while True:
                if channel.recv_ready():
                    emit(decoder.decode(channel.recv(32768)))
                elif channel.exit_status_ready():
                    break
                elif time.monotonic() > deadline:
                    raise TimeoutError("Tempo limite de comunicação. Confira o estado da VPS antes de repetir.")
                else:
                    time.sleep(0.05)
                if time.monotonic() > deadline:
                    raise TimeoutError("Tempo limite de comunicação. Confira o estado da VPS antes de repetir.")
            emit(decoder.decode(b"", final=True))
            code = channel.recv_exit_status()
            if code != 0:
                raise RuntimeError(f"Operação retornou código {code}. Consulte a saída; sudo sem senha é necessário para usuários não root.")
        finally:
            channel.close()

    def setup_preflight(self):
        result = []
        self.run("/bin/bash -c " + shlex.quote(PREFLIGHT), result.append,
                 elevated=True, timeout=30)
        mode = "".join(result).strip()
        if mode not in ("new", "partial", "prepared"):
            raise RuntimeError("Resposta de pré-verificação inesperada.")
        return mode

    def admin_count(self):
        result = []
        query = "SELECT COUNT(*) FROM privehub_identity.accounts WHERE role='ADMIN'"
        self.run("/usr/bin/mariadb --protocol=socket --batch --skip-column-names -e " + shlex.quote(query),
                 result.append, elevated=True, timeout=30)
        value = "".join(result).strip()
        if not re.fullmatch(r"[0-9]+", value):
            raise RuntimeError("Não foi possível verificar administradores.")
        return int(value)

    def metrics(self):
        output = []
        self.run(COMMAND, output.append, timeout=15)
        return parse_metrics("".join(output))

    def open_admin(self):
        if not self.client:
            raise RuntimeError("Conecte-se à VPS primeiro.")
        self.close_admin()
        self.tunnel = AdminTunnel(self.client.get_transport())
        return ADMIN_URL

    def close_admin(self):
        if self.tunnel:
            self.tunnel.close()
            self.tunnel = None

    def action(self, name, emit):
        self.run(ACTIONS[name], emit, elevated=True, timeout=180)

    def logs(self, service, emit):
        self.run(log_command(service), emit, elevated=True)

    def create_admin(self, email, password, emit):
        if not 12 <= len(password.encode("utf-8")) <= 128 or any(c in password for c in "\r\n\0"):
            raise ValueError("A senha deve ter de 12 a 128 bytes, sem quebras de linha.")
        self.run(admin_command(email), emit, elevated=True, data=(password + "\n").encode("utf-8"))

    @contextmanager
    def maintenance_stage(self, payload, emit, helper_name="backup.py"):
        # Ship the reviewed helper even to a v0.22 origin; no API code update required.
        if helper_name not in ("backup.py", "https.py", "livekit_setup.py", "update.py"):
            raise ValueError("Helper inválido.")
        with tarfile.open(payload, "r:gz") as archive:
            member = archive.getmember("deploy/" + helper_name)
            if not member.isfile() or member.size > 256 * 1024:
                raise ValueError("Pacote do gerenciador inválido.")
            helper = archive.extractfile(member).read()
            companion = None
            if helper_name == "livekit_setup.py":
                part = archive.getmember("deploy/https.py")
                if not part.isfile() or part.size > 256 * 1024:
                    raise ValueError("Pacote HTTPS inválido.")
                companion = archive.extractfile(part).read()
        out = []
        self.run("mktemp -d /tmp/privehub.XXXXXXXX", out.append)
        stage = "".join(out).strip()
        if not re.fullmatch(r"/tmp/privehub\.[A-Za-z0-9]{8}", stage):
            raise RuntimeError("Diretório temporário inesperado.")
        try:
            with self.client.open_sftp() as sftp:
                with sftp.file(stage + "/" + helper_name, "wb") as dst:
                    dst.write(helper)
                if companion is not None:
                    with sftp.file(stage + "/https.py", "wb") as dst:
                        dst.write(companion)
            yield stage
        finally:
            try:
                self.run("/bin/rm -rf -- " + shlex.quote(stage), lambda _: None, timeout=30)
            except Exception:
                emit("\nNão foi possível limpar arquivos temporários privados na VPS.\n")

    def https(self, payload, domain, email, address, emit):
        with self.maintenance_stage(payload, emit, "https.py") as stage:
            cmd = "/usr/bin/python3 " + shlex.quote(stage + "/https.py") + " enable " + " ".join(
                shlex.quote(x) for x in (domain, email, address))
            self.run(cmd, emit, elevated=True, timeout=1800)

    def disable_https(self, payload, emit):
        with self.maintenance_stage(payload, emit, "https.py") as stage:
            self.run("/usr/bin/python3 " + shlex.quote(stage + "/https.py") + " disable",
                     emit, elevated=True, timeout=120)

    def livekit(self, payload, action, emit, domain=None, server_ip=None):
        if action not in ("enable", "disable", "status"):
            raise ValueError("Operação LiveKit inválida.")
        with self.maintenance_stage(payload, emit, "livekit_setup.py") as stage:
            cmd = "/usr/bin/python3 " + shlex.quote(stage + "/livekit_setup.py") + " " + action
            if action == "enable":
                cmd += " " + shlex.quote(domain) + " " + shlex.quote(server_ip)
            self.run(cmd, emit, elevated=True, timeout=1800 if action == "enable" else 120)

    def update(self, payload, emit):
        with self.maintenance_stage(payload, emit, "update.py") as stage:
            emit("Enviando a versão incluída neste aplicativo...\n")
            with self.client.open_sftp() as sftp:
                sftp.put(str(payload), stage + "/api.tar.gz", confirm=True)
            cmd = "/usr/bin/python3 " + shlex.quote(stage + "/update.py") + " update " + shlex.quote(stage + "/api.tar.gz")
            self.run(cmd, emit, elevated=True, timeout=3600)

    def rollback(self, payload, emit):
        with self.maintenance_stage(payload, emit, "update.py") as stage:
            self.run("/usr/bin/python3 " + shlex.quote(stage + "/update.py") + " rollback",
                     emit, elevated=True, timeout=1200)

    def backup(self, payload, destination, emit, password):
        destination = Path(destination)
        with self.maintenance_stage(payload, emit) as stage:
            transport = self.client.get_transport()
            channel = transport.open_session(timeout=15)
            created = False
            try:
                # stderr is progress; stdout is the binary archive, never shown as text.
                with open(destination, "xb", opener=lambda path, flags: os.open(path, flags, 0o600)) as out:
                    created = True
                    writer = EncryptedWriter(out, password)
                    command = "/usr/bin/python3 " + shlex.quote(stage + "/backup.py") + " backup"
                    channel.exec_command(root_command(self.user, command))
                    channel.shutdown_write()
                    deadline = time.monotonic() + 6 * 3600
                    transferred = 0
                    while True:
                        ready = channel.recv_ready() or channel.recv_stderr_ready()
                        if channel.recv_ready():
                            data = channel.recv(65536)
                            writer.write(data)
                            transferred += len(data)
                        if channel.recv_stderr_ready():
                            emit(channel.recv_stderr(32768).decode("utf-8", "replace"))
                        if not ready and channel.exit_status_ready():
                            break
                        if time.monotonic() > deadline:
                            raise TimeoutError("Backup excedeu o limite de comunicação.")
                        if not ready:
                            time.sleep(0.05)
                    if channel.recv_exit_status() != 0 or transferred == 0:
                        raise RuntimeError("Backup não concluído; confira a VPS.")
                    writer.finish()
                    os.fsync(out.fileno())
                emit(f"\nBackup criptografado salvo: {transferred / (1024**2):.1f} MiB de dados.\n")
            except Exception:
                if created:
                    destination.unlink(missing_ok=True)
                raise
            finally:
                channel.close()

    def restore(self, payload, source, emit, password=None):
        # Verify the complete encrypted container before sending any plaintext.
        # Reauthenticate every frame on the second pass; never import a partial upload.
        with open(source, "rb") as local:
            if password is not None:
                emit("Verificando senha e integridade do backup no computador...\n")
                expected = verify(local, password)
                local.seek(0)
            with self.maintenance_stage(payload, emit) as stage:
                emit("Enviando backup à VPS de destino por SSH...\n")
                with self.client.open_sftp() as sftp:
                    remote_path = stage + "/restore.tar.gz"
                    if password is None:
                        sftp.putfo(local, remote_path, confirm=True)
                    else:
                        total = 0
                        with sftp.file(remote_path, "wb") as dst:
                            for chunk in decrypt(local, password):
                                dst.write(chunk)
                                total += len(chunk)
                        if total != expected or sftp.stat(remote_path).st_size != expected:
                            raise RuntimeError("Transferência incompleta. Restauração não iniciada.")
                    sftp.chmod(remote_path, 0o600)
                cmd = "/usr/bin/python3 " + shlex.quote(stage + "/backup.py") + " restore " + shlex.quote(stage + "/restore.tar.gz")
                self.run(cmd, emit, elevated=True, timeout=6 * 3600)
                self.action("status", emit)

    def install(self, payload, emit):
        payload = Path(payload)
        if not payload.is_file():
            raise FileNotFoundError("Pacote da API ausente. Use o executável distribuído ou gere o pacote de desenvolvimento.")
        out = []
        self.run("mktemp -d /tmp/privehub.XXXXXXXX", out.append)
        stage = "".join(out).strip()
        if not re.fullmatch(r"/tmp/privehub\.[A-Za-z0-9]{8}", stage):
            raise RuntimeError("Diretório temporário inesperado.")
        quoted = shlex.quote(stage)
        try:
            emit("Enviando pacote da API...\n")
            with self.client.open_sftp() as sftp:
                sftp.put(str(payload), stage + "/api.tar.gz", confirm=True)
            self.run("tar -xzf " + quoted + "/api.tar.gz -C " + quoted, emit, timeout=120)
            emit("Iniciando instalação privada na VPS...\n")
            self.run("/bin/bash " + quoted + "/install.sh", emit, elevated=True, timeout=3600)
        finally:
            try:
                self.run("/bin/rm -rf -- " + quoted, lambda _: None, timeout=30)
            except Exception:
                emit("\nNão foi possível limpar o pacote temporário; confira a VPS.\n")
