#!/usr/bin/env python3
"""Managed single-node LiveKit for the restricted TEST VPS."""
import fcntl
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import platform
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile

from https import (BASE, WEBROOT, ENV, atomic, validate, state as api_state,
                   preflight, run)

VERSION = "1.13.11"
DIGESTS = {
    "amd64": "1e9ee90ca301e1842b2887fc77cb122759756a9c8aeb4334ee91de3325ec43fb",
    "arm64": "2af6ce091d6b3c79d1677f8ff1bbb91a8007f40b2325c059b52d38383c0830b6",
}
STATE = BASE / "livekit.json"
BIN = BASE / "livekit-server"
CONFIG = BASE / "livekit.yaml"
SITE = Path("/etc/nginx/conf.d/privehub-media.conf")
CERT = Path("/etc/letsencrypt/live/privehub-media")
UNIT = Path("/etc/systemd/system/privehub-livekit.service")
DROPIN = Path("/etc/systemd/system/privehub-realtime.service.d/livekit.conf")
APP = BASE / "api"
NODE = BASE / "node/bin/node"


def settings(domain, server_ip, api):
    if not api:
        raise ValueError("Configure o HTTPS do Gateway primeiro.")
    domain, _, allowed = validate(domain, api["email"], api["address"])
    if domain == api["domain"]:
        raise ValueError("Use um subdomínio diferente para mídia.")
    ip = ipaddress.IPv4Address(server_ip)
    if not ip.is_global:
        raise ValueError("Informe o IPv4 público da VPS.")
    return {"domain": domain, "server_ip": str(ip), "address": allowed}


def yaml_config(key, secret, ip):
    if not re.fullmatch(r"ph_[a-f0-9]{24}", key) or not re.fullmatch(r"[a-f0-9]{64}", secret):
        raise ValueError("Credenciais LiveKit fora do padrão.")
    return f"""port: 7880
bind_addresses:
  - 127.0.0.1
rtc:
  tcp_port: 7881
  udp_port: 7882
  use_external_ip: false
  node_ip: {ip}
room:
  auto_create: false
  empty_timeout: 120
  departure_timeout: 30
  enable_remote_unmute: false
turn:
  enabled: false
keys:
  {key}: "{secret}"
"""


def render(domain, allowed, tls=False):
    http = f"""server {{
    listen 80;
    server_name {domain};
    access_log off;
    location ^~ /.well-known/acme-challenge/ {{
        root {WEBROOT};
        default_type text/plain;
        try_files $uri =404;
    }}
    location / {{ return 404; }}
}}
"""
    if not tls:
        return http
    return http + f"""
limit_conn_zone $binary_remote_addr zone=ph_media_conn:1m;
limit_req_zone $binary_remote_addr zone=ph_media_req:1m rate=10r/s;
map $http_upgrade $ph_media_upgrade {{
    default close;
    websocket upgrade;
}}
server {{
    listen 443 ssl;
    server_name {domain};
    ssl_certificate {CERT}/fullchain.pem;
    ssl_certificate_key {CERT}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_tickets off;
    if ($host != {domain}) {{ return 421; }}
    access_log off;
    # Signal URLs may contain access tokens; do not persist them in nginx error logs.
    error_log /dev/null crit;
    allow 127.0.0.1;
    allow {allowed};
    deny all;
    limit_conn ph_media_conn 40;
    limit_req zone=ph_media_req burst=20 nodelay;
    proxy_http_version 1.1;
    proxy_set_header Host 127.0.0.1:7880;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $ph_media_upgrade;
    proxy_buffering off;
    proxy_read_timeout 120s;
    location = / {{ return 204; }}
    location = /rtc {{ proxy_pass http://127.0.0.1:7880; }}
    location /rtc/ {{ proxy_pass http://127.0.0.1:7880; }}
    location / {{ return 404; }}
}}
"""


def set_site(content):
    old = SITE.read_text() if SITE.exists() else None
    atomic(SITE, content, 0o644)
    try:
        run("nginx", "-t")
        run("systemctl", "reload", "nginx.service")
    except Exception:
        if old is None:
            SITE.unlink(missing_ok=True)
        else:
            atomic(SITE, old, 0o644)
        subprocess.run(["systemctl", "reload", "nginx.service"], env=ENV)
        raise


