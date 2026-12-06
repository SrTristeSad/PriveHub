#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
BASE=/opt/privehub
APP=$BASE/api
NODE=$BASE/node/bin/node
PH_PATH=$BASE/node/bin:/usr/sbin:/usr/bin:/sbin:/bin
SOURCE=$(cd -- "$(dirname -- "$0")" && pwd -P)
services=(identity channels subscriptions notifications content media wallet realtime messaging gateway admin)
die(){ printf 'ERRO: %s\n' "$*" >&2; exit 1; }
step(){ printf '\n==> %s\n' "$*"; }
trap 'printf "\nInstalacao interrompida na linha %s. Corrija e execute novamente; nenhum banco sera apagado.\n" "$LINENO" >&2' ERR
[[ $EUID == 0 && $# == 0 ]] || die 'Uso: sudo bash install.sh'
. /etc/os-release
case "$ID" in ubuntu|debian) ;; *) die 'Use Debian ou Ubuntu.';; esac
[[ -d /run/systemd/system ]] || die 'systemd deve estar ativo.'
[[ -f "$SOURCE/manager/manager.mjs" && -f "$SOURCE/deploy/privehub" ]] || die 'Checkout incompleto.'
exec 9>/run/lock/privehub-install.lock
flock -n 9 || die 'Outra instalacao em andamento.'
[[ ! -e "$BASE/.restore-incomplete" ]] || die 'Restauracao incompleta: nao inicie ou reinstale esta VPS.'
if [[ -e "$BASE" ]]; then
 [[ -d "$BASE" && ! -L "$BASE" && -f "$BASE/.managed" && ! -L "$BASE/.managed" ]] || die 'Diretorio de outra instalacao.'
else
 if getent passwd privehub >/dev/null || getent group privehub >/dev/null; then die 'Usuario/grupo privehub ja existe.'; fi
 [[ ! -e /var/lib/privehub && ! -e /usr/local/bin/privehub ]] || die 'Instalacao anterior encontrada.'
 for s in "${services[@]}"; do [[ ! -e /etc/systemd/system/privehub-$s.service ]] || die 'Unidade existente.'; done
 [[ ! -e /etc/systemd/system/privehub.target ]] || die 'Target existente.'
 install -d -m 0755 "$BASE"
 touch "$BASE/.managed"
fi
step 'Dependencias da VPS'
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl xz-utils mariadb-server mariadb-client rsync util-linux python3
systemctl enable --now mariadb.service
if ! getent passwd privehub >/dev/null; then
 useradd --system --user-group --home-dir /var/lib/privehub --shell /usr/sbin/nologin privehub
fi
[[ $(id -gn privehub) == privehub ]] || die 'Grupo invalido.'
install -d -m 0700 -o privehub -g privehub /var/lib/privehub
as_service(){ runuser -u privehub -- env -i HOME=/var/lib/privehub PATH="$PH_PATH" "$@"; }
step 'Node.js 22'
if [[ ! -x "$NODE" ]]; then
 [[ ! -e "$BASE/node" ]] || die 'Runtime incompleto.'
 case "$(uname -m)" in x86_64) arch=x64;; aarch64) arch=arm64;; *) die 'Use x86_64 ou arm64.';; esac
 tmp=$(mktemp -d "$BASE/.node.XXXXXXXX")
 trap 'rm -rf -- "$tmp"' EXIT
 dist=https://nodejs.org/dist/latest-v22.x
 download(){ curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL --retry 3 --output "$2" "$1"; }
 download "$dist/SHASUMS256.txt" "$tmp/SHASUMS256.txt"
 archive=$(awk -v arch="$arch" '$2 ~ ("^node-v22\\.[0-9]+\\.[0-9]+-linux-" arch "\\.tar\\.xz$") {print $2}' "$tmp/SHASUMS256.txt")
 [[ $archive =~ ^node-v22\.[0-9]+\.[0-9]+-linux-(x64|arm64)\.tar\.xz$ ]] || die 'Artefato Node invalido.'
 download "$dist/$archive" "$tmp/$archive"
 (cd "$tmp"; awk -v f="$archive" '$2==f {print}' SHASUMS256.txt | sha256sum -c --strict)
 mkdir "$tmp/runtime"
 tar -xJf "$tmp/$archive" --strip-components=1 -C "$tmp/runtime"
 chown -R root:root "$tmp/runtime"
 chmod -R a+rX,go-w "$tmp/runtime"
 mv "$tmp/runtime" "$BASE/node"
 rm -rf -- "$tmp"; trap - EXIT
