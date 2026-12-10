# PriveHub Server Manager — v0.8

Aplicativo desktop para administrar uma VPS dedicada pelo SSH. Não instala agente ou painel de gerenciamento público na VPS. A versão inicial controla o instalador privado TEST v0.22, sem alterar a API.

## Usar

Baixe o executável do artefato Windows no workflow **Server Manager** (GitHub Actions), quando o build estiver concluído e validado. Não há instalador assinado nem release distribuída nesta etapa. O pacote contém a API do mesmo commit do build.

Informe IP/domínio, porta, usuário SSH, impressão digital SHA256 da chave de host (confira por canal confiável do provedor) e senha ou arquivo de chave privada. Usuário root ou sudo sem senha é necessário; não habilite acesso root por senha apenas para usar o aplicativo. Senhas não são gravadas. A verificação de chave é obrigatória. Não aceite uma impressão digital obtida apenas da conexão que deseja autenticar.

Clique Conectar, depois Primeira instalação para preparar a VPS em um fluxo guiado, ou Instalar / reparar para executar somente o instalador. O instalador configura a VPS de teste, em seguida use Criar administrador. Os botões de status, iniciar/parar/reiniciar, diagnóstico e logs operam sobre o instalador existente. A saída é exibida na interface. O processo pode levar tempo conforme apt/npm; não feche durante instalação. Uma falha ou desconexão não significa rollback; reconecte e confira o estado.

Instalação sem interação usa o pacote da API incorporado; execução exige internet na VPS. A instalação não atualiza uma versão já preparada. Na v0.2, use Abrir painel para abrir o Admin pelo túnel SSH local 127.0.0.1:8090. A porta fixa é exigida pela validação de origem do Admin; se estiver ocupada, o aplicativo não abre outro painel. O túnel fecha ao desconectar; saia da conta e feche a aba antes de trocar de VPS. Atualizar recursos consulta CPU (amostra de um segundo), RAM disponível e disco do filesystem de /opt, sem agente na VPS e sem polling contínuo. HTTPS de teste restrito a um IPv4 foi implementado na v0.4; LiveKit de teste foi adicionado na v0.5; atualização de código compatível na v0.6. Não use para dados reais. A conta Unix dos serviços é compartilhada na v0.22. Testes reais SSH/VPS e validação do executável pendentes.

## Desenvolvimento (Python 3.11+ e Tk)

No diretório server-manager:

    python -m pip install -r requirements.txt
    python build_payload.py
    python -m unittest discover -s tests
    python app.py

Em Linux, instale também python3-tk se necessário. Para gerar o executável Windows, consulte o workflow Server Manager. O pacote é gerado de arquivos rastreados no commit HEAD, não de arquivos locais .env.


## Backup e mudança de VPS (desde v0.3)

Na origem, encerre lives/chamadas, aguarde transações pendentes, clique Criar backup e escolha um arquivo novo no PC. As APIs são pausadas até terminar a exportação e retomadas se estavam todas ativas. Python 3 deve estar instalado na VPS antiga. Até a v0.6, o arquivo gzip não era criptografado; a partir da v0.7, novos backups usam .phbackup com senha. Ambos contêm dados pessoais, hashes de senhas e mídia privada; guarde em armazenamento protegido, nunca publique no GitHub. O arquivo é criado com permissão 0600 em sistemas POSIX; no Windows, a proteção depende das permissões da pasta de destino. A cópia inclui dados dos nove bancos e mídia, não inclui .env, chaves internas, credenciais SQL, sessões de login ou limites transitórios de autenticação. Não é uma imagem completa do servidor.

