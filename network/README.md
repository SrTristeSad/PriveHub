# PriveHub Network — API v0.2

Primeira etapa da edição multicanal. Independente de php/ e gscript/. Backend Node.js 22+ (JavaScript ESM), MySQL 8 / MariaDB 10.6, sem Docker obrigatório. O aplicativo React Native será consumidor do contrato HTTP; não está implementado nesta etapa.

## Serviços

| Serviço | Porta local | Responsabilidade | Banco |
|---|---:|---|---|
| gateway | 8100 | Entrada HTTP, roteamento fixo, limite de corpo | nenhum |
| identity | 8101 | Contas, autenticação, sessões, revisão e auditoria | privehub_identity |
| channels | 8102 | Canais, planos, seguidores e moderação | privehub_channels |
| content | 8103 | Publicações, álbuns, revisão, curtidas e denúncias | privehub_content |

Cada serviço é um processo independente, com .env próprio, scripts de inicialização e migração próprios e acesso SQL apenas ao seu banco. A pasta shared contém utilitários de transporte e regras puras; não é um serviço central, nem compartilha tabelas. Para deploy independente, inclua shared, package.json e dependências Node na unidade de entrega. Serviços internos aceitam conexões somente em 127.0.0.1 por padrão; não exponha as portas SQL ou internas à internet.

O gateway não consulta banco. Channels valida a sessão via Identity a cada solicitação e consulta o estado de verificação do proprietário para descoberta. Chamadas internas usam segredo de serviço, diferente do segredo do gateway. Se Identity estiver indisponível, Channels falha de forma fechada, sem conceder autorização. Não há transação distribuída: uma operação já iniciada pode terminar após revogação concorrente. Novas solicitações revalidam a autorização.

## Instalação local, sem Docker

1. Instale Node.js 22+ e MySQL 8+ ou MariaDB 10.6+. Crie dois bancos e dois usuários dedicados. Exemplo SQL, executado por um administrador do MySQL em ambiente de teste (substitua as senhas; não reutilize os exemplos):

    CREATE DATABASE privehub_identity CHARACTER SET utf8mb4;
    CREATE DATABASE privehub_channels CHARACTER SET utf8mb4;
    CREATE USER 'privehub_identity'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_1';
    CREATE USER 'privehub_channels'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_2';
    GRANT ALL PRIVILEGES ON privehub_identity.* TO 'privehub_identity'@'localhost';
    GRANT ALL PRIVILEGES ON privehub_channels.* TO 'privehub_channels'@'localhost';

Ajuste a parte host das contas SQL conforme a configuração do servidor. Restrinja a conta ao banco correspondente; após a migração, considere um usuário separado apenas com permissões DML para execução normal.

2. Em network/, execute npm install. Não é necessário instalar dependências em cada serviço; a resolução Node usa node_modules da raiz network. Node e o driver mysql2 são as únicas dependências de execução desta fase.

3. Copie .env.example para .env dentro de cada pasta services/identity, services/channels e services/gateway. Defina senhas SQL. Gere dois segredos diferentes com:

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

Repita o comando. INTERNAL_KEY deve ser igual em identity e channels; GATEWAY_KEY deve ser igual em identity e gateway. Nunca inclua esses valores no aplicativo. .env não deve ir ao GitHub.

4. Em network/services/identity e network/services/channels, execute npm run migrate uma vez em cada pasta. Os scripts criam tabelas sem apagar dados; não são um sistema de migração de versões completo. As duas bases são independentes da edição PHP.

5. Crie o primeiro administrador em services/identity. A senha é lida da entrada padrão; use um meio local seguro sem colocar a senha no histórico do shell. No terminal interativo, execute:

    npm run admin:create -- admin@seudominio.com "Administrador"

Digite a senha de 12 a 128 bytes e termine a entrada (Ctrl+D no Linux/macOS, Ctrl+Z e Enter no Windows). O terminal pode ecoar a senha; use uma sessão privada ou redirecione de uma entrada protegida. Não use senha de exemplo. A API pública não cria contas administrativas.

6. Abra quatro terminais, um em cada pasta de serviço (inclua content; veja a configuração abaixo). Execute npm start em cada um. A API local fica em http://127.0.0.1:8100. Consulte /health no gateway e as portas internas separadamente para diagnosticar o banco. Use HTTP local apenas para testes fictícios. Para acesso em celular ou produção, configure um proxy reverso TLS para o gateway, firewall e supervisão de processos. Não abra os serviços diretamente. Se o proxy local sobrescrever X-Forwarded-For com um único IP real, configure TRUST_LOCAL_PROXY=true no gateway; do contrário mantenha false. Sem isso, o rate limit pode agrupar usuários do mesmo proxy.

