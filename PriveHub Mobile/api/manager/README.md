# PriveHub Manager — servidor local

Gerenciador CLI em Node.js 22+, sem Docker. Cada API continua sendo um processo separado com seu banco e .env. O gerenciador não cria uma API de administração remota e não expõe uma porta própria.

## Primeira instalação

Instale Node.js 22+ e MySQL 8 ou MariaDB 10.6+; inicie o serviço do banco. Para lives, instale o binário LiveKit Server separadamente (https://docs.livekit.io/transport/self-hosting/). Em `PriveHub Mobile/api/`, execute:

    npm run manager -- init
    npm run manager -- install

Init cria os .env ausentes com senhas e chaves aleatórias, a configuração local do LiveKit e o SQL de bootstrap privado em manager/.runtime/. Não imprime credenciais. No Windows, restrinja a pasta e os arquivos .env com ACLs da sua conta. No Linux, pasta de runtime 0700 e arquivos novos 0600. Não copie essas credenciais para GitHub, apps ou logs compartilhados.

Execute o SQL gerado como administrador MySQL (a senha é pedida pelo cliente; não coloque senha no comando). Em `PriveHub Mobile/api/`:

    mysql -u root -p -e "source manager/.runtime/bootstrap.sql"

Se o cliente mysql não estiver no PATH, abra o cliente do seu MySQL/MariaDB e execute source com o caminho privado. O script cria os nove bancos e usuários locais, sem DROP, e concede acesso somente ao banco correspondente. CREATE USER IF NOT EXISTS não altera senha de usuário já existente: se uma conta SQL anterior divergir, corrija-a manualmente ou preserve suas credenciais existentes. Não execute esse script em produção. Configurações SQL personalizadas devem ser preparadas manualmente.

Depois:

    npm run manager -- migrate

Crie a primeira conta administrativa no serviço Identity, seguindo o README principal. O gerenciador não cria um admin com senha padrão.

    npm run manager -- run --with-livekit

O binário livekit-server precisa estar no PATH; alternativamente configure a variável de ambiente LIVEKIT_BIN com caminho completo do executável. Sem --with-livekit, apenas as dez APIs são iniciadas, e o operador deve iniciar o LiveKit externamente. O YAML gerado restringe o listener HTTP a loopback e é destinado a teste local, não acesso remoto ou app de celular. As portas RTC TCP/UDP podem ter comportamento de bind diferente; bloqueie acesso externo no firewall. Não use --dev. Para uso remoto configure TLS/WSS, firewall, ICE/TURN e LiveKit conforme documentação oficial.

## Comandos

| Comando (após npm run manager --) | Função |
|---|---|
| init | Gera configurações ausentes; valida chaves e portas |
| install | npm install em `PriveHub Mobile/api` e services/realtime |
| migrate | Migra bancos na ordem de dependências; sem apagar tabelas |
| doctor | Verifica configurações, conexão SQL de cada serviço, consulta autenticada ao LiveKit e health HTTP |
| status | Consulta health HTTP das APIs, mesmo sem gerenciador ativo |
| run | Inicia as dez APIs em um único terminal |
| run --with-livekit | Também inicia o binário LiveKit local |
| logs media | Exibe últimas linhas do arquivo de log do serviço |

Durante run, digite status, logs <serviço>, start <serviço>, stop <serviço>, restart <serviço> ou exit. Ctrl+C também encerra os filhos. Reinícios automáticos após saída inesperada: até três tentativas por início manual, com intervalos de 1, 2 e 4 segundos. Health ruim sem saída do processo não aciona restart automático. O status não é uma prova de prontidão completa; os endpoints /health verificam principalmente banco/HTTP. Para diagnóstico de LiveKit e SQL, use doctor em outro terminal com os serviços ativos. O gerenciador não mata processos externos encontrados numa porta ocupada. Logs locais limitados a 4 MiB por execução, com um arquivo anterior por serviço; depois do limite a saída adicional é descartada. Não há rotação contínua, retenção longa ou painel web.

## Atualizações e cuidados

- Init nunca sobrescreve .env, SQL de bootstrap ou YAML existentes. Se um .env antigo não tem variáveis novas, adicione-as conforme .env.example e as seções de migração do README. Chaves conflitantes bloqueiam a geração; não são substituídas automaticamente. Em configuração distribuída (URLs não locais), use os scripts individuais dos serviços.
- Faça backup dos bancos, storage privado e .env antes de atualizar. Pare o gerenciador, atualize o código, revise as variáveis, execute install e migrate, então run. Os scripts de migração atuais usam CREATE TABLE IF NOT EXISTS; futuras alterações de schema precisarão de migrações versionadas.
- Apenas um gerenciador por checkout: init/install/migrate/run usam lock exclusivo em manager/.runtime/manager.lock. Se houver interrupção abrupta, confira manualmente se nenhum filho ou gerenciador continua em execução antes de excluir o lock. Não use remoção automática de PID.
- Não há serviço de inicialização automática com o sistema operacional. Para produção use supervisão do SO (systemd ou serviço Windows), monitoramento, backups, proxy HTTPS, revisão de segurança e permissões SQL restritas. MySQL não é iniciado nem instalado pelo gerenciador.
- Wallet e Realtime permanecem em TEST; não use dados reais. Doctor não verifica segurança integral da configuração LiveKit ou mídia.
- Instalação de dependências exige internet/npm; a versão atual não possui lockfiles versionados. Teste npm test e integração dos serviços em ambiente local antes de expor qualquer porta.
