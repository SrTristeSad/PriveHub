# PriveHub Network — API v0.22

Primeira etapa da edição multicanal. Independente de php/ e gscript/. Backend Node.js 22+ (JavaScript ESM), MySQL 8 / MariaDB 10.6, sem Docker obrigatório. PriveHub Studio e PriveHub iniciam a camada móvel React Native para criadores e usuários.

## Serviços

| Serviço | Porta local | Responsabilidade | Banco |
|---|---:|---|---|
| gateway | 8100 | Entrada HTTP, roteamento fixo, limite de corpo | nenhum |
| identity | 8101 | Contas, autenticação, sessões, revisão e auditoria | privehub_identity |
| channels | 8102 | Canais, planos, seguidores e moderação | privehub_channels |
| content | 8103 | Publicações, álbuns, revisão, curtidas e denúncias | privehub_content |
| media | 8104 | Arquivos privados, upload e entrega por HTTP Range | privehub_media |
| subscriptions | 8105 | Assinaturas por canal, períodos, concessões e autorização | privehub_subscriptions |
| wallet | 8106 | Carteira de créditos de teste, reservas e razão contábil | privehub_wallet |
| realtime | 8107 | Controle de lives e chamadas, integração LiveKit | privehub_realtime |
| notifications | 8108 | Caixa de avisos, preferências e entrega persistente | privehub_notifications |
| messaging | 8109 | Conversas privadas, mensagens e denúncias | privehub_messaging |

Cada serviço é um processo independente, com .env próprio, scripts de inicialização e migração próprios e acesso SQL apenas ao seu banco. A pasta shared contém utilitários de transporte e regras puras; não é um serviço central, nem compartilha tabelas. Para deploy independente, inclua shared, package.json e dependências Node na unidade de entrega. Serviços internos aceitam conexões somente em 127.0.0.1 por padrão; não exponha as portas SQL ou internas à internet.

O gateway não consulta banco. Channels valida a sessão via Identity a cada solicitação e consulta o estado de verificação do proprietário para descoberta. Chamadas internas usam segredo de serviço, diferente do segredo do gateway. Se Identity estiver indisponível, Channels falha de forma fechada, sem conceder autorização. Não há transação distribuída: uma operação já iniciada pode terminar após revogação concorrente. Novas solicitações revalidam a autorização.

## Instalação facilitada — PriveHub Manager

A versão 0.8 adiciona um [gerenciador local](manager/README.md) para gerar configurações e chaves, instalar dependências, migrar bancos, executar diagnósticos e iniciar os dez serviços no mesmo terminal, com LiveKit opcional. Não substitui a instalação do MySQL/MariaDB ou do binário LiveKit. Em `PriveHub Mobile/api/`, execute `npm run manager -- init` e siga o manual. A instalação manual abaixo continua disponível para serviços independentes ou máquinas separadas.

## Painel administrativo web (v0.9)

O [PriveHub Admin](admin/README.md) é um servidor web independente em 127.0.0.1:8090, sem acesso SQL direto, conectado ao Gateway. Inicie as APIs com Manager e, em outro terminal, copie admin/.env.example para admin/.env e execute npm start dentro de admin/. O painel usa a conta administrativa de Identity. Ainda não é destinado a produção nem acesso remoto. As APIs Identity e Content agora oferecem listagens administrativas paginadas de contas e publicações; reinicie os serviços após atualizar. Não há alterações de schema nesta etapa.

## Aplicativo dos criadores (v0.10)

O [PriveHub Studio](../mobile/app-studio/README.md) usa React Native, Expo e TypeScript. Gerencia canais, planos, rascunhos, álbuns, anexos, assinantes, créditos de teste e notificações pelo Gateway. A integração nativa experimental de câmera/microfone e chamadas foi iniciada na v0.12. O app não possui banco próprio nem credenciais internas. Leia o manual para testar em um emulador; nenhuma API deve ser exposta diretamente ao celular.

## Aplicativo dos usuários (v0.11)

O [PriveHub](../mobile/app-user/README.md) usa React Native, Expo e TypeScript. Oferece feed multicanal, exploração, seguidores, assinaturas gratuitas, leitura de publicações e visualização experimental de anexos autorizados. Pagamentos estão desativados; a integração de chamadas nativas é experimental na v0.12. Não usa banco próprio; consulte o manual do aplicativo para configuração e testes.

## LiveKit nos aplicativos (v0.12)

Os dois apps integram o SDK nativo LiveKit em modo experimental, com controles manuais de captura, lives, convites e chamadas. Exigem build de desenvolvimento (Expo Go não suporta WebRTC nativo), testes em aparelhos e configuração de conectividade ICE. Veja os manuais [Studio](../mobile/app-studio/README.md) e [PriveHub](../mobile/app-user/README.md). A API Realtime continua em TEST, sem cobrança e sem push.

## Messaging API (v0.13)

Microsserviço independente de mensagens de texto privadas, com banco dedicado, fila de avisos e moderação de mensagens denunciadas. Messaging é separado do chat das lives (Realtime v0.15) e não oferece criptografia ponta a ponta. O Admin possui fila de denúncias e os aplicativos oferecem interface experimental de conversas desde a v0.14.

### Atualização local

Pare todas as APIs antes de atualizar e faça backup dos bancos e configurações. Crie banco e usuário dedicados (exemplo):

    CREATE DATABASE privehub_messaging CHARACTER SET utf8mb4;
    CREATE USER 'privehub_messaging'@'localhost' IDENTIFIED BY 'SENHA_UNICA';
    GRANT ALL PRIVILEGES ON privehub_messaging.* TO 'privehub_messaging'@'localhost';

Gere dois segredos de 64 caracteres hexadecimais, diferentes dos demais. Adicione MESSAGING_CHANNEL_KEY ao .env de channels e ao de messaging; NOTIFICATION_MESSAGING_KEY em notifications e a mesma chave em NOTIFICATION_KEY de messaging. Copie services/messaging/.env.example para .env, configure banco, INTERNAL_KEY e URLs. Adicione MESSAGING_URL=http://127.0.0.1:8109 ao gateway. Execute migrate em notifications e messaging antes de reiniciar. A migração de notifications expande o ENUM source em duas tabelas existentes, removendo e recriando temporariamente a FK; não execute com escritores ativos. Em caso de falha, mantenha os serviços parados, confira o backup e reexecute a migração após corrigir o erro. Não apague tabelas. O procedimento ainda não foi homologado em MySQL/MariaDB.

Manager agora inclui dez processos e nove bancos. Em instalação nova, init gera tudo. Em instalação existente, adicione as variáveis novas manualmente sem substituir chaves. Se init detectar bootstrap.sql antigo divergente, arquive-o privadamente antes de gerar outro; não compartilhe arquivos de credenciais. O bootstrap não altera senhas de usuários SQL existentes.

### Contratos

| Método | Rota | Corpo / acesso |
|---|---|---|
| GET | /v1/messaging/channels/:id/preferences | adulto verificado; estado de novas conversas |
| PATCH | /v1/messaging/channels/:id/preferences | dono aprovado; enabled boolean |
| POST | /v1/messaging/channels/:id/conversation | adulto; cria ou recupera conversa própria |
| GET | /v1/messaging/conversations?offset=0 | lista própria paginada |
| GET | /v1/messaging/conversations/:id | participante autorizado |
| GET | /v1/messaging/conversations/:id/messages | before ou after (cursor decimal em string); até 50 mensagens |
| POST | /v1/messaging/conversations/:id/messages | body, requestId UUID |
| POST | /v1/messaging/conversations/:id/read | seq em string; avança marcador próprio |
| POST | /v1/messaging/conversations/:id/report | messageId, category, detail opcional |
| POST / DELETE | /v1/messaging/blocks/:accountId | bloqueio próprio de participante conhecido |
| GET | /v1/messaging/admin/reports | admin; apenas mensagens denunciadas |
| POST | /v1/messaging/admin/reports/:id/resolve | admin; reason |

- Novos contatos desligados por padrão; criador opta por canal. Usuário inicia conversa com criador, não com qualquer usuário aleatório. Uma conversa por canal e membro. Desativar novos contatos não encerra conversas existentes. Bloqueio bilateral de envio, específico de Messaging (não altera bloqueios de chamadas). Participantes podem consultar histórico autorizado mesmo bloqueados; canal suspenso ou não verificado não entrega histórico, mas permite denúncia por ID de mensagem previamente conhecido.
- Envio exige contas adultas ativas e canal ativo com criador aprovado. O servidor consulta Identity/Channels; não há transação distribuída, portanto alterações externas concorrentes podem ocorrer entre consulta e gravação. Bloqueios e envios usam a mesma trava SQL por par. Limites iniciais: 10 novas conversas por hora, 40 mensagens por minuto, 30 denúncias por hora por conta. São limites de operações bem-sucedidas, não proteção completa contra ataques de rede.
- Texto simples até 2000 caracteres; links não são buscados nem transformados pelo servidor. Sem anexos, envio de arquivos, prévias de URL, grupos, edição, exclusão, recibo de entrega ou presença. O cursor é uma string decimal, não Number; a ordenação é pelo seq SQL. GET sem cursor retorna as 50 mais recentes em ordem crescente. before retorna anteriores; after retorna próximas; hasMore indica páginas adicionais. Marcador de leitura é monotônico, limitado à conversa e não revela a leitura do outro participante. Idempotência por conversa, remetente e requestId; payload diferente conflita.
- Aviso MESSAGE_RECEIVED é gravado na outbox na mesma transação, entregue por Notification e expira em 24 h. Não contém texto, remetente nem link externo; resourceId é o UUID da conversa. Pode ficar desatualizado após leitura/bloqueio. Ainda não existe preferência específica para avisos de mensagem, push ou entrega em tempo real.
- Só se denuncia mensagem recebida na própria conversa. Admin recebe exclusivamente a mensagem denunciada e metadados necessários à revisão; não há endpoint administrativo de histórico completo. A resolução é auditada e não suspende automaticamente contas. Dados ainda são armazenados como texto no SQL, acessíveis a operadores com privilégios de banco. Defina retenção, proteção de dados, auditoria de acesso e procedimentos de moderação antes de uso real.

