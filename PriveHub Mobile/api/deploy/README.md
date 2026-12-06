# PriveHub VPS — v0.22

Instalação automática inicial para VPS dedicada Debian/Ubuntu com systemd, x86_64 ou arm64, sudo, internet e MariaDB local com autenticação administrativa por socket. Ainda não homologada em VPS real.

    sudo bash install.sh

O instalador usa apt, baixa Node 22 da distribuição oficial (SHA-256 da mesma origem HTTPS, sem verificação independente de assinatura), instala MariaDB, copia a API para /opt/privehub/api, executa Manager init/install/migrate, importa bootstrap sem DROP, cria unidades systemd e verifica os dez endpoints health. npm executa sem root. A primeira conta administrativa é solicitada em terminal interativo; caso contrário use sudo privehub admin.

    sudo privehub status
    sudo privehub restart
    sudo privehub logs identity
    sudo privehub admin
    sudo privehub doctor

Painel privado: no PC, execute ssh -L 8090:127.0.0.1:8090 usuario@IP_DA_VPS e abra http://127.0.0.1:8090. Para o Gateway, use também -L 8100:127.0.0.1:8100. Não exponha essas portas.

Os dez serviços e Admin são processos separados, mas compartilham uma conta Unix sem privilégios. Código protegido contra escrita; storage de mídia gravável. Cada API com banco e usuário SQL próprio. Use VPS dedicada. Não modifica firewall, SSH, Nginx, TLS ou configuração existente do MariaDB. LiveKit não é instalado; lives/chamadas e verificação LiveKit do doctor não funcionam sem ele. Health não comprova integração.

Reexecução preserva código e configuração preparada; não atualiza versões nem redefine senhas SQL. Se interrompido, reaproveita a cópia existente. Lock residual do Manager exige conferência manual de processos. Não exclua os diretórios de instalação ou bancos para reparar. HTTPS público, LiveKit remoto, backup/restauração e atualização versionada são etapas seguintes. Não use dados reais.

Valide bash -n install.sh deploy/privehub; instalação em VPS descartável, repetição após erro, permissões, reboot, listeners privados, login e integração SQL. Não execute o instalador em máquina de trabalho para testar sintaxe.
