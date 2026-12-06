# PriveHub Admin — v0.9

Primeira interface administrativa web, em português, HTML/CSS/JavaScript sem bibliotecas de frontend. Servidor Node.js independente, sem banco próprio: usa o Gateway e as APIs administrativas existentes. Não substitui o Manager.

## Executar localmente

1. Em `PriveHub Mobile/api/`, configure os microsserviços conforme o manual, instale dependências, migre e inicie com npm run manager -- run --with-livekit (ou sem LiveKit quando não for testar chamadas).
2. Crie a conta admin pela CLI de Identity conforme o manual principal. Não existe senha padrão.
3. Em outro terminal, dentro de `PriveHub Mobile/api/admin/`, copie .env.example para .env (Windows: copy .env.example .env; Linux/macOS: cp .env.example .env).
4. Execute npm start. Abra http://127.0.0.1:8090 no navegador. Não use localhost ou outro hostname: o servidor exige a origem configurada.
5. Faça login com a conta administrativa. As APIs Identity e Content precisam estar na v0.9.

O painel usa apenas módulos nativos de Node.js 22+ e shared/http.mjs. Não é preciso npm install na pasta admin. O Manager continua gerenciando as nove APIs; o painel ainda é iniciado em terminal separado. As portas do diagnóstico são as portas padrão 8100–8108, salvo o Gateway configurável; para portas personalizadas, use Manager status/doctor. Health HTTP não comprova integração completa.

## Recursos

- Visão geral com health dos nove serviços e fila de notificações, sem números fictícios.
- Busca e paginação de contas, filtros de situação, revisão de idade/criador e suspensão/reativação. A fila original tem limite de 100 registros; a busca geral permite navegar demais contas.
- Canais, detalhes e planos, suspensão/reativação.
- Publicações, filtros, fila de moderação, inspeção privada de anexos por solicitação explícita, aprovação/rejeição/remoção.
- Denúncias de posts, inspeção do recurso e resolução registrada. Resolver não remove automaticamente.
- Assinaturas, cortesia por UUID e revogação com revisão atual.
- Carteira TEST: emissão/retirada de créditos fictícios, operações, lançamentos e reservas. Não há valor monetário, pagamentos ou saques.
- Lives/chamadas: listagem, detalhes e encerramento; denúncia de sala pode ser consultada, mas API ainda não tem resolução dessa denúncia. Não permite entrar em chamadas privadas.
- Notificações: número de eventos pendentes; não expõe inbox dos usuários.

Os endpoints novos GET /v1/identity/admin/accounts (q, status, offset) e GET /v1/content/admin/posts (status, channelId, offset) exigem privilégio administrativo e paginam até 30 itens. O painel aplica filtros de conta e de situação de post. IDs de planos podem ser consultados em Canais > Planos; IDs de contas em Detalhes.

## Segurança e limites

Somente loopback HTTP em ambiente experimental. O BFF (backend para frontend) mantém token de Identity na memória, envia cookie HttpOnly SameSite=Strict e valida Host, Origin, cabeçalho próprio e CSRF nas mutações autenticadas. Não armazena token no localStorage. Sessão local dura até uma hora e termina ao reiniciar o servidor; tokens remotos podem durar até 12 horas quando não revogados. Logout tenta revogar a sessão no Identity e informa se não confirmou. Cada requisição protegida revalida a conta e os serviços também aplicam suas próprias permissões. O proxy aceita lista fixa de rotas, métodos e IDs; não encaminha rotas internas. Não há API de execução de comandos ou acesso direto a arquivos/bancos. A interface usa textContent para dados, sem injetar HTML. Anexos passam pelo Gateway e Media com autorização administrativa e resposta privada sem cache. Transferências em andamento podem continuar após revogação.

Este modo local usa HTTP e não marca o cookie Secure; não exponha a porta à internet, não faça proxy público e não use dados reais. Para acesso remoto será necessário TLS, cookie Secure, MFA, controle de origem/proxy, proteção operacional, auditoria e homologação. Revisão no painel não comprova por si só idade, identidade, consentimento ou direitos. Operações financeiras são exclusivamente fictícias. Não grave documentos ou dados sensíveis em campos de referência. Ainda não há edição de configuração geral da plataforma, métricas agregadas completas, push, chat ou teste integral em navegador/MySQL/LiveKit. Não considere o painel pronto para produção.

## Testes

Em `PriveHub Mobile/api/`, execute npm test. Depois execute um teste local completo com dados fictícios: usuário comum não entra no painel, admin pode consultar contas, revisar uma conta de teste, moderar um canal, aprovar/rejeitar um rascunho fictício, verificar acesso a mídia autorizada, conceder cortesia, registrar créditos de teste e encerrar uma sala fictícia. Confira logout, sessão expirada, CSRF, tentativa de rota interna, falha de gateway, revisões desatualizadas e paginação.

## Chat ao vivo (Network v0.15)

Comentários de texto nas lives conectadas, com consulta HTTP a cada cinco segundos. O criador pode pausar/reabrir comentários, remover e silenciar/reativar participantes. O Admin pode resolver denúncias com ou sem remoção. Requer migração da Realtime API e atualização dos aplicativos. Consulte o manual principal para contratos, segurança, retenção e testes. Não há chat público em chamadas privadas. Ainda não homologado em dispositivos ou MySQL.