Teste com contas e mensagens fictícias: opt-in, isolamento de canal/conversa, concorrência de bloqueio e envio, retry, paginação, leitura monotônica, denúncias, falha de Notification e migração de um banco já existente. Não exponha a porta 8109. O Manager e Admin precisam ser atualizados junto com os serviços. Os apps oferecem mensagens privadas com polling na v0.14; a compilação e os testes integrados permanecem pendentes.

## Mensagens nos aplicativos (v0.14)

Os dois apps agora usam a Messaging API. No PriveHub, a página do canal permite iniciar/recuperar conversa, a aba Mensagens lista as conversas como membro e os avisos MESSAGE_RECEIVED abrem a conversa após consulta. No Studio, a aba Mensagens filtra as conversas como proprietário no canal selecionado e permite ativar/desativar novos contatos; os avisos permitem abrir outras conversas próprias de criador.

A lista aceita GET /v1/messaging/conversations?offset=0&role=owner&channelId=UUID ou role=member. Os filtros não substituem a identificação e autorização. Respostas de conversa incluem role (owner/member); lista e consulta individual incluem channelName quando disponível. Nenhuma informação de leitura do outro participante é retornada.

Chat: texto simples, máximo 2000 caracteres, histórico por páginas de até 50 mensagens, leitura explícita até o cursor mostrado (inclui mensagens anteriores), bloqueio/desbloqueio, denúncia de mensagem recebida. Consultas de conversa e mensagens ocorrem a cada 3 s com a tela aberta; caixa a cada 5 s e preferência a cada 10 s. Não há WebSocket, confirmação de entrega, digitação ou presença. A caixa pode mostrar atividade própria como não lida até marcar leitura. O texto é renderizado como texto, sem abrir links, anexos ou previews. Em envio incerto, repetir o mesmo texto na mesma tela reutiliza o UUID da intenção; trocar o texto ou remontar a tela perde essa intenção. O servidor continua deduplicando pelo requestId.

A interface apaga dados exibidos quando a consulta falha; sair da tela/segundo plano fecha chat, interrompe polling e descarta rascunho local. Não há armazenamento offline intencional. A API autoriza cada consulta e cada mutação; bloqueios de mensagens não alteram bloqueios de chamadas. Notificações continuam genéricas, sem texto, sem push e sem preferência específica para mensagens. A interface não promete criptografia ponta a ponta.

Atualização v0.13 -> v0.14: sem nova migração SQL. Reinicie Channels e Messaging atualizados. Reinstale/compile apps com a base Expo existente; versões dos apps 0.3.0. Teste com duas contas fictícias, dois canais, entrada por aviso, opt-in, paginação, idempotência, bloqueio bilateral, denúncia, suspensão, logout, mudança de aplicativo e falha de rede. A API pode ficar temporariamente indisponível e nenhum envio deve ser marcado como registrado antes de resposta confirmada. Ainda não houve execução em dispositivos ou MySQL.


## Chat das transmissões (v0.15)

O chat está na Realtime API, sem novo serviço, banco ou dependência. Execute a migração de Realtime com serviços parados e backup dos bancos antes de atualizar; seis tabelas novas são criadas. Reinicie Realtime e Admin e recompile os dois apps. Não há alteração de configuração nem de credenciais.

| Método | Rota | Função |
|---|---|---|
| GET | /v1/realtime/rooms/:id/chat?before=CURSOR | até 50 comentários não removidos, permissões próprias, serverTime UTC e hasMore; sem cursor retorna os recentes |
| POST | /v1/realtime/rooms/:id/chat | body (até 500 caracteres), requestId UUID |
| PATCH | /v1/realtime/rooms/:id/chat/settings | criador da live, enabled boolean |
| POST | /v1/realtime/rooms/:id/chat/moderation | criador, messageId e action REMOVE/MUTE/UNMUTE |
| POST | /v1/realtime/rooms/:id/chat/report | participante admitido, messageId, category, detail |
| GET | /v1/realtime/admin/chat-reports | admin, paginação offset |
| POST | /v1/realtime/admin/chat-reports/:id/resolve | admin, reason, remove boolean |

Acesso: exige adulto verificado, sala LIVE ativa, canal ativo/verificado, nível de assinatura exigido e emissão prévia de token da sala (room_access). Emissão de token não comprova conexão WebRTC ativa; a interface normal só mostra chat quando conectada. Autorizações externas são consultadas antes da transação e não são atômicas entre serviços. Chamadas AUDIO/VIDEO não têm chat público. LiveKit continua com canPublishData=false; o chat usa API HTTP. O criador pode comentar mesmo quando pausa comentários de espectadores. Mute dura somente naquela sala, não impede assistir e não afeta mensagens privadas ou chamadas. Limite de 100 silenciamentos simultâneos, lista de silenciados disponível ao criador. Desde v0.16, remoção oculta o comentário das páginas públicas; não apaga a evidência do banco. A moderação, envio e encerramento usam a trava SQL da sala. Limites iniciais por conta: 15 comentários por minuto e 5 denúncias por minuto. Limites de operações confirmadas, não defesa integral de rede.

As respostas públicas não incluem UUID da conta nem e-mail: mostram Criador ou pseudônimo derivado do UUID da sala e conta; não é garantia de anonimato. O servidor guarda identificador do autor. Apenas mensagens de outros participantes podem ser denunciadas. Uma denúncia por categoria/autor/mensagem. Denúncia por ID conhecido continua possível após encerramento, para participante previamente admitido e adulto verificado. Admin pode consultar comentários denunciados e resolver com ou sem remoção; não possui rota para ler todo o histórico de lives. Resolução não suspende conta nem encerra live automaticamente. O chat não tem E2EE, anexos, links clicáveis, notificação por comentário ou histórico para espectadores após o fim da live. Dados são persistentes no SQL, inclusive mensagens removidas; falta política de retenção, limpeza, auditoria de acesso e proteção operacional para produção.

Nos apps, consulta a cada 5 s enquanto conectado à live e em primeiro plano; até 50 registros recentes não removidos. Mensagens antigas podem sair da janela flutuante sem serem exibidas em lives movimentadas; o histórico é paginado. Sem WebSocket, digitação, entrega garantida ou reação animada. Tentativa de envio com o mesmo texto na mesma tela reutiliza requestId após falha. Mudança de tela perde intenção e rascunho. Falha de consulta oculta comentários; desconexão desmonta chat. A API é autoritativa e não envia mensagens diretamente pelo transporte LiveKit.

Homologação: crie live fictícia, abra com duas contas adultas verificadas, teste assinatura, token, tentativa de acesso a chamada privada, pausa, mute/unmute, remoção, retry, limite de envio, denúncias após fim, resolução no Admin, revogação, encerramento e perda de conexão. Teste migração em MySQL/MariaDB e concorrência de envio/encerramento. Nenhum teste nativo ou SQL integrado foi realizado nesta entrega.

## Experiência de live em tela cheia (v0.16)

A experiência aprovada utiliza vídeo em toda a área segura, cabeçalho flutuante, contagem local de participantes conectados (inclui criador), comentários sobrepostos (quatro por vez, oito segundos, fade nos últimos dois) e campo de comentário inferior. O histórico abre por gesto de deslizar para cima na área de comentários, sem botão dedicado, com ação de acessibilidade quando a área estiver vazia. O histórico é paginado; deslizar o cabeçalho para baixo ou tocar Fechar retorna à sobreposição. Long press no comentário flutuante abre opções, toque no histórico seleciona comentário. Os controles de moderação permanecem disponíveis ao criador. Ao perder conexão, chat desmonta; falha de consulta limpa os dados exibidos. Não há cache persistente.

A API GET chat aceita before como string decimal positiva de até 20 dígitos (BIGINT UNSIGNED); comparação SQL por CAST, sem perda de precisão. Retorna serverTime UTC, hasMore e no máximo 50 comentários não removidos, ordenados por seq crescente. Cada página reconsulta autorização e remoções; o app reconsulta a página aberta a cada 5 segundos. Moderadores mantêm evidência denunciada no Admin. O endpoint GET /v1/channels/:id acrescenta following, boolean da relação própria. A interface permite Seguir somente ao espectador de live aberta que ainda não segue; o perfil de canal não muda. Não há alteração de chamada privada. Presentes, reações e compartilhamento ainda não implementados; a sinalização WebSocket foi adicionada na v0.17. Não exibimos botões sem função.