Para migrar, mantenha a origem parada após o backup definitivo (não use as duas cópias). Conecte uma VPS nova, clique Instalar / reparar e NÃO crie administrador. Clique Restaurar backup e selecione o arquivo confiável. O destino deve estar vazio e usar o instalador v0.3 e os mesmos schemas. O arquivo é validado por formato, nomes, tamanhos e SHA-256; isso detecta corrupção, não autentica autoria. Importe apenas seus próprios backups confiáveis. Os bancos são importados com usuários SQL restritos e novas credenciais; login antigo continua válido, sessões devem ser refeitas. A restauração não é atômica entre bancos e mídia; uma falha parcial bloqueia a inicialização via marcador persistente e desabilita o target. Não apague o marcador nem tente repetir sobre dados parciais; use um destino limpo. Não há restauração sobre instalação usada. Não execute operações concorrentes por outro terminal ou painel. A origem precisa de espaço para dumps; o destino precisa de espaço para upload, extração e dados importados.

Ainda não foi homologado em VPS real; teste em duas VPS descartáveis antes de utilizar para migração.


## Domínio e HTTPS (v0.4)

Clique Domínio / HTTPS, informe o domínio completo, e-mail do certificado e o único IPv4 público autorizado. Antes, no provedor DNS, aponte o registro A para a VPS e remova registros AAAA incompatíveis; o proxy desta versão é IPv4. Permita TCP 80/443 no firewall do provedor e do sistema, sem abrir 8100–8109, 8090 ou 3306. A aplicação não modifica firewall, DNS ou SSH. Use somente VPS dedicada, sem Nginx/Certbot preexistente; a reexecução no domínio gerenciado preserva os certificados e permite mudar o IPv4 autorizado. Troca de domínio não automatizada.

O helper instala Nginx e Certbot via apt, configura HTTP somente para ACME/redirecionamento, solicita certificado Let's Encrypt via HTTP-01, valida nginx -t, habilita renovação e testa HTTPS local com validação normal de certificado. Apenas Gateway /v1/ e /health são encaminhados; rotas admin/internal são bloqueadas no proxy. A interface Admin permanece via túnel SSH. Limite de upload do proxy: 100 MiB; rate limiting básico por IP. Não há suporte a CDN/proxy externo nesta configuração. HTTPS não significa produção: Wallet e Realtime continuam TEST, e LiveKit remoto não foi configurado. Não use dados reais. Em caso de falha após emissão, use Desativar HTTPS e confira logs; o procedimento não é transacional. A desativação remove o listener TLS gerenciado e mantém HTTP apenas para ACME. Teste o acesso de um IP permitido e de outro IP, renovação, upload, WebSocket e persistência após reboot em VPS descartável. Não há homologação real ainda.


## LiveKit (v0.5)

Configure primeiro o HTTPS do Gateway. Crie um segundo registro DNS A (por exemplo live.seudominio.com) apontando diretamente ao IPv4 público da VPS; sem AAAA/CDN. No firewall da VPS e do provedor, permita TCP 7881 e UDP 7882 exclusivamente do IPv4 de teste autorizado no Gateway; mantenha 7880 fechado. Clique Instalar LiveKit, informe o domínio de mídia e o IPv4 público da VPS. O helper usa LiveKit 1.13.11 em amd64/arm64, com SHA-256 fixados dos assets oficiais, certificado separado Let's Encrypt, Nginx para sinalização /rtc, configuração privada, systemd com usuário dinâmico e credenciais existentes do Realtime. O Realtime recebe WSS via override de systemd; a configuração local original é preservada. Sala automática desabilitada; não habilita TURN, Redis, gravação ou SIP.

Status LiveKit consulta a API autenticada local. O teste HTTPS local confirma TLS, não conexão de áudio/vídeo. Teste dois dispositivos com contas fictícias, revogação, encerramento, reconexão, ICE UDP/TCP e reboot. Redes restritivas podem falhar sem TURN. Não altere domínio ou IP autorizado nesta etapa; a desativação do Gateway não desativa LiveKit, use o botão específico. Desativar LiveKit exige ausência de salas abertas e preserva certificados/configuração para reativar com os mesmos parâmetros. Firewall e DNS não são modificados pelo app. A configuração ainda não foi homologada em VPS real; continua TEST, sem dados reais.


## Atualização e retorno de versão (v0.6)