def sha(path):
    h = hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def install_binary():
    arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(platform.machine())
    if not arch:
        raise RuntimeError("Arquitetura LiveKit não suportada.")
    with tempfile.TemporaryDirectory(dir=BASE) as tmp:
        archive = Path(tmp) / "livekit.tar.gz"
        name = f"livekit_{VERSION}_linux_{arch}.tar.gz"
        url = f"https://github.com/livekit/livekit/releases/download/v{VERSION}/{name}"
        print("Baixando LiveKit " + VERSION + "...", flush=True)
        run("curl", "--proto", "=https", "--proto-redir", "=https", "-fsSL", "--retry", "3",
            "--max-time", "300", "-o", str(archive), url)
        if sha(archive) != DIGESTS[arch]:
            raise RuntimeError("SHA-256 do LiveKit inválido.")
        with tarfile.open(archive, "r:gz") as tar:
            members = [m for m in tar.getmembers() if m.isfile() and Path(m.name).name == "livekit-server"]
            if len(members) != 1 or members[0].size > 256 * 1024 * 1024:
                raise RuntimeError("Executável LiveKit não encontrado.")
            dest = Path(tmp) / "livekit-server"
            with tar.extractfile(members[0]) as src, dest.open("xb") as out:
                shutil.copyfileobj(src, out)
            dest.chmod(0o755)
            os.replace(dest, BIN)


def current():
    if not STATE.exists():
        return None
    value = json.loads(STATE.read_text())
    # Persisted values are validated again before rendering any configuration.
    d, _, a = validate(value["domain"], "admin@example.org", value["address"])
    ip = ipaddress.IPv4Address(value["server_ip"])
    if not ip.is_global:
        raise ValueError("Estado LiveKit inválido.")
    return {"domain": d, "server_ip": str(ip), "address": a}


def ensure_idle():
    result = run("mariadb", "--protocol=socket", "--batch", "--skip-column-names",
                 "-e", "SELECT COUNT(*) FROM privehub_realtime.rooms WHERE status IN ('ACTIVE','INVITED') OR cleanup_pending=1",
                 stdout=subprocess.PIPE, text=True)
    if result.stdout.strip() != "0":
        raise RuntimeError("Encerre lives e chamadas e aguarde limpeza antes de alterar LiveKit.")


def credentials():
    env = {}
    for line in (APP / "services/realtime/.env").read_text().splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            env[k] = v
    if (env.get("REALTIME_MODE") != "TEST" or env.get("LIVEKIT_URL") != "http://127.0.0.1:7880"
            or env.get("LIVEKIT_AUTOCREATE_DISABLED") != "true"):
        raise RuntimeError("Somente Realtime TEST padrão é suportado.")
    return env["LIVEKIT_API_KEY"], env["LIVEKIT_API_SECRET"]


def doctor():
    run("systemctl", "is-active", "--quiet", "privehub-livekit.service")
    run("runuser", "-u", "privehub", "--", "env", "-i", "HOME=/var/lib/privehub",
        "PATH=/usr/bin:/bin", str(NODE), "--env-file=" + str(APP / "services/realtime/.env"),
        str(APP / "manager/doctor-livekit.mjs"))


def guard():
    preflight(require_gateway=False)
    if any(p.is_symlink() for p in (STATE, BIN, CONFIG, SITE, UNIT, DROPIN)):
        raise RuntimeError("Configuração LiveKit inesperada.")


