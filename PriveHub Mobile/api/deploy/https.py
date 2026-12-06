#!/usr/bin/env python3
"""Restricted HTTPS access to the TEST Gateway on a dedicated single VPS."""
import fcntl
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile

BASE = Path("/opt/privehub")
STATE = BASE / "https.json"
SITE = Path("/etc/nginx/conf.d/privehub-api.conf")
WEBROOT = Path("/var/www/privehub-acme")
CERT = Path("/etc/letsencrypt/live/privehub-api")
DROPIN = Path("/etc/systemd/system/privehub-gateway.service.d/https.conf")
HOOK = Path("/etc/letsencrypt/renewal-hooks/deploy/privehub-nginx")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root", "LANG": "C",
       "DEBIAN_FRONTEND": "noninteractive"}


def validate(domain, email, address):
    domain = domain.lower()
    if not 3 <= len(domain) <= 253 or not re.fullmatch(
        r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?", domain
    ):
        raise ValueError("Informe um domínio DNS completo, sem https:// ou caminho.")
    if len(email) > 254 or not re.fullmatch(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,63}", email):
        raise ValueError("E-mail inválido.")
    ip = ipaddress.IPv4Address(address)
    if not ip.is_global:
        raise ValueError("Informe o IPv4 público autorizado para os testes.")
    return domain, email, str(ip)


def run(*args, **kwargs):
    return subprocess.run(args, env=ENV, check=True, **kwargs)


def render(domain, address, tls=False):
    # Public port 80 only serves the ACME challenge. No plain HTTP API.
    http = f"""server {{
    listen 80;
    server_name {domain};
    access_log off;
    location ^~ /.well-known/acme-challenge/ {{
        root {WEBROOT};
        default_type text/plain;
        try_files $uri =404;
    }}
    location / {{ return {'308 https://' + domain + '$request_uri' if tls else '404'}; }}
}}
"""
    if not tls:
        return http
    # Rate zones use the actual peer IP, not a caller-provided forwarded header.
    return http + f"""
limit_req_zone $binary_remote_addr zone=ph_requests:1m rate=15r/s;
limit_conn_zone $binary_remote_addr zone=ph_connections:1m;
map $http_upgrade $ph_connection {{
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
    error_log /var/log/nginx/privehub-error.log warn;
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options nosniff always;
    allow 127.0.0.1;
    allow {address};
    deny all;
    limit_req zone=ph_requests burst=30 nodelay;
    limit_req_status 429;
    limit_conn ph_connections 20;
    limit_conn_status 429;
    client_max_body_size 100m;
    client_body_timeout 60s;
    proxy_http_version 1.1;
    proxy_set_header Host 127.0.0.1:8100;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $ph_connection;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_read_timeout 65s;
    proxy_send_timeout 60s;
    location ~* /(?:admin|internal)(?:/|$) {{ return 404; }}
    location = /health {{
        proxy_pass http://127.0.0.1:8100;
    }}
    location /v1/ {{
        proxy_pass http://127.0.0.1:8100;
    }}
    location / {{ return 404; }}
}}
"""