Baixe o Server Manager da versão desejada (artefato do GitHub Actions confiável). Conecte à VPS, crie um backup de dados separado e clique Atualizar API. O pacote da API é o do próprio aplicativo; não baixa versões de origem desconhecida. O helper instala dependências e executa os testes Node antes de interromper a API, recusa mudanças em schema.sql, migrate.mjs ou .env.example e exige todos os serviços ativos, ambiente TEST e proteção systemd contra inicialização incompleta (instalador v0.3+). Não executa migrações SQL.

Durante a troca, encerre lives e chamadas e aguarde reservas/presentes pendentes. Os bancos, .env, mídia privada, runtime, Nginx, certificados e LiveKit ficam preservados. Os processos param, o código e node_modules são substituídos, e os endpoints health e Admin são verificados. Se a nova versão falhar, o helper tenta repor código/dependências anteriores. Uma cópia de código é mantida em /opt/privehub/.updates. Voltar versão recupera atualização interrompida ou troca para a cópia anterior; não reverte dados. Compatibilidade de comportamento não é garantida por igualdade de schema; use somente versões compatíveis e mantenha backup de dados. Não há atualização automática do executável desktop, não há suporte a migrações de schema nem instalação de unidades systemd novas pelo updater.

Em caso de interrupção não inicie a API manualmente. Reconecte e use Voltar versão. Se falhar, preserve a cópia de recuperação e o backup; não remova o marcador. Precisa de espaço para código/dependências em staging e cópia anterior. Teste primeiro numa VPS descartável, inclusive queda SSH, falta de espaço, reboot, falha nos testes e rollback. Não homologado para produção.


## Interface e backups criptografados (v0.7)

A interface foi separada em Conexão, Servidor, Backups, Rede e LiveKit, Manutenção, com atividade e progresso sempre visíveis. Após conectar, abre a aba Servidor.

Novos backups são obrigatoriamente criptografados em streaming no PC, formato .phbackup v1: scrypt (N=2^17, r=8, p=1), chave de 256 bits, salt aleatório de 16 bytes e AES-256-GCM em blocos de até 1 MiB, com prefixo aleatório de nonce, contador e cabeçalho autenticados e marcador final autenticado. A senha não é enviada à VPS nem persistida. Não grava o gzip em claro no PC; a VPS ainda utiliza dumps temporários privados durante exportação e um arquivo gzip temporário durante restauração, transferido por SSH. O formato legado .tar.gz continua aceito mediante aviso. Na restauração criptografada o aplicativo verifica todo o arquivo antes de enviar e autentica de novo os blocos durante a transferência; só inicia a importação após o fim verificado. Não restaure arquivos de origem desconhecida. Senha perdida não tem recuperação; use uma senha forte e guarde separadamente. Em caso de interrupção um arquivo incompleto pode permanecer no computador, mas será rejeitado na verificação.

O fluxo continua restrito ao ambiente TEST, com homologação real pendente. A criptografia do backup não substitui a segurança dos dados em repouso da VPS nem o controle de acesso ao computador.


## Assistente de primeira instalação (v0.8)

Depois de conectar por SSH, clique Primeira instalação na aba Servidor. Escolha nova instalação (e-mail e senha administrativa) ou destino de migração (não cria conta nem abre rede externa). O modo padrão é privado; domínio não é obrigatório. Opcionalmente selecione HTTPS ou HTTPS + LiveKit para testes e forneça os campos necessários, após confirmar DNS e firewall. O assistente faz pré-verificação de Debian/Ubuntu, arquitetura, systemd, marcador de recuperação, diretório gerenciado e pelo menos 2 GiB livres em /opt (não dimensiona carga ou mídia). Executa somente as etapas escolhidas, apresenta progresso e interrompe ao primeiro erro. Não desfaz etapas anteriores. Uma instalação já preparada é verificada, sem substituir código ou configuração; administradores existentes são preservados, sem redefinição de senha. Se o servidor estiver parado ou parcialmente preparado, use Instalar / reparar ou Manutenção conforme a falha. Para migração, o assistente não garante destino vazio: a restauração verifica dados e recusa sobrescrita. Não execute operações concorrentes na VPS. Não persiste senhas. O fluxo exige confirmação explícita, continua TEST e não foi homologado em VPS real.