fi
"$NODE" -e 'if(Number(process.versions.node.split(".")[0])!==22)process.exit(1)'
[[ -x "$BASE/node/bin/npm" ]] || die 'npm ausente.'
step 'Preparacao das APIs'
if [[ ! -f "$BASE/.prepared" ]]; then
 for s in "${services[@]}"; do if systemctl is-active --quiet "privehub-$s.service"; then die 'Pare os servicos antes de reparar.'; fi; done
 if [[ ! -e "$APP" ]]; then
  stage=$(mktemp -d "$BASE/.api.XXXXXXXX")
  trap 'rm -rf -- "$stage"' EXIT
  for d in services shared manager admin deploy tests; do
   mkdir "$stage/$d"
   rsync -rt --include='.env.example' --exclude='.env*' --exclude=node_modules --exclude=.runtime --exclude=private-storage --exclude='*.log' --exclude=.git "$SOURCE/$d/" "$stage/$d/"
  done
  cp -- "$SOURCE/package.json" "$SOURCE/README.md" "$SOURCE/install.sh" "$stage/"
  if [[ -f "$SOURCE/package-lock.json" ]]; then cp -- "$SOURCE/package-lock.json" "$stage/"; fi
  chown -R privehub:privehub "$stage"
  mv "$stage" "$APP"
  trap - EXIT
 fi
 [[ -d "$APP" && ! -L "$APP" && -f "$APP/manager/manager.mjs" ]] || die 'Copia invalida.'
 chown -R --no-dereference privehub:privehub "$APP"
 chmod 0700 "$APP"
 if [[ -d "$APP/manager/.runtime" ]]; then chmod 0700 "$APP/manager/.runtime"; fi
 (cd "$APP"; as_service "$NODE" manager/manager.mjs init)
 (cd "$APP"; as_service "$NODE" manager/manager.mjs install)
 [[ -f "$APP/manager/.runtime/bootstrap.sql" ]] || die 'Bootstrap SQL ausente.'
 mariadb --protocol=socket < "$APP/manager/.runtime/bootstrap.sql"
 (cd "$APP"; as_service "$NODE" manager/manager.mjs migrate)
 if [[ ! -f "$APP/admin/.env" ]]; then install -m 0600 "$APP/admin/.env.example" "$APP/admin/.env"; fi
 install -d -m 0700 -o privehub -g privehub "$APP/services/media/private-storage"
 chown -R --no-dereference root:privehub "$APP"
 chmod -R g+rX,o-rwx "$APP"
 chmod 0700 "$APP/manager/.runtime"
 chown -R privehub:privehub "$APP/services/media/private-storage"
 chmod 0700 "$APP/services/media/private-storage"
 touch "$BASE/.prepared"
else
 [[ -f "$APP/manager/manager.mjs" ]] || die 'Instalacao incompleta.'
 echo 'Configuracao preservada. Este comando nao atualiza versoes.'
fi
step 'Servicos systemd'
for s in "${services[@]}"; do
 dir="$APP/services/$s"; [[ $s != admin ]] || dir="$APP/admin"
 [[ -f "$dir/.env" && -f "$dir/server.mjs" ]] || die "Configuracao ausente: $s"
 unit="/etc/systemd/system/privehub-$s.service"
 cat > "$unit" <<EOF
[Unit]
Description=PriveHub $s
ConditionPathExists=!/opt/privehub/.restore-incomplete
After=network.target mariadb.service
Requires=mariadb.service
PartOf=privehub.target
StartLimitIntervalSec=60
StartLimitBurst=5
[Service]
Type=simple
User=privehub
Group=privehub
WorkingDirectory=$dir
ExecStart=$NODE --env-file=.env server.mjs
Restart=on-failure
RestartSec=3
TimeoutStopSec=20
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
EOF
 if [[ $s == media ]]; then printf 'ReadWritePaths=%s\n' "$APP/services/media/private-storage" >> "$unit"; fi
 printf '\n[Install]\nWantedBy=privehub.target\n' >> "$unit"
 chmod 0644 "$unit"
done
cat > /etc/systemd/system/privehub.target <<EOF
[Unit]
Description=PriveHub server (private TEST)
After=mariadb.service
Requires=mariadb.service
[Install]
WantedBy=multi-user.target
EOF
chmod 0644 /etc/systemd/system/privehub.target
install -m 0755 "$APP/deploy/privehub" /usr/local/bin/privehub
systemctl daemon-reload
units=(); for s in "${services[@]}"; do units+=("privehub-$s.service"); done
systemctl enable "${units[@]}"
systemctl enable --now privehub.target
systemctl start "${units[@]}"
step 'Verificacao HTTP'
ok=false
for attempt in {1..30}; do
 if /usr/local/bin/privehub check >/dev/null; then ok=true; break; fi
 sleep 2
done
/usr/local/bin/privehub check
[[ $ok == true ]] || die 'API indisponivel. Use privehub logs SERVICO.'
step 'Conta administrativa'
if [[ $(mariadb --protocol=socket --batch --skip-column-names -e "SELECT COUNT(*) FROM privehub_identity.accounts WHERE role='ADMIN'") == 0 ]]; then
 if [[ -t 0 ]]; then /usr/local/bin/privehub admin; else echo 'Crie a conta com sudo privehub admin.'; fi
fi
printf '\nInstalado em %s (TEST privado).\n' "$APP"
echo 'Painel: tunel SSH -L 8090:127.0.0.1:8090 e abra http://127.0.0.1:8090'
echo 'LiveKit remoto, HTTPS publico, firewall e backup ainda exigem etapa propria.'