Atualização v0.15 -> v0.16: reinicie Channels e Realtime e recompile os aplicativos (0.4.0). Sem novas tabelas ou variáveis. Se vier de v0.14 ou anterior, execute antes a migração de v0.15. O overlay usa VideoTrack com objectFit cover e zOrder 0; valide sobreposição nativa, recorte, teclado e gestos nos dispositivos. Não houve compilação ou teste integrado com SQL/LiveKit. Testes puros de interface: npm run test:live dentro de cada app.

## Sinalização WebSocket do chat (v0.17)

O Gateway aceita upgrade somente em /v1/realtime/rooms/:id/chat/socket (UUID canônico, sem query string) e abre conexão para a Realtime API configurada. O cliente envia uma única mensagem JSON {type:"auth",token:"<Bearer da sessão>"} depois de abrir a conexão. O token não está no URL, não é persistido e não é registrado por este código; operadores devem evitar logging de payloads. A Realtime API consulta Identity, Channels, assinaturas e room_access antes de responder {type:"ready"}. Apenas salas LIVE ativas e adultos autorizados. O socket não permite enviar comentários, publicar mídia ou moderar. Alterações confirmadas no banco emitem apenas {type:"changed"} aos sockets da mesma sala; conteúdo, IDs de comentários e dados de participantes são consultados pela API HTTP autenticada. End encerra os sockets da live; a verificação periódica também fecha conexões inválidas. Nenhuma mensagem de chat é entregue diretamente pelo socket. O aviso genérico pode ser observado durante a janela entre verificações de acesso; não é garantia de revogação instantânea. A autorização HTTP permanece obrigatória e não depende do socket.

Os apps agrupam avisos recebidos em janelas de 250 ms e consultam o chat, inclusive a página de histórico aberta. Fallback: polling a cada 5 s sem socket autenticado, sincronização a cada 15 s com socket, reconexão exponencial de 1 a 15 s com jitter. Não há garantia de entrega instantânea ou de cada comentário flutuante; histórico paginado permanece no banco. O WebSocket é encerrado ao sair da live, perder conexão LiveKit ou ir ao segundo plano. Layout, fade de oito segundos, histórico por gesto, botão Seguir somente em live aberta e chamadas privadas permanecem como v0.16.

Dependência de backend: ws 8.23.1 fixada no package.json de `PriveHub Mobile/api`, com limite de payload 256 bytes, fragmentos/chunks/pongs limitados, compressão desativada, heartbeat 20 s, backpressure e limites de 100 conexões por processo, 50 autenticadas por live e duas por conta. Revalidação do socket aproximadamente a cada 10–15 s, quatro verificações simultâneas e até oito autenticações iniciais concorrentes; sob carga ou falha, a conexão pode ser fechada. Não substitui limitação de rede e monitoramento no proxy. Eventos ficam em memória: a entrega imediata pressupõe uma instância Realtime; várias instâncias necessitarão de barramento compartilhado. Nenhuma fila financeira, pagamento, reações ou presentes foi adicionada.

Atualização: pare os processos, execute npm install na pasta `PriveHub Mobile/api` (ou npm run manager -- install), reinicie Gateway e Realtime. Recompile os apps 0.5.0. Sem migração SQL adicional após v0.15. Em desenvolvimento loopback/emulador use WS pelo Gateway; em produção, use HTTPS/WSS com proxy reverso confiável que encaminhe upgrade exclusivamente pela rota autorizada, limite conexões e permita heartbeat. Não exponha a porta interna 8107. LiveKit continua usando seu próprio WebRTC/WSS. Testes: npm test em `PriveHub Mobile/api` após instalar dependências; testes live-socket-policy e live-socket-integration cobrem protocolo e ponte com servidores HTTP locais. Homologue com duas contas e duas salas fictícias, revogação, encerramento, moderação, falha de rede, perda de foreground e reconexão. A integração MySQL/LiveKit e compilação móvel ainda não foram executadas.

## Reações e catálogo de presentes (v0.18)

Reações gratuitas nas lives abertas e exclusivas, com animação flutuante e contador por transmissão. O espectador adulto admitido na sala ativa pode enviar HEART; o criador vê o total mas não pode enviar reações para a própria live. Pausar comentários também pausa novas reações, e silenciar um espectador bloqueia novas reações dele. As regras de acesso são as mesmas do chat. Não há reações nas chamadas privadas.

| Método | Rota | Resposta / corpo |
|---|---|---|
| GET | /v1/realtime/rooms/:id/chat | acrescenta hearts (inteiro acumulado) e canReact |
| POST | /v1/realtime/rooms/:id/chat/reaction | kind HEART, requestId UUID; accepted true |
| GET | /v1/realtime/rooms/:id/chat/gifts | catálogo TEST, purchaseEnabled false, items |

Cada reação é registrada uma vez por (room_id, account_id, request_id), com incremento do contador na mesma transação e trava da sala. Repetições do mesmo pedido não incrementam novamente. Limite de 20 novas reações por minuto por conta, e teto acumulado de 1 bilhão por live. A sinalização WebSocket já existente dispara a consulta autenticada após commit. O socket não transporta reações, saldo ou conteúdo; usa somente changed. No aplicativo, há no máximo 12 partículas simultâneas, até 5 novas por atualização, e a configuração de movimento reduzido é respeitada. O contador inicial não gera animações retroativas. Há pausa local de 1 segundo depois de cada tentativa; em falha o mesmo UUID é reutilizado enquanto a tela permanecer montada. O contador não representa pessoas únicas, e a animação não reproduz necessariamente cada reação em períodos movimentados.

Catálogo inicial ilustrativo: Rosa (5 créditos), Estrela (15), Coração (30), Coroa (100). Preços são inteiros definidos no servidor. O app consulta GET /v1/wallet/me para exibir availableCredits em modo TEST, sem armazenar saldo offline. Não existe rota de compra nesta versão, não são feitas reservas/débitos/transferências, não há saque nem moeda real. Na v0.18 o catálogo era somente leitura; na v0.19 o envio de teste passa a ser permitido. Não há ranking, metas, presentes animados, compras em pacote ou pagamentos. Antes de habilitar compra, implementar transações idempotentes entre Realtime e Wallet, reconciliação, compensação e autorização do beneficiário; não confiar em preços enviados pelo cliente.

Atualização v0.17 -> v0.18: pare os serviços, faça backup e execute a migração Realtime (cria live_reaction_totals e live_reaction_requests). Reinicie Realtime e recompile os dois apps (0.6.0). Sem serviços, portas, chaves ou dependências novas. A retenção dos registros de reação precisa ser definida antes de produção. Teste concorrência, duplicidade de requestId, silenciamento, pause, revogação, encerramento da sala e ausência de alterações no saldo. Execute npm test em `PriveHub Mobile/api` e npm run test:engagement nos apps com Node 22.6+. A compilação nativa, execução SQL e testes entre dispositivos continuam pendentes.

## Presentes com créditos de teste (v0.19)

O envio utiliza créditos fictícios existentes. Não há dinheiro real, recarga, saque, conversão monetária ou integração com provedor de pagamentos. Comissão segue PLATFORM_FEE_BPS do Wallet (padrão 1000 = 10%), com arredondamento para baixo por presente. Exemplo: Coração de 30 créditos, comissão 3, ganho do criador 27. Rosa de 5, comissão 0. O catálogo e os preços continuam definidos no servidor.

| Método | Rota pública | Contrato |
|---|---|---|
| GET | /v1/realtime/rooms/:id/chat/gifts | TEST, purchaseEnabled true, itens do catálogo |
| POST | /v1/realtime/rooms/:id/chat/gifts/send | giftId, expectedCredits, requestId UUID; gift com estado; HTTP 202 se pendente |
| GET | /v1/realtime/gifts/mine?offset=0&roomId=UUID | recibos próprios, roomId opcional, pending global da conta |
| GET | /v1/realtime/rooms/:id/chat | acrescenta gifts, até cinco eventos recentes liquidados, sem UUID de autor |

O servidor só admite intenção nova de espectador adulto admitido, em live ativa autorizada, sem silenciamento e com comentários abertos. Não compra para o próprio canal. Confirma preço esperado; corpo não informa beneficiário, comissão ou valor arbitrário. Limita a cinco intenções por minuto por conta, com uma única pendência global protegida por índice UNIQUE. RequestId é único por pagador; replay de mesmo payload consulta resultado, divergência retorna conflito. O prazo é de no máximo 45 segundos e nunca ultrapassa expiração original da sala. Uma intenção já admitida pode ser liquidada se a live for encerrada antes do término da janela; não há revogação instantânea entre bancos.