def atomic(path, data, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=path.parent, prefix=".privehub-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(data)
            os.fchmod(f.fileno(), mode)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def apply_site(data):
    previous = SITE.read_text() if SITE.exists() else None
    atomic(SITE, data, 0o644)
    try:
        run("nginx", "-t")
        run("systemctl", "enable", "--now", "nginx.service")
        run("systemctl", "reload", "nginx.service")
    except Exception:
        if previous is None:
            SITE.unlink(missing_ok=True)
        else:
            atomic(SITE, previous, 0o644)
        # Best effort: retain the previous running config if reload failed.
        subprocess.run(["systemctl", "reload", "nginx.service"], env=ENV)
        raise


def preflight(require_gateway=True):
    if os.geteuid() != 0 or not (BASE / ".prepared").is_file():
        raise RuntimeError("Instale o PriveHub primeiro.")
    if (BASE / ".restore-incomplete").exists():
        raise RuntimeError("Restauração incompleta. HTTPS bloqueado.")
    if require_gateway:
        run("systemctl", "is-active", "--quiet", "privehub-gateway.service")
        run("curl", "-fsS", "--max-time", "5", "http://127.0.0.1:8100/health")
    if STATE.is_symlink() or SITE.is_symlink() or DROPIN.is_symlink() or HOOK.is_symlink():
        raise RuntimeError("Configuração inesperada; revise a VPS.")


def state():
    if not STATE.exists():
        return None
    value = json.loads(STATE.read_text())
    domain, email, address = validate(value["domain"], value["email"], value["address"])
    return {"domain": domain, "email": email, "address": address}


def existing_nginx():
    result = subprocess.run(["dpkg-query", "-W", "-f=${db:Status-Status}", "nginx"],
                            env=ENV, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    return result.returncode == 0 and result.stdout.strip() == "installed"


def ports_free():
    for port in (80, 443):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("0.0.0.0", port))
        if socket.has_ipv6:
            with socket.socket(socket.AF_INET6, socket.SOCK_STREAM) as s:
                s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
                s.bind(("::", port))


def check_dedicated():
    sites = Path("/etc/nginx/sites-enabled")
    if sites.exists():
        for p in sites.iterdir():
            if p.name != "default" or not p.is_symlink() or p.resolve() != Path("/etc/nginx/sites-available/default"):
                raise RuntimeError("Nginx contém outro site; configuração automática recusada.")
    conf = SITE.parent
    managed = {SITE.name}
    if (BASE / "livekit.json").is_file():
        managed.add("privehub-media.conf")
    if conf.exists() and any(p.name not in managed for p in conf.glob("*.conf")):
        raise RuntimeError("Nginx contém configuração adicional; use VPS dedicada.")


def enable(domain, email, address):
    preflight()
    domain, email, address = validate(domain, email, address)
    old = state()
    if (BASE / "livekit.json").is_file() and old and old["address"] != address:
        raise RuntimeError("IP autorizado vinculado ao LiveKit; alteração não automatizada nesta versão.")
    if old and old["domain"] != domain:
        raise RuntimeError("Troca de domínio não automatizada nesta versão.")
    if not old:
        if existing_nginx() or Path("/etc/nginx").exists() or SITE.exists() or DROPIN.exists() or HOOK.exists() or CERT.exists():
            raise RuntimeError("Configuração web preexistente. Use uma VPS dedicada sem Nginx/Certbot configurados.")
        ports_free()
        atomic(STATE, json.dumps({"domain": domain, "email": email, "address": address}))
    check_dedicated()
    print("Instalando Nginx e Certbot...", flush=True)
    run("apt-get", "update")
    run("apt-get", "install", "-y", "nginx", "certbot")
    check_dedicated()
    default = Path("/etc/nginx/sites-enabled/default")
    if default.is_symlink():
        default.unlink()
    WEBROOT.mkdir(parents=True, exist_ok=True)
    os.chmod(WEBROOT, 0o755)
    challenge = WEBROOT / ".well-known/acme-challenge"
    challenge.mkdir(parents=True, exist_ok=True)
    os.chmod(challenge.parent, 0o755)
    os.chmod(challenge, 0o755)
    # umask 077 would otherwise block nginx traversal; challenge subtree is managed by certbot.
    if not (CERT / "fullchain.pem").is_file() or not SITE.exists():
        apply_site(render(domain, address))
    print("Solicitando certificado HTTPS. O DNS deve apontar para esta VPS, com porta 80 acessível.", flush=True)
    run("certbot", "certonly", "--webroot", "-w", str(WEBROOT), "--cert-name", "privehub-api",
        "-d", domain, "--email", email, "--agree-tos", "--non-interactive", "--keep-until-expiring")
    if not (CERT / "fullchain.pem").is_file() or not (CERT / "privkey.pem").is_file():
        raise RuntimeError("Certificado não encontrado.")
    atomic(DROPIN, "[Service]\nEnvironment=TRUST_LOCAL_PROXY=true\n", 0o644)
    run("systemctl", "daemon-reload")
    run("systemctl", "restart", "privehub-gateway.service")
    apply_site(render(domain, address, tls=True))
    atomic(HOOK, "#!/bin/sh\nset -e\n/usr/sbin/nginx -t\n/usr/bin/systemctl reload nginx.service\n", 0o755)
    run("systemctl", "enable", "--now", "certbot.timer")
    atomic(STATE, json.dumps({"domain": domain, "email": email, "address": address}))
    run("curl", "-fsS", "--max-time", "10", "--resolve", domain + ":443:127.0.0.1",
        "https://" + domain + "/health")
    print("\nHTTPS TEST configurado: https://" + domain + "\nIP autorizado: " + address +
          "\nTeste também do IP autorizado; o teste local não confirma acesso externo.", flush=True)


def disable():
    preflight(require_gateway=False)
    old = state()
    if not old:
        raise RuntimeError("Nenhuma configuração HTTPS gerenciada.")
    if SITE.exists():
        apply_site(render(old["domain"], old["address"]))
    print("Gateway externo desativado. Porta 80 permanece apenas para renovação ACME. LiveKit é independente; desative-o também se necessário.", flush=True)


def main():
    os.umask(0o077)
    with open("/run/lock/privehub-install.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if len(sys.argv) == 5 and sys.argv[1] == "enable":
            enable(*sys.argv[2:])
        elif sys.argv[1:] == ["disable"]:
            disable()
        else:
            raise ValueError("Uso: https.py enable DOMINIO EMAIL IPV4 | disable")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("ERRO: " + str(exc), file=sys.stderr, flush=True)
        sys.exit(1)