def enable(domain, server_ip):
    guard()
    api = api_state()
    value = settings(domain, server_ip, api)
    domain, ip, allowed = value["domain"], value["server_ip"], value["address"]
    old = current()
    if old and old != value:
        raise RuntimeError("Alteração de domínio ou IP do LiveKit não automatizada nesta versão.")
    if not old and any(p.exists() for p in (BIN, CONFIG, SITE, UNIT, DROPIN, CERT)):
        raise RuntimeError("LiveKit preexistente; não será sobrescrito.")
    if not Path("/etc/nginx/conf.d/privehub-api.conf").is_file():
        raise RuntimeError("Configure HTTPS do Gateway primeiro.")
    run("systemctl", "is-active", "--quiet", "nginx.service")
    # Require a direct IPv4 A record; no CDN or AAAA in this deployment.
    addresses = {x[4][0] for x in socket.getaddrinfo(domain, None, socket.AF_UNSPEC, socket.SOCK_STREAM)}
    if addresses != {ip}:
        raise RuntimeError("DNS deve resolver somente para o IPv4 público informado.")
    key, secret = credentials()
    config = yaml_config(key, secret, ip)
    if not old:
        atomic(STATE, json.dumps(value))
    # Issue certificate before interrupting Realtime.
    if not (CERT / "fullchain.pem").exists():
        set_site(render(domain, allowed))
    run("certbot", "certonly", "--webroot", "-w", str(WEBROOT), "--cert-name", "privehub-media",
        "-d", domain, "--email", api["email"], "--agree-tos", "--non-interactive", "--keep-until-expiring")
    run("systemctl", "stop", "privehub-realtime.service")
    try:
        ensure_idle()
    except Exception:
        run("systemctl", "start", "privehub-realtime.service")
        raise
    try:
        install_binary()
        atomic(CONFIG, config)
        atomic(UNIT, f"""[Unit]
Description=PriveHub LiveKit TEST
ConditionPathExists=!{BASE}/.restore-incomplete
After=network-online.target
Wants=network-online.target
PartOf=privehub.target
[Service]
Type=simple
DynamicUser=true
LoadCredential=livekit.yaml:{CONFIG}
ExecStart={BIN} --config %d/livekit.yaml
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
UMask=0077
[Install]
WantedBy=privehub.target
""", 0o644)
        run("systemctl", "daemon-reload")
        run("systemctl", "enable", "privehub-livekit.service")
        run("systemctl", "restart", "privehub-livekit.service")
        import time
        for _ in range(15):
            try:
                doctor()
                break
            except subprocess.CalledProcessError:
                time.sleep(2)
        else:
            raise RuntimeError("LiveKit não respondeu à consulta autenticada.")
        atomic(DROPIN, "[Unit]\nAfter=privehub-livekit.service\n[Service]\nEnvironment=LIVEKIT_PUBLIC_URL=wss://" + domain + "\n", 0o644)
        run("systemctl", "daemon-reload")
        run("systemctl", "start", "privehub-realtime.service")
        set_site(render(domain, allowed, tls=True))
        run("curl", "-fsS", "--max-time", "10", "--resolve", domain + ":443:127.0.0.1", "https://" + domain + "/")
        print("LiveKit TEST: wss://" + domain + "\nTeste áudio/vídeo em dois dispositivos. HTTPS local não comprova ICE.", flush=True)
    except Exception:
        # Fail closed; retain certificate and state for a retry with identical settings.
        try:
            set_site(render(domain, allowed))
        finally:
            DROPIN.unlink(missing_ok=True)
            run("systemctl", "daemon-reload")
            subprocess.run(["systemctl", "disable", "--now", "privehub-livekit.service"], env=ENV)
            run("systemctl", "restart", "privehub-realtime.service")
        raise


def disable():
    guard()
    value = current()
    if not value:
        raise RuntimeError("LiveKit não configurado.")
    run("systemctl", "stop", "privehub-realtime.service")
    try:
        ensure_idle()
    except Exception:
        run("systemctl", "start", "privehub-realtime.service")
        raise
    try:
        set_site(render(value["domain"], value["address"]))
        DROPIN.unlink(missing_ok=True)
        run("systemctl", "daemon-reload")
        run("systemctl", "disable", "--now", "privehub-livekit.service")
    finally:
        run("systemctl", "start", "privehub-realtime.service")
    print("LiveKit desativado; chamadas e lives indisponíveis. Certificado preservado.", flush=True)


def main():
    os.umask(0o077)
    with open("/run/lock/privehub-install.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if len(sys.argv) == 4 and sys.argv[1] == "enable":
            enable(*sys.argv[2:])
        elif sys.argv[1:] == ["disable"]:
            disable()
        elif sys.argv[1:] == ["status"]:
            guard()
            doctor()
        else:
            raise ValueError("Uso: livekit_setup.py enable DOMINIO IPV4_VPS | status | disable")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("ERRO: " + str(exc), file=sys.stderr, flush=True)
        sys.exit(1)