Realtime persiste a intenção antes da chamada Wallet. Um único pedido de débito é iniciado após commit, com sessão Bearer atual e segredo interno do serviço. Wallet revalida pagador/criador e usa registro exclusivo por referenceId para serializar cobrança e expiração. Uma transação SQL cria reserva e liquida imediatamente, usando o ledger de partidas dobradas, e grava recibo SETTLED junto com os lançamentos; não deixa reserva intermediária confirmada. Saldo insuficiente ou limite contábil faz rollback ao savepoint e grava DECLINED sem lançamentos. A rota de status interna, sem Bearer, não debita nem liquida: apenas consulta/cria o marcador e fecha como EXPIRED quando o prazo passa. O segredo WALLET_REALTIME_KEY autoriza esse escopo; não exponha /internal no Gateway.

Se resposta, commit ou conexão for incerta, a interface não presume sucesso ou falha. Worker Realtime consulta até oito pendências a cada ciclo de cinco segundos, com duas consultas concorrentes. Só consulta status, nunca repete débito e nunca guarda token de sessão no SQL. Se o pedido inicial não chegou ao Wallet, o marcador expira sem cobrança. A trava Wallet impede débito após expiração. Uma indisponibilidade prolongada mantém PENDING e impede novas compras até reconciliação; relógios UTC das duas bases precisam estar sincronizados. Uma compra confirmada gera evento na live por sinalização já existente; recibos podem ser consultados mesmo após a live. Não existe garantia de que cada evento visual seja exibido. Não há devolução automática, ajuste retroativo de comissão, metas, ranking ou dinheiro real.

Atualização v0.18 -> v0.19: pare serviços, faça backup, execute migrate em Wallet e Realtime (uma tabela nova em cada banco). Adicione WALLET_URL=http://127.0.0.1:8106 e WALLET_REALTIME_KEY ao .env de Realtime, copiando privadamente o valor já existente no Wallet; não gere uma chave diferente nem exponha segredos. Manager atualizado para validar a chave compartilhada. Reinicie os serviços e recompile apps 0.7.0. Sem dependências adicionais. Execute npm test e, no Wallet, npm run reconcile (agora verifica recibos e reservas liquidadas). Homologue em bancos reais: saldo insuficiente, concorrência, requestId repetido, perda de resposta após commit, reinício antes e depois de debit/settle, corrida expiração/cobrança, mudanças de acesso, encerramento, clocks divergentes e reconciliação. Teste isolamento de recibos e ausência de débitos no status. Use somente contas e créditos fictícios. Ainda não foi executado com MySQL ou dispositivos; não habilite uso real.

## Instalação local, sem Docker

1. Instale Node.js 22+ e MySQL 8+ ou MariaDB 10.6+. Crie dois bancos e dois usuários dedicados. Exemplo SQL, executado por um administrador do MySQL em ambiente de teste (substitua as senhas; não reutilize os exemplos):

    CREATE DATABASE privehub_identity CHARACTER SET utf8mb4;
    CREATE DATABASE privehub_channels CHARACTER SET utf8mb4;
    CREATE USER 'privehub_identity'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_1';
    CREATE USER 'privehub_channels'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_2';
    GRANT ALL PRIVILEGES ON privehub_identity.* TO 'privehub_identity'@'localhost';
    GRANT ALL PRIVILEGES ON privehub_channels.* TO 'privehub_channels'@'localhost';

Ajuste a parte host das contas SQL conforme a configuração do servidor. Restrinja a conta ao banco correspondente; após a migração, considere um usuário separado apenas com permissões DML para execução normal.

2. Em `PriveHub Mobile/api/`, execute npm install. Não é necessário instalar dependências em cada serviço; a resolução Node usa node_modules da raiz `PriveHub Mobile/api`. Node e mysql2 são dependências comuns. Realtime instala adicionalmente livekit-server-sdk em sua pasta.

3. Copie .env.example para .env dentro de cada pasta services/identity, services/channels e services/gateway. Defina senhas SQL. Gere dois segredos diferentes com:

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

Repita o comando. INTERNAL_KEY deve ser igual em identity e channels; GATEWAY_KEY deve ser igual em identity e gateway. Nunca inclua esses valores no aplicativo. .env não deve ir ao GitHub.

4. Em `PriveHub Mobile/api/services/identity` e `PriveHub Mobile/api/services/channels`, execute npm run migrate uma vez em cada pasta. Os scripts criam tabelas sem apagar dados; não são um sistema de migração de versões completo. As duas bases são independentes da edição PHP.

5. Crie o primeiro administrador em services/identity. A senha é lida da entrada padrão; use um meio local seguro sem colocar a senha no histórico do shell. No terminal interativo, execute:

    npm run admin:create -- admin@seudominio.com "Administrador"

Digite a senha de 12 a 128 bytes e termine a entrada (Ctrl+D no Linux/macOS, Ctrl+Z e Enter no Windows). O terminal pode ecoar a senha; use uma sessão privada ou redirecione de uma entrada protegida. Não use senha de exemplo. A API pública não cria contas administrativas.

6. Abra dez terminais, um em cada pasta de serviço (inclua content, media, subscriptions, wallet, realtime, notifications e messaging; veja a configuração abaixo). Execute npm start em cada um. A API local fica em http://127.0.0.1:8100. Consulte /health no gateway e as portas internas separadamente para diagnosticar o banco. Use HTTP local apenas para testes fictícios. Para acesso em celular ou produção, configure um proxy reverso TLS para o gateway, firewall e supervisão de processos. Não abra os serviços diretamente. Se o proxy local sobrescrever X-Forwarded-For com um único IP real, configure TRUST_LOCAL_PROXY=true no gateway; do contrário mantenha false. Sem isso, o rate limit pode agrupar usuários do mesmo proxy.

## Adição do serviço Content (v0.2)

Crie um terceiro banco exclusivo e usuário dedicado, da mesma forma que os anteriores:

    CREATE DATABASE privehub_content CHARACTER SET utf8mb4;
    CREATE USER 'privehub_content'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_3';
    GRANT ALL PRIVILEGES ON privehub_content.* TO 'privehub_content'@'localhost';

Copie services/content/.env.example para .env e preencha as credenciais. Gere um terceiro segredo aleatório, CONTENT_KEY, igual em channels e content, diferente de INTERNAL_KEY e GATEWAY_KEY. Atualize os .env existentes (não substitua as senhas). INTERNAL_KEY continua igual ao de identity. No gateway, CONTENT_URL aponta para http://127.0.0.1:8103. Execute npm run migrate dentro de services/content e npm start. Reinicie channels e gateway para carregar o novo endpoint. Não exponha a porta 8103.

O Content consulta Identity para sessões e Channels para propriedade, situação do canal, verificação do criador e níveis ativos. Não lê os bancos dos demais serviços. Álbuns são agrupamentos de publicações de um canal, gerenciados pelo proprietário. O feed público pode ser filtrado por albumId e não expõe rascunhos, contagens ou títulos exclusivos. A listagem/renomeação de álbuns é privada nesta etapa.

Cada publicação possui FREE (gratuita), PROMOTIONAL (divulgação gratuita, sem impulsionamento pago) ou EXCLUSIVE (nível mínimo ativo do próprio canal). O feed de adultos verificados retorna FREE, PROMOTIONAL e EXCLUSIVE publicados quando existe assinatura vigente do próprio canal com nível suficiente. Proprietário autorizado e administrador também podem inspecionar posts diretamente. Nenhum nível informado pelo aplicativo é aceito como autorização. O upload de mídia está disponível na v0.3; não há pagamento ainda.

Fluxo: DRAFT → PENDING → PUBLISHED ou REJECTED; o criador pode arquivar e editar novamente, mas um post REMOVED não pode ser republicado. A revisão administrativa recebe uma razão, e o envio exige confirmação de direitos e referência opaca de consentimento. A referência não é prova por si só; o administrador deve verificar idade, identidade, consentimento e direitos fora da API antes de aprovar. Não use dados pessoais sensíveis como referência. Conteúdo real deve aguardar mecanismos operacionais de verificação, denúncia e remoção adequados. Denúncias de AGE/CONSENT recebem prioridade na fila; a remoção é administrativa, não automática. O mesmo usuário só registra uma denúncia por categoria e post; não há denúncia anônima nesta fase. Curtidas são idempotentes. Alterações de post exigem revision para impedir sobrescrita concorrente.

| Método | Rota | Acesso / corpo |
|---|---|---|
| GET | /v1/content/feed?promotional=true&offset=0 | adulto verificado; filtro promocional opcional |
| GET | /v1/content/channels/:id/posts?albumId=... | adulto verificado; feed do canal |
| GET | /v1/content/channels/:id/manage | proprietário; filtro status e offset |
| GET / POST | /v1/content/channels/:id/albums | proprietário; POST: title |
| PATCH | /v1/content/channels/:id/albums/:albumId | proprietário; title |
| POST | /v1/content/channels/:id/posts | proprietário; title, body, visibility, albumId, minimumLevel, rightsConfirmed, consentReference |
| GET | /v1/content/posts/:id | acesso efetivo ou proprietário/admin |
| PATCH | /v1/content/posts/:id | proprietário; campos do POST e revision |
| POST | /v1/content/posts/:id/submit | proprietário; revision |
| POST | /v1/content/posts/:id/archive | proprietário; revision |
| POST / DELETE | /v1/content/posts/:id/like | adulto autorizado |
| POST | /v1/content/posts/:id/report | adulto autorizado; category, detail |
| GET | /v1/content/admin/review | admin; fila de revisão |
| POST | /v1/content/posts/:id/moderation | admin; decision (APPROVE, REJECT, REMOVE), reason, revision |
| GET | /v1/content/admin/reports | admin; denúncias abertas |
| POST | /v1/content/admin/reports/:id/resolve | admin; reason |

