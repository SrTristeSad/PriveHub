"""First-install plan and orchestration, independent of the graphical toolkit."""
from dataclasses import dataclass, field
import ipaddress
import re


PREFLIGHT = r"""set -eu
export LC_ALL=C
. /etc/os-release
case "$ID" in ubuntu|debian) ;; *) echo 'Use Debian ou Ubuntu.' >&2; exit 1;; esac
case "$(uname -m)" in x86_64|aarch64) ;; *) echo 'Arquitetura não suportada.' >&2; exit 1;; esac
test -d /run/systemd/system || { echo 'systemd indisponível.' >&2; exit 1; }
test ! -e /opt/privehub/.restore-incomplete || { echo 'Recuperação pendente: use Manutenção.' >&2; exit 1; }
if test -e /opt/privehub; then
    test -d /opt/privehub && test ! -L /opt/privehub && test -f /opt/privehub/.managed || {
        echo 'Diretório de instalação não gerenciado.' >&2; exit 1;
    }
    if test -f /opt/privehub/.prepared; then mode=prepared; else mode=partial; fi
else
    mode=new
fi
if test -d /opt; then mount=/opt; else mount=/; fi
free=$(df -Pk "$mount" | awk 'NR==2 {print $4}')
test "$free" -ge 2097152 || { echo 'Menos de 2 GiB livres para instalação.' >&2; exit 1; }
printf '%s\n' "$mode"
"""


def domain(value):
    value = value.strip().lower()
    if not 3 <= len(value) <= 253 or not re.fullmatch(
        r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?", value
    ):
        raise ValueError("Informe um domínio completo, sem https:// ou caminho.")
    return value


def public_ip(value):
    result = ipaddress.IPv4Address(value.strip())
    if not result.is_global:
        raise ValueError("Informe um IPv4 público.")
    return str(result)


def email(value, certificate=False):
    value = value.strip()
    pattern = r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,63}" if certificate else r"[^@\s]+@[^@\s]+\.[^@\s]+"
    if len(value) > 254 or not re.fullmatch(pattern, value):
        raise ValueError("E-mail inválido.")
    return value


@dataclass(frozen=True)
class SetupPlan:
    purpose: str = "fresh"
    admin_email: str = ""
    password: str = field(default="", repr=False)
    network: str = "private"
    api_domain: str = ""
    cert_email: str = ""
    allowed_ip: str = ""
    media_domain: str = ""
    vps_ip: str = ""
    confirmed: bool = False

    def validate(self):
        if self.purpose not in ("fresh", "migration") or self.network not in ("private", "https", "livekit"):
            raise ValueError("Modo desconhecido.")
        if self.purpose == "migration":
            if self.network != "private" or self.admin_email or self.password:
                raise ValueError("Prepare o destino de migração sem administrador e sem acesso externo.")
        else:
            email(self.admin_email)
            if not 12 <= len(self.password.encode("utf-8")) <= 128 or any(x in self.password for x in "\r\n\0"):
                raise ValueError("Senha administrativa de 12 a 128 bytes, sem quebras de linha.")
        if self.network != "private":
            api = domain(self.api_domain)
            email(self.cert_email, certificate=True)
            public_ip(self.allowed_ip)
            if not self.confirmed:
                raise ValueError("Confirme os requisitos de DNS e firewall.")
            if self.network == "livekit":
                if domain(self.media_domain) == api:
                    raise ValueError("Use domínios diferentes para API e mídia.")
                public_ip(self.vps_ip)
        return self

    def steps(self):
        items = ["Verificar VPS", "Instalar ou verificar API"]
        if self.purpose == "fresh":
            items.append("Verificar administrador")
        if self.network != "private":
            items.append("Configurar HTTPS")
        if self.network == "livekit":
            items.append("Configurar LiveKit")
        items.append("Verificar serviços")
        return items


def execute(remote, payload, plan, emit, progress):
    plan.validate()
    steps = plan.steps()
    def step(name, work):
        index = steps.index(name)
        progress(index, len(steps), name, "running")
        try:
            result = work()
        except Exception:
            progress(index, len(steps), name, "failed")
            raise
        progress(index, len(steps), name, "done")
        return result

    mode = step("Verificar VPS", remote.setup_preflight)
    def install():
        if mode == "prepared":
            emit("Instalação existente: verificando sem sobrescrever código ou credenciais.\n")
            remote.action("status", emit)
        else:
            remote.install(payload, emit)
    step("Instalar ou verificar API", install)
    if plan.purpose == "fresh":
        def admin():
            if remote.admin_count():
                emit("Administrador existente preservado; nenhuma senha foi alterada.\n")
            else:
                remote.create_admin(email(plan.admin_email), plan.password, emit)
        step("Verificar administrador", admin)
    if plan.network != "private":
        step("Configurar HTTPS", lambda: remote.https(payload, domain(plan.api_domain),
             email(plan.cert_email, certificate=True), public_ip(plan.allowed_ip), emit))
    if plan.network == "livekit":
        step("Configurar LiveKit", lambda: remote.livekit(payload, "enable", emit,
             domain(plan.media_domain), public_ip(plan.vps_ip)))
    step("Verificar serviços", lambda: remote.action("status", emit))
    if plan.purpose == "migration":
        emit("API disponível. Antes de usar o destino, restaure seu backup na aba Backups. A restauração fará a verificação de destino vazio.\n")
    else:
        emit("Etapas selecionadas concluídas. Abra o painel administrativo pela aba Servidor.\n")