## Adição do serviço Content (v0.2)

Crie um terceiro banco exclusivo e usuário dedicado, da mesma forma que os anteriores:

    CREATE DATABASE privehub_content CHARACTER SET utf8mb4;
    CREATE USER 'privehub_content'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_SENHA_UNICA_3';
    GRANT ALL PRIVILEGES ON privehub_content.* TO 'privehub_content'@'localhost';

Copie services/content/.env.example para .env e preencha as credenciais. Gere um terceiro segredo aleatório, CONTENT_KEY, igual em channels e content, diferente de INTERNAL_KEY e GATEWAY_KEY. Atualize os .env existentes (não substitua as senhas). INTERNAL_KEY continua igual ao de identity. No gateway, CONTENT_URL aponta para http://127.0.0.1:8103. Execute npm run migrate dentro de services/content e npm start. Reinicie channels e gateway para carregar o novo endpoint. Não exponha a porta 8103.

O Content consulta Identity para sessões e Channels para propriedade, situação do canal, verificação do criador e níveis ativos. Não lê os bancos dos demais serviços. Álbuns são agrupamentos de publicações de um canal, gerenciados pelo proprietário. O feed público pode ser filtrado por albumId e não expõe rascunhos, contagens ou títulos exclusivos. A listagem/renomeação de álbuns é privada nesta etapa.

Cada publicação possui FREE (gratuita), PROMOTIONAL (divulgação gratuita, sem impulsionamento pago) ou EXCLUSIVE (nível mínimo ativo do próprio canal). O feed de adultos verificados retorna somente FREE e PROMOTIONAL publicados. EXCLUSIVE fica visível apenas ao proprietário autorizado ou administrador até a API de assinaturas existir. Nenhum nível informado pelo aplicativo é aceito como autorização. Não há upload de mídia ou pagamento ainda.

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

## Contrato inicial

Todas as respostas são JSON. Envie Content-Type: application/json nos corpos. Após login, use Authorization: Bearer <token>. O token é opaco, armazenado apenas como hash no banco, dura 12 horas e não contém privilégios embutidos. Logout revoga o token. Ainda não há refresh token, recuperação de senha, confirmação de e-mail ou MFA. Use armazenamento seguro de tokens nos futuros apps.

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

Os preços de planos são em centavos de BRL, não são cobranças reais. Os níveis são independentes por canal, inteiros de 1 a 10, e não podem ser alterados depois de criar o plano; preço e descrição são editáveis. Assinaturas pagas e permissões de conteúdo serão implementadas em serviço próprio, não inferidas do seguimento de um canal.

Para teste da revisão, o campo field aceita age (VERIFIED, REJECTED, PENDING), creator (VERIFIED, REJECTED, PENDING, NONE) ou account (ACTIVE, SUSPENDED). reference deve ser uma referência opaca de um procedimento de revisão real (em desenvolvimento, use referências de dados fictícios). A API registra auditoria; não recebe documentos. Uma declaração 18+ não é prova de maioridade. Em produção, só aprove com verificação real apropriada. Não armazene imagens de documentos ou informações íntimas nessa referência. A perda da verificação adulta também retira a aprovação de criador e revoga sessões. Revisar a própria conta e alterar contas administrativas pela API não é permitido.

## Próximas etapas (não implementadas)

- Media API: armazenamento privado, upload seguro em streaming, fotos e vídeos, validação de formato e autorização para entrega; ainda não há anexos de mídia.
- Subscription API: assinaturas por canal e autorização efetiva de mídia.
- Wallet API: razão contábil imutável, transações idempotentes, saldo, repasses, sem cobrar valores reais até integrar provedor compatível.
- Realtime API: LiveKit self-hosted, tokens de sala de curta duração, lives gratuitas/exclusivas e chamadas privadas aceitas pelas duas partes; cobrança por minuto no servidor, não no cliente.
- Admin web e dois apps React Native: PriveHub e PriveHub Studio.
- Requisitos de produção: verificação de idade/identidade, consentimento e proteção de menores, denúncia, remoção rápida, interrupção de live, políticas de privacidade, backups, MFA administrativa, monitoramento e revisão de segurança.

## Validação

Em network/ execute npm test. A suíte cobre políticas de autorização, validação HTTP, hash de senha e formato de token. Faça também teste de integração com os dois bancos reais: registrar, confirmar que a conta pendente não descobre canais, aprovar idade e criador como admin, criar canal e plano, testar com outra conta, suspender canal/proprietário, confirmar bloqueio e logout. Teste que /internal/introspect não é encaminhado pelo gateway. Não use dados ou mídias reais. Esta entrega não foi homologada em MySQL, MariaDB, LiveKit ou produção.