Teste com dados fictícios e contas distintas: não permita editar canal alheio, usar álbum de outro canal, publicar sem revisão, revelar post exclusivo por ID direto, mostrar canal suspenso, aprovar a própria publicação, reverter REMOVED ou resolver denúncias sem admin. A validação de permissão interserviços é por solicitação; não há garantia de atomicidade distribuída.

## Adição do serviço Media (v0.3)

Crie mais um banco e um usuário dedicado, sem acesso a outros bancos:

    CREATE DATABASE privehub_media CHARACTER SET utf8mb4;
    CREATE USER 'privehub_media'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_4';
    GRANT ALL PRIVILEGES ON privehub_media.* TO 'privehub_media'@'localhost';

Copie services/media/.env.example para .env e preencha as credenciais. Gere MEDIA_KEY com o mesmo comando de geração de segredo, independente das chaves existentes. Defina a mesma MEDIA_KEY em content e media. MEDIA_URL em content e gateway aponta para http://127.0.0.1:8104. CONTENT_URL em media aponta para a porta 8103. Execute npm run migrate em content novamente (adiciona a tabela post_media sem apagar dados) e em media. Inicie media e reinicie content/gateway.

MEDIA_ROOT deve ficar fora de qualquer raiz pública e de aliases ou volumes servidos pelo proxy. A pasta padrão private-storage/ é criada automaticamente e ignorada pelo Git. Em Linux, use permissões 0700 na pasta e uma conta de serviço dedicada; no Windows, restrinja as ACLs. Não coloque arquivos reais no repositório. Para mover o servidor, copie os bancos e o diretório privado com consistência, preserve as chaves e proteja backups. Não configure um servidor de arquivos estáticos apontando para MEDIA_ROOT. As portas internas continuam privadas.

### Upload e publicação

1. Crie o post de rascunho em Content.
2. Envie um arquivo por POST /v1/media/posts/:postId/files. Use Authorization: Bearer (token da sessão), Content-Type real do arquivo e Content-Length conhecido. O corpo é binário bruto, sem multipart, JSON ou base64.
3. O servidor retorna file.id, MIME, tamanho, URL e attached:false. O arquivo ainda não está acessível pelo endereço de entrega. Liste os uploads existentes com GET /v1/media/posts/:postId/files?offset=0.
4. Vincule o ID com POST /v1/content/posts/:postId/media e JSON { "mediaId": "UUID", "revision": 1 }. Use a revisão atual do post. O Content verifica propriedade e existência do arquivo no Media, depois vincula em transação com revisão otimista. Cada novo vínculo incrementa a revisão e mantém o post em DRAFT.
5. Para desvincular, DELETE /v1/content/posts/:postId/media/:mediaId com JSON { "revision": 2 }. Só é permitido em estado editável; o arquivo físico permanece privado.
6. Envie o rascunho à revisão administrativa. O administrador pode acessar os anexos do post pelo endpoint de detalhe. Uma vez em PENDING ou PUBLISHED, os vínculos não mudam. Para editar, arquive e reenvie para revisão.

| Método | Rota | Função |
|---|---|---|
| POST / GET | /v1/media/posts/:postId/files | upload binário / listagem privada do criador |
| POST | /v1/content/posts/:postId/media | vincular mídia ao rascunho |
| DELETE | /v1/content/posts/:postId/media/:mediaId | desvincular |
| GET / HEAD | /v1/media/files/:mediaId | entrega binária, Authorization obrigatório |

GET /v1/content/posts/:id retorna media com os IDs e caminhos relativos dos anexos autorizados. A mídia exige Bearer em cada GET, HEAD ou Range; não envie o token na URL. Copiar o endereço não concede acesso. O app deverá incluir Authorization no player e nas requisições de imagem. A inspeção do tipo MIME pode usar HEAD. Um Range único (por exemplo bytes=0-1023) retorna 206, intervalo inválido 416, e um GET sem Range retorna 200. Arquivos exclusivos exigem assinatura vigente e nível suficiente do canal, validados pelo Content a cada nova requisição. Moderadores podem acessar anexos removidos para revisão; o criador não pode abrir os arquivos de posts removidos.

### Limites e segurança

- JPEG, PNG, WebP, MP4 e WebM (subconjunto de marcas/assinaturas de container). Validação inicial por assinatura binária, não pelo nome; extensão original não é armazenada. Não é decodificação integral, antivírus, transcodificação, análise de metadados ou validação de codec. Arquivos malformados ou com cabeçalho falsificado podem escapar dessa verificação. Use somente arquivos fictícios no desenvolvimento; antes de produção, implemente inspeção isolada e revisão real de mídia.
- Streaming com contrapressão, nome aleatório, SHA-256 e registro de tamanho. MAX_UPLOAD_BYTES=0 não impõe um teto fixo de tamanho na aplicação; configure limite se necessário. MAX_CONCURRENT_UPLOADS=4 limita a quantidade de envios ativos por processo. TRANSFER_TIMEOUT_MS (padrão 30 minutos) limita tempo de requisição; proxy, rede, disco e sistema operacional também impõem limites. Não há retomada de upload, quota por criador, thumbnails, HLS ou CDN nesta versão.
- O upload precisa declarar o comprimento correto. Não exponha o armazenamento diretamente; a autorização consulta Identity, Content e Channels. Suspensão, remoção, arquivamento e logout bloqueiam novas requisições, não necessariamente uma transferência já em andamento. Não é DRM.
- Arquivos enviados mas não vinculados, desvinculados ou órfãos após falha de SQL permanecem privados. Não existe limpeza automática ou exclusão física pela API nesta versão; monitore espaço e defina processo seguro de retenção/remoção antes de produção. Nunca apague arquivos de evidência ou de posts ativos sem procedimento administrativo apropriado.
- Configure proxy reverso HTTPS para streaming, sem servir a pasta privada. Ajuste buffering e limites de corpo/timeout de acordo com o host. O gateway repassa apenas as rotas binárias previstas e cabeçalhos selecionados; não repassa /internal.

## Adição do serviço Subscriptions (v0.4)

Crie um banco e usuário dedicados:

    CREATE DATABASE privehub_subscriptions CHARACTER SET utf8mb4;
    CREATE USER 'privehub_subscriptions'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_5';
    GRANT ALL PRIVILEGES ON privehub_subscriptions.* TO 'privehub_subscriptions'@'localhost';

Copie services/subscriptions/.env.example para .env. Configure banco, IDENTITY_URL, CHANNELS_URL e INTERNAL_KEY existente. Gere dois novos segredos diferentes: SUBSCRIPTION_CHANNEL_KEY, compartilhado apenas entre subscriptions e channels; SUBSCRIPTION_CONTENT_KEY, compartilhado entre subscriptions e content. Configure ambos os arquivos .env correspondentes, SUBSCRIPTIONS_URL no content e gateway (http://127.0.0.1:8105). Execute npm run migrate no novo serviço, inicie-o e reinicie channels, content e gateway. Não exponha portas internas.

### Ciclo de acesso

- Cada usuário tem uma assinatura por canal, sem limite de canais definido no aplicativo. O nível pertence ao canal e o preço, nome e moeda do plano são fotografados no início do período. O nível é cumulativo dentro daquele canal. Planos arquivados não recebem novas assinaturas; períodos já concedidos mantêm seus níveis até vencer ou ser revogados, desde que conta e canal permaneçam autorizados.
- A assinatura de plano de preço zero é voluntária e dura 30 dias. Depois de expirar, pode ser iniciada novamente com novo requestId. A assinatura gratuita revogada não pode ser reativada pelo membro. Não há renovação automática, mudança de plano durante período ativo ou cobrança real.
- Cortesia administrativa por 1 a 365 dias exige conta adulta verificada, plano e canal ativos e motivo. Não é compra, não gera saldo, repasse, comissão ou comprovante de pagamento. Um administrador não pode conceder a si mesmo ou em seu próprio canal. O criador não pode conceder acesso diretamente.
- Cancelamento registra a intenção de não renovar, preservando o acesso até a expiração (não há renovação automática nesta fase). Revogação administrativa bloqueia imediatamente novas consultas; a assinatura vencida não depende de tarefa agendada. Horários são UTC, comparados com o relógio do banco. Revogação de acesso não interrompe necessariamente bytes já em transmissão.
- Operações usam requestId (UUID por intenção) com registro de auditoria e trava SQL; replays não criam períodos adicionais. Cancelamento e revogação exigem a revisão atual. Replays retornam o estado mais recente, não uma cópia histórica. Após alteração de plano/canal, uma repetição pode ser rejeitada pela validação de elegibilidade.
- A API Content consulta direitos reais por canal em cada solicitação de post exclusivo, inclusive mídia, curtida e denúncia. O gateway não aceita rotas internas. Se Subscription estiver indisponível, consultas que dependem de assinatura falham sem conceder acesso. Posts de terceiros, removidos, canal suspenso e contas sem verificação não são liberados. O feed tem paginação sobre candidatos, podendo retornar páginas curtas/vazias com nextOffset, sem serializar conteúdo oculto; scope=free restringe o feed a conteúdo gratuito/promocional. A checagem interserviços não é uma transação distribuída.

| Método | Rota | Acesso / corpo |
|---|---|---|
| GET | /v1/subscriptions/mine?offset=0 | usuário; próprias assinaturas |
| POST | /v1/subscriptions/free | usuário; channelId, planId, requestId |
| GET | /v1/subscriptions/:id | titular |
| POST | /v1/subscriptions/:id/cancel | titular; requestId, revision |
| GET | /v1/subscriptions/channels/:channelId | criador proprietário; lista do próprio canal |
| GET | /v1/subscriptions/admin?channelId=... | admin; filtro opcional |
| POST | /v1/subscriptions/admin/grant | admin; accountId, channelId, planId, days, reason, requestId |
| POST | /v1/subscriptions/admin/:id/revoke | admin; reason, requestId, revision |

Teste com dados fictícios: assine gratuitamente dois canais, compare níveis, confirme isolamento entre canais, recuse plano pago no endpoint gratuito, verifique expiração, revogação, cancelamento, tentativa de repetição, acesso direto a mídias, suspensão de conta/canal e indisponibilidade do serviço. Não conceda cortesia sem autorização administrativa. Não utilize dados de clientes ou valores reais até a homologação.

## Adição do serviço Wallet (v0.5)

Crie um banco de teste dedicado, com usuário exclusivo:

    CREATE DATABASE privehub_wallet CHARACTER SET utf8mb4;
    CREATE USER 'privehub_wallet'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_6';
    GRANT ALL PRIVILEGES ON privehub_wallet.* TO 'privehub_wallet'@'localhost';

Copie services/wallet/.env.example para .env. Configure banco e INTERNAL_KEY (o mesmo de Identity); gere dois novos segredos, WALLET_SUBSCRIPTION_KEY e WALLET_REALTIME_KEY, distintos entre si e das chaves existentes. Não coloque essas chaves nos aplicativos. Execute npm run migrate e npm start em services/wallet. Configure WALLET_URL=http://127.0.0.1:8106 no gateway e reinicie-o. O serviço exige WALLET_MODE=TEST e recusa iniciar com outro modo. Use apenas banco e dados fictícios. A porta 8106 permanece interna.

### Modelo de contabilidade

A unidade é crédito inteiro fictício, sem taxa de conversão para moeda. Não há PIX, cartão, recarga real, saque, transferência entre usuários ou repasse bancário. Cada conta possui saldos separados: USER (disponível), CREATOR (ganhos fictícios); HOLD representa reserva por operação, PLATFORM representa comissão e ISSUER é a contrapartida da emissão de teste. Apenas ISSUER pode ser negativo. Cada operação gera dois ou mais lançamentos cuja soma é zero. O saldo é atualizado na mesma transação, com bloqueios em ordem estável, limite seguro de saldo (10^12 créditos) e rejeição de saldo insuficiente. O limite por operação é de dez milhões de créditos fictícios.

PLATFORM_FEE_BPS configura comissão em pontos-base, 1000 = 10% por padrão ilustrativo, não decisão comercial definitiva. A reserva congela a taxa e o valor da comissão. Arredondamento para baixo em créditos inteiros; o restante vai para a conta CREATOR. Exemplo: 100 créditos, 10 de comissão, 90 de ganho fictício. Ganho não pode ser gasto como saldo USER.

O administrador pode emitir ou retirar créditos de teste de outro usuário adulto verificado mediante motivo. Não pode ajustar sua própria conta nem retirar mais do que o saldo disponível. Ajustes e operações usam requestId UUID, chave idempotente por ator administrativo ou serviço e hash de payload. Repetição idêntica não duplica o lançamento; reutilização com outros dados retorna conflito. Em reservas, referência única por serviço impede reserva duplicada por negócio. Os lançamentos não têm endpoint de edição ou exclusão; isso não impede alterações diretas por alguém com privilégios SQL. Em produção, use permissões restritas, auditoria independente, backups e segregação de funções.

| Método | Rota pública | Acesso |
|---|---|---|
| GET | /v1/wallet/me | usuário adulto; saldos próprios |
| GET | /v1/wallet/history?offset=0 | usuário adulto; extrato próprio |
| POST | /v1/wallet/admin/issue | admin; accountId, amount, reason, requestId |
| POST | /v1/wallet/admin/burn | admin; accountId, amount, reason, requestId |
| GET | /v1/wallet/admin/operations | admin; operações |
| GET | /v1/wallet/admin/operations/:id | admin; detalhes e lançamentos |
| GET | /v1/wallet/admin/holds | admin; reservas e situação |

### Contrato interno reservado para integração futura

A API Wallet aceita chamadas somente de serviços confiáveis com cabeçalhos X-PriveHub-Wallet-Service (SUBSCRIPTION ou REALTIME) e X-PriveHub-Wallet-Key (chave do respectivo serviço). A criação também exige Authorization: Bearer do pagador; valor e beneficiário devem ser calculados e verificados pelo serviço chamador, nunca encaminhados diretamente do aplicativo. O Wallet verifica a sessão, titularidade do pagador e aprovação do criador. O gateway não encaminha /internal.

| Método | Rota interna | Dados |
|---|---|---|
| POST | /internal/wallet/holds | referenceId, requestId, payerId, creatorId, amount |
| GET | /internal/wallet/holds/:id | consultar reserva do próprio serviço |
| POST | /internal/wallet/holds/:id/settle | requestId; confirma e distribui |
| POST | /internal/wallet/holds/:id/release | requestId; devolve ao pagador |

Fluxo: HELD → SETTLED ou RELEASED, sem retorno automático a HELD. O valor é debitado do saldo disponível na reserva, liquidado uma vez ou devolvido integralmente. Repetições idênticas retornam estado atual sem novo lançamento. Não há estorno de liquidação, reserva parcial ou expiração automática nesta etapa. A reserva não libera uma assinatura nem inicia uma chamada. A integração precisa de pedido durável, preço autoritativo, processamento idempotente, recuperação de falhas e compensações; não faça uma chamada de cobrança a partir do aplicativo. Planos pagos continuam indisponíveis pela API Subscription. A API Realtime existe na v0.6, mas opera sem cobranças. Nunca use a carteira de teste para compra de créditos reais.

### Reconciliação

Em services/wallet, execute npm run reconcile. O comando usa snapshot de leitura consistente e verifica saldo por conta versus soma dos lançamentos, operações balanceadas e saldos das reservas. Retorna código diferente de zero se encontrar inconsistências. Não altera dados nem corrige divergências automaticamente. Monitore reservas pendentes; ainda não existe rotina de recuperação de pedidos. Teste em SQL real operações concorrentes, falhas intermediárias e retries antes de qualquer uso. O modo atual não é uma carteira financeira homologada.

## Adição do serviço Realtime (v0.6)

Crie banco e usuário independentes:

    CREATE DATABASE privehub_realtime CHARACTER SET utf8mb4;
    CREATE USER 'privehub_realtime'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_7';
    GRANT ALL PRIVILEGES ON privehub_realtime.* TO 'privehub_realtime'@'localhost';

Instale o servidor LiveKit localmente, sem Docker obrigatório, seguindo https://docs.livekit.io/transport/self-hosting/ . Use uma instância isolada para esta plataforma. O SDK Node controla salas; não substitui o servidor de mídia. Consulte https://docs.livekit.io/reference/server-sdk-js/ . O arquivo `PriveHub Mobile/api/services/realtime/livekit.example.yaml` é um exemplo local e precisa de credenciais próprias. Não use --dev, pois as configurações de segurança e credenciais devem ser explícitas. O servidor precisa de room.auto_create: false; a variável LIVEKIT_AUTOCREATE_DISABLED=true é uma declaração do operador, não uma verificação remota do YAML. Teste que token sem roomCreate não recria sala encerrada. Não habilite egress/gravação ou serviços SIP para esta etapa.

Em services/realtime execute npm install, copie .env.example para .env, configure banco, INTERNAL_KEY, URLs, LIVEKIT_API_KEY/SECRET e LIVEKIT_URL (HTTP loopback ou HTTPS) e LIVEKIT_PUBLIC_URL (WS loopback ou WSS). O app móvel precisa conseguir alcançar o endereço público WSS; loopback no celular aponta para o próprio aparelho. Gere REALTIME_CHANNEL_KEY e REALTIME_SUBSCRIPTION_KEY distintos, e compartilhe cada um somente com o serviço correspondente. Configure ambos também em channels e subscriptions, respectivamente. Configure REALTIME_URL no gateway. Execute npm run migrate e npm start em realtime; reinicie channels, subscriptions e gateway. As APIs internas continuam restritas a loopback. Use proxy TLS e portas de mídia documentadas pelo LiveKit para acesso remoto; não publique a API SQL/interna. Não use dados, imagens ou chamadas reais: REALTIME_MODE=TEST é obrigatório.

### Lives e chamadas

- Live: criador aprovado de canal ativo, declaração de consentimento/direitos, acesso gratuito (minimumLevel=0) ou nível mínimo de assinatura. Somente o host publica câmera/microfone; espectadores só recebem mídia. O feed consulta o LiveKit e mostra salas autorizadas quando o host estiver conectado e publicar uma faixa de áudio/vídeo não silenciada. Criar sala vazia não significa transmissão. Limite inicial de 30 espectadores (configurável de 1 a 99); máximo 2 horas por sessão. Várias salas independentes podem existir em canais diferentes. Sem gravação, RTMP/OBS, chat ou HLS nesta etapa.
- Chamada: criador configura disponibilidade, áudio/vídeo e nível mínimo. Usuário adulto verificado solicita com consentConfirmed=true; convite dura 60 s, criador aceita expressamente ou recusa. Sala privada com máximo 2 participantes. Áudio permite somente microfone; vídeo permite câmera e microfone. Não há captura obrigatória. Duração máxima 30 min; chamada sem cobrança. Uma conta só pode ocupar uma sessão de publicação/chamada por vez (inclusive convites pendentes); espectadores de lives não ocupam esse slot. Intervalo de 2 min por par/canal entre convites. Bloqueio entre contas impede novas chamadas e solicita encerramento das atuais. Sem notificações push; app poderá consultar incoming e a caixa Notification. Não há agenda nesta etapa.
- A API gera tokens de ingresso de 60 s para uma sala específica e identidade derivada da sessão, sem poderes de criar, gravar ou administrar salas. O LiveKit pode renovar tokens em conexões existentes; TTL não encerra conexão. Tokens self-hosted já emitidos podem ser reutilizados enquanto válidos, portanto o servidor deve desativar criação automática. A API não emite novo token para sala encerrada, conta inelegível ou acesso revogado. Identidades são UUIDs, não e-mail, mas participantes poderão ver identificadores LiveKit. A mídia usa a proteção padrão do transporte LiveKit; não há criptografia ponta a ponta configurada.
- Encerrar altera SQL primeiro e solicita remoção da sala LiveKit. Se o servidor de mídia falhar, cleanupPending indica trabalho pendente; a rotina periódica tenta novamente. A checagem rotativa (a cada 10 s, até 20 salas por ciclo, lotes de quatro) verifica validade, canal, contas e assinaturas, remove participantes inelegíveis ou encerra sala. Não é revogação instantânea: atraso depende de carga, falhas e conexões/tokens existentes. Se Realtime parar, a checagem para. Em produção, supervisione processo, alertas, controle de emergência externo e teste o comportamento de revogação. A criação de sala e SQL não são uma transação distribuída; a rotina também tenta remover salas órfãs antigas na instância dedicada. Não reutilize nomes de salas.
- Denúncias por participantes ou usuários com token previamente emitido; filas administrativas priorizam idade/consentimento e admin pode encerrar salas. Declaração de consentimento não verifica identidade nem consentimento real de terceiros. Antes de uso real implemente verificação, procedimentos de denúncia/remoção e moderação em tempo real, proteção de dados, limites contra abuso e testes de segurança. Admin não recebe token para entrar em chamada de terceiros.

| Método | Rota | Acesso / corpo |
|---|---|---|
| GET | /v1/realtime/lives | adulto verificado; feed de lives autorizadas |
| GET / PATCH | /v1/realtime/channels/:id/availability | GET adulto; PATCH dono, available, allowAudio, allowVideo, minimumLevel |
| POST | /v1/realtime/channels/:id/live | dono; title, minimumLevel, requestId, rightsConfirmed:true |
| POST | /v1/realtime/channels/:id/call | adulto; kind AUDIO/VIDEO, requestId, consentConfirmed:true |
| GET | /v1/realtime/calls/incoming | criador; convites pendentes |
| GET | /v1/realtime/rooms/mine | titular; histórico das próprias salas |
| GET | /v1/realtime/rooms/:id | participantes, admin ou espectador autorizado de live |
| POST | /v1/realtime/rooms/:id/accept | host; consentConfirmed:true |
| POST | /v1/realtime/rooms/:id/decline | host |
| POST | /v1/realtime/rooms/:id/token | participante autorizado; retorna url, token, expiresIn |
| POST | /v1/realtime/rooms/:id/end | host, convidado ou admin; reason opcional |
| POST | /v1/realtime/rooms/:id/report | participante ou espectador com acesso registrado; category, detail |
| POST / DELETE | /v1/realtime/blocks/:accountId | bloqueio de chamadas |
| GET | /v1/realtime/admin/rooms | admin |
| GET | /v1/realtime/admin/reports | admin |

Teste local com usuários fictícios: canal suspenso, plano insuficiente, espectadores sem permissão de publicar, chamada antes/depois de aceitação, terceiro bloqueado, áudio sem câmera, cancelamento, fim de sala, reconexão com token antigo, falha de LiveKit/SQL, limpeza de órfãos e reinício. Não use créditos nem conecte pagamentos reais. O SDK e o servidor ainda precisam ser executados e homologados. Referência para criação automática e revogação: https://docs.livekit.io/intro/basics/rooms-participants-tracks/rooms/ e https://docs.livekit.io/frontends/reference/tokens-grants/ .

## Adição do serviço Notifications (v0.7)

Crie banco e usuário dedicados:

    CREATE DATABASE privehub_notifications CHARACTER SET utf8mb4;
    CREATE USER 'privehub_notifications'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_8';
    GRANT ALL PRIVILEGES ON privehub_notifications.* TO 'privehub_notifications'@'localhost';

Copie services/notifications/.env.example para .env e configure banco, INTERNAL_KEY e URLs. Gere quatro segredos distintos dos existentes. Compartilhe NOTIFICATION_CONTENT_KEY com NOTIFICATION_KEY do Content; NOTIFICATION_REALTIME_KEY com NOTIFICATION_KEY do Realtime; NOTIFICATION_SUBSCRIPTION_KEY com NOTIFICATION_KEY de Subscriptions; NOTIFICATION_CHANNEL_KEY com a chave de mesmo nome em Channels. Configure NOTIFICATIONS_URL=http://127.0.0.1:8108 no gateway e nos três produtores. Execute npm run migrate em notifications, content, subscriptions e realtime (adiciona notification_outbox, sem apagar tabelas). Reinicie os serviços alterados, incluindo channels e gateway. Os três produtores precisam de NOTIFICATION_KEY válida na inicialização. A indisponibilidade temporária do destino não impede a gravação dos eventos de negócio. Mantenha porta 8108 interna.

### Eventos e privacidade

| Evento | Destinatário | Validade |
|---|---|---|
| POST_PUBLISHED | seguidores adultos verificados; apenas FREE/PROMOTIONAL aprovados | 24 h |
| LIVE_STARTED | seguidores adultos verificados; apenas live gratuita efetivamente detectada | até o fim previsto, máximo 2 h |
| CALL_INVITED | criador convidado | 60 s |
| CALL_ACCEPTED | solicitante | 30 min |
| CALL_DECLINED | solicitante | 24 h |
| CALL_ENDED | participante(s) que não encerraram | 24 h |
| SUBSCRIPTION_STARTED | titular | 30 dias |
| SUBSCRIPTION_CANCELLED | titular | 30 dias |
| SUBSCRIPTION_REVOKED | titular | 30 dias |

As notificações são genéricas, com tipo, identificadores de canal/recurso e mensagem pré-definida. Não carregam fotos, títulos de conteúdo, mensagens privadas, documentos, tokens, valores ou dados de outras contas. Para evitar exposição de conteúdo exclusivo, não há fanout de posts exclusivos nem lives restritas nesta fase. O app precisa consultar a API de origem ao abrir o recurso: um aviso pode ficar desatualizado após fim da sala, retirada de conteúdo, bloqueio, revogação ou unfollow. A lista não concede autorização ao recurso. Não utilize o aviso como estado da chamada; consulte incoming/sala. Preferências de posts, lives e chamadas podem ser desativadas individualmente; avisos operacionais de assinatura permanecem ativos. Novos seguidores durante a entrega podem receber o aviso; fanout consulta seguidores atuais, não um snapshot histórico. A partir da v0.13, MESSAGE_RECEIVED é um aviso genérico para o destinatário da mensagem, sem texto ou nome do remetente.

### Entrega durável

Os produtores gravam a outbox na mesma transação do evento de negócio; LiveKit é consultado pelo worker de Realtime antes de registrar início efetivo da live. O worker tenta enviar lotes de até 20 a cada 2 segundos, com backoff de até 300 segundos em falhas; não reenvia após a validade. Notification recebe eventos por endpoint interno autenticado, valida tipo, fonte, destinatário e payload, persiste e confirma. A entrega para seguidores é paginada em lotes de 50 e idempotente por destinatário, fonte e evento. O processamento em background ocorre somente quando os processos estão rodando; não é uma garantia de latência ou entrega instantânea. Chamadas devem continuar usando polling de incoming como fonte autoritativa. Se houver indisponibilidade maior que a validade, o aviso pode expirar sem entrega. Não há limpeza automática de históricos/outbox nesta versão; defina política de retenção e monitoramento antes de produção.

| Método | Rota | Acesso / corpo |
|---|---|---|
| GET | /v1/notifications?offset=0&unread=true | usuário adulto; caixa própria, filtro opcional |
| GET | /v1/notifications/unread-count | usuário adulto; quantidade não lida |
| POST | /v1/notifications/:id/read | titular; marca uma notificação |
| POST | /v1/notifications/read-all | titular; marca avisos visíveis não lidos |
| GET / PATCH | /v1/notifications/preferences | titular; PATCH: posts, lives, calls (booleanos) |
| GET | /v1/notifications/admin/queue | admin; total pendente sem dados pessoais |

### Integração dos aplicativos (futura)

A caixa HTTP já permite polling enquanto o app está ativo. Para push em segundo plano, implementar registro de dispositivo autenticado, revogação de token no logout/troca de conta, consentimento explícito, entrega por FCM/APNs ou provedor compatível, expiração e deduplicação. O push deve conter apenas texto genérico e identificador opaco, sem conteúdo adulto, identidade de criadores ou dados de chamadas na tela bloqueada. Nenhum token de dispositivo ou credencial push é coletado nesta versão. Para uma chamada recebida fora do app, é necessário implementar e testar o fluxo nativo de notificação/chamada conforme as regras da plataforma. Não usar polling como garantia de chamada em segundo plano.

## Contrato inicial

As respostas das APIs são JSON, exceto a entrega binária de mídia. Envie Content-Type: application/json nos corpos. Após login, use Authorization: Bearer <token>. O token é opaco, armazenado apenas como hash no banco, dura 12 horas e não contém privilégios embutidos. Logout revoga o token. Ainda não há refresh token, recuperação de senha, confirmação de e-mail ou MFA. Use armazenamento seguro de tokens nos futuros apps.

| Método | Rota | Acesso / corpo |
|---|---|---|
| POST | /v1/identity/register | email, name, password, adultDeclared:true; cria conta pendente |
| POST | /v1/identity/login | email, password |
| GET | /v1/identity/me | sessão |
| POST | /v1/identity/logout | sessão |
| POST | /v1/identity/creator/request | conta adulta verificada |
| GET | /v1/identity/admin/reviews | admin, até 100 pendências |
| GET | /v1/identity/admin/accounts/:id | admin |
| POST | /v1/identity/admin/accounts/:id/review | admin; field, value, reference |
| GET | /v1/channels?q=&offset=0 | adulto verificado; canais visíveis |
| POST | /v1/channels | criador aprovado; handle, name, bio |
| GET | /v1/channels/mine | criador aprovado |
| GET | /v1/channels/following | adulto verificado |
| GET | /v1/channels/:id | adulto autorizado, proprietário ou admin |
| PATCH | /v1/channels/:id | proprietário; handle, name, bio |
| POST | /v1/channels/:id/plans | proprietário; name, description, priceCents, level |
| PATCH | /v1/channels/:id/plans/:planId | proprietário; name, description, priceCents, status |
| POST / DELETE | /v1/channels/:id/follow | seguir / deixar de seguir |
| GET | /v1/channels/admin | admin |
| POST | /v1/channels/:id/moderation | admin; status, reason |

Os preços de planos são em centavos de BRL, não são cobranças reais. Os níveis são independentes por canal, inteiros de 1 a 10, e não podem ser alterados depois de criar o plano; preço e descrição são editáveis. Assinaturas e permissões de conteúdo são gerenciadas pelo serviço Subscription, sem inferir acesso pelo seguimento de um canal. A cobrança real ainda não foi implementada.

Para teste da revisão, o campo field aceita age (VERIFIED, REJECTED, PENDING), creator (VERIFIED, REJECTED, PENDING, NONE) ou account (ACTIVE, SUSPENDED). reference deve ser uma referência opaca de um procedimento de revisão real (em desenvolvimento, use referências de dados fictícios). A API registra auditoria; não recebe documentos. Uma declaração 18+ não é prova de maioridade. Em produção, só aprove com verificação real apropriada. Não armazene imagens de documentos ou informações íntimas nessa referência. A perda da verificação adulta também retira a aprovação de criador e revoga sessões. Revisar a própria conta e alterar contas administrativas pela API não é permitido.

## Próximas etapas (não implementadas)

- Integração Wallet/Subscription e Wallet/Realtime: orquestração durável de pedidos, confirmação/reconciliação e compensação entre serviços; integração com provedor de pagamentos compatível, sem usar créditos de teste como dinheiro.
- Realtime: integração de cobrança por minuto no servidor, chat moderado, notificações push, moderação operacional, testes de revogação/segurança e escalabilidade.
- Expansão dos dois apps: homologação nativa LiveKit, reprodução de mídia no Studio, notificações push e testes de integração. O painel Admin web local foi iniciado na v0.9.
- Requisitos de produção: verificação de idade/identidade, consentimento e proteção de menores, denúncia, remoção rápida, interrupção de live, políticas de privacidade, backups, MFA administrativa, monitoramento e revisão de segurança.

## Validação

Em `PriveHub Mobile/api/` execute npm test. A suíte cobre políticas de autorização, validação HTTP, hash de senha e formato de token. Faça também teste de integração com os dois bancos reais: registrar, confirmar que a conta pendente não descobre canais, aprovar idade e criador como admin, criar canal e plano, testar com outra conta, suspender canal/proprietário, confirmar bloqueio e logout. Teste que /internal/introspect não é encaminhado pelo gateway. Não use dados ou mídias reais. Esta entrega não foi homologada em MySQL, MariaDB, LiveKit ou produção.

## Relatórios de presentes (v0.20)

Consultas somente leitura na Wallet, em modo TEST. Não há migração SQL nesta etapa.
- GET /v1/wallet/gifts/received?offset=0: adulto verificado, somente presentes liquidados para a própria conta (todos os canais); não retorna identidade do pagador.
- GET /v1/wallet/admin/gifts?offset=0&status=PENDING: administrador ativo; filtro opcional PENDING, SETTLED, DECLINED ou EXPIRED. Valores de comissão/líquido são nulos quando não liquidados. Paginação de 30 registros nas duas rotas.
- Admin possui seção Presentes e comissões; Studio mostra recebidos em Minha conta. Os registros refletem a Wallet, não intenções que ainda não chegaram ao serviço. Sem agregação, saque, dinheiro real ou novas operações de escrita.
- Reinicie Wallet e Admin, recompile Studio. Execute npm test em `PriveHub Mobile/api/` e valide autorização, paginação, liquidação, falha de comunicação e concorrência em um banco de teste. Testes integrados MySQL e compilação nativa ainda pendentes.

## Monitoramento financeiro (v0.21)

- GET /v1/wallet/admin/gifts/summary: totais históricos, somente liquidados nos valores de bruto, comissão e líquido; contagem por situação. Quantidades e valores agregados são strings decimais exatas.
- GET /v1/realtime/admin/gifts/monitor: quantidade pendente, quantidade pendente após o prazo e criação do registro pendente mais antigo. Prazo vencido local não autoriza concluir que não houve débito.
- Ambas as rotas exigem administrador ativo e são somente leitura. Admin exibe métricas e filtro de situação; os totais não dependem da paginação. Os serviços são consultados separadamente; não somar pendências e não tratar os dados como snapshot distribuído.
- Worker de reconciliação isolado para testes de recuperação e exclusão de execução concorrente. Continua consultando status sem reiniciar cobrança. Não há migração ou nova configuração. Reinicie Wallet, Realtime e Admin. Testes de banco e carga ainda pendentes; consultas agregadas podem exigir índices ou relatórios assíncronos em grandes volumes.

## Instalação em VPS (v0.22)

Em VPS dedicada Debian/Ubuntu com systemd, execute `sudo bash install.sh` a partir de `PriveHub Mobile/api`. Consulte [o manual](deploy/README.md). Instalação privada TEST, sem publicação na internet, LiveKit remoto ou atualização automática. O Manager local permanece disponível.

### Backup pelo Server Manager

O Server Manager v0.3 inclui backup lógico e restauração em VPS vazia, com o helper deploy/backup.py e proteção contra inicialização após restauração parcial. Veja [manual do Server Manager](server-manager/README.md). Dados privados sem criptografia no arquivo; não use com dados reais até homologação.

### HTTPS de teste pelo Server Manager

A v0.4 configura Nginx e Let's Encrypt para o Gateway com acesso restrito a um IPv4 autorizado. Admin e serviços internos continuam privados; LiveKit remoto ainda não configurado. Veja [manual do Server Manager](server-manager/README.md). Não é uma implantação de produção.

### LiveKit de teste pelo Server Manager

A v0.5 instala LiveKit em VPS dedicada, com WSS separado e acesso de teste restrito. Veja [manual do Server Manager](server-manager/README.md). DNS e firewall precisam ser preparados pelo operador. TURN e homologação em dispositivos permanecem pendentes.

### Atualização de código pelo Server Manager

A v0.6 testa a API empacotada antes de atualizar e mantém uma versão de código anterior para rollback. Recusa alterações em schema, migrações ou templates de configuração. Não reverte bancos ou mídias. Consulte [manual do Server Manager](server-manager/README.md).
