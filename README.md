# PriveHub — Plataforma de conteúdo exclusivo

**v0.10 — PriveHub Live e chat**

Dois Web Apps independentes em Google Apps Script, sem VPS e sem Google Sheets:
- **Cliente:** login por e-mail e senha, catálogo de fotos e vídeos por plano e validação de sessões.
- **Admin:** cadastro, edição, renovação, bloqueio e exclusão de clientes.

O painel é o único escritor do arquivo `privehub-clientes.json`. O cliente lê o mesmo arquivo, identificado pelo ID do Drive, a cada autorização. A edição usa um lock no projeto administrativo para serializar gravações. Não execute vários projetos administrativos gravando o mesmo arquivo.

## Atualização v0.10 — Live

Uma agenda atual por vez, título, descrição, plano mínimo, início e fim. Aba Ao vivo aparece somente para assinantes autorizados quando existe uma live agendada ou em andamento. Encerrar ou atingir o fim oculta a sala na próxima consulta. Início manual após começar o encoder. Dacast usa iframe com assinatura USS; StreamingVideoProvider usa Share Link oficial com proteção individual configurada no provedor (não há emissão individual de senhas SVP pelo PriveHub). Ably REST permite chat com recepção/resposta no admin, modo lento e silenciamento. Atualização do chat por polling de 8 segundos; sem WebSocket, contagem de espectadores ou mensagens privadas.

Configure chaves exclusivamente nas propriedades dos projetos. Os provedores ainda não foram contratados nem testados com credenciais reais. Veja [instalação, configuração de proteção e roteiro de aceitação](03_Tutoriais_Instalacao/11_Live_Chat.md). Atualize os dois projetos; o schema 2 permanece.

## Atualização v0.9

A aba Backups permite criar uma cópia privada do JSON manualmente ou ativar um acionador diário do Apps Script. O acionador precisa de autorização do proprietário, e não está ativado por padrão. A cópia inclui assinantes (hashes de senha), configurações e registros de publicações; NÃO inclui arquivos de mídia, credenciais administrativas nem propriedades do script. As cópias ficam privadas no Drive, sem exclusão automática. Controle o espaço e mantenha cópias externas protegidas. Não há restauração automática; a restauração manual pode reverter permissões e precisa ser planejada com as implantações desativadas.

Carregamento: até três requisições de imagem simultâneas, prioridade para fotos ampliadas, cache LRU de até 60 entradas e 24 Mi caracteres base64, e miniaturas versionadas pela data de alteração do arquivo. A atualização do catálogo invalida solicitações e fecha mídia ativa. O cliente não entrega imagens acima de 4 MiB (miniaturas menores ainda podem funcionar) e mantém o limite de 8 MiB do player próprio.

Segurança: mídia compartilhada é recusada nos endpoints próprios, listagens novas omitem arquivos não privados, e a tela padrão não permite enquadramento externo via ALLOWALL. O Wrapper opcional antigo não é compatível com o padrão mais restritivo. A alternativa Drive para vídeos grandes continua sujeita às permissões do Drive, e bytes já entregues ao navegador não podem ser revogados. Cache de catálogo legado pode mostrar metadados antigos por alguns minutos; os endpoints revalidam o acesso. Não transforme arquivos privados em públicos para fazer vídeos grandes funcionarem.

Atualize os dois projetos, reautorize o admin se solicitado, execute os diagnósticos e valide o acionador e o backup real. Não é necessário migrar o JSON.

## Atualização v0.8 — Publicações

A aba Publicações permite criar rascunhos de fotos ou vídeos, editar título e legenda, escolher o plano mínimo, enviar/remover mídia, publicar e arquivar. Fotos JPG/PNG/WebP até 4 MiB; vídeos MP4/WebM/Ogg até 8 MiB por arquivo (até 50 arquivos por post). Arquivos maiores continuam limitados pela arquitetura anterior. Cada post é de um tipo de mídia, e as permissões são cumulativas. Rascunhos e arquivados não aparecem no catálogo e seus arquivos não são autorizados pelo endpoint de mídia.

Os registros ficam no campo opcional publications do schema 2. Os arquivos são gravados em pastas privadas separadas das coleções antigas do Drive; não mova esses arquivos manualmente para as pastas antigas. O catálogo legado permanece disponível. Arquivar não apaga os arquivos; remover mídia de um rascunho move o arquivo para a lixeira. Alterações de acesso valem para novas requisições, não retiram bytes já entregues ao navegador. A revisão de cada post evita sobrescrever outra edição; operações no Drive e no JSON não são uma transação única. Recarregue após falhas ambíguas. Não há editor de mídia, agendamento, upload segmentado ou capa personalizada de vídeo nesta versão.

Atualize Code.gs e Index.html nos dois projetos e publique novas versões. Não é necessário migrar o banco. Teste com dados fictícios e confira o roteiro anterior antes de abrir o serviço.

## Primeiro teste real — v0.7.1

Siga o [roteiro de instalação e aceitação](03_Tutoriais_Instalacao/08_Primeiro_Teste_Real.md). Execute `diagnosticarAdmin` e `diagnosticarCliente` nos respectivos editores; `medirAutenticacaoAdmin` mede o custo real da derivação de senha. O diagnóstico não altera registros e não imprime dados privados. Os testes simulados não comprovam implantação real.

## Atualização v0.7

- Meu site: central de assistência HTTPS, link de renovação HTTPS e horário de atendimento, além do WhatsApp, e-mail e contato prioritário. Links vazios ficam ocultos.
- Minha conta: e-mail de login do administrador e troca de senha com confirmação da senha atual. Alterações revogam sessões anteriores. O painel permanece restrito à conta Google proprietária; mudar o e-mail de login não transfere propriedade nem concede acesso a outro usuário Google.
- Credenciais administrativas ficam em Script Properties, separadas do JSON compartilhado, com PBKDF2-HMAC-SHA256 e salt individual. Limite de tentativas via cache é best-effort.
- Para atualizar, desative as implantações antigas, substitua Code.gs e Index.html nos dois projetos e execute configurarGerenciador no editor administrativo. A senha antiga válida (12–128 caracteres) é migrada para hash; caso contrário uma senha inicial é gerada. O e-mail inicial é o da conta Google proprietária. Guarde a senha inicial exibida uma única vez no log de instalação. Sessões antigas não são aceitas. Publique novas versões e teste.
- Se esquecer as credenciais, execute recuperarContaAdmin_ no editor como proprietário. O e-mail volta ao do proprietário, uma senha temporária é registrada no log e sessões antigas são revogadas. Não exponha logs ou propriedades. Não há recuperação automática por e-mail.
- O schema 2 do banco de clientes permanece; novos campos de assistência são opcionais. O limite de vídeo e a necessidade de testes reais no Apps Script permanecem.

## Atualização v0.6 — Meu site

O painel administrativo tem uma aba **Meu site**, separada dos assinantes. Edite nome, subtítulo, perfil, @, biografia, texto de login, rodapé, instruções de recuperação, e-mail de suporte, WhatsApp e link HTTPS. Escolha tema claro/escuro, presets ou três cores personalizadas com validação de contraste (4,5:1). A prévia acompanha os campos e as imagens antes de salvar.

Avatar e banner: JPG, PNG ou WebP; limite de 512 KiB e 1,5 MiB respectivamente. Os arquivos são criados privados no Drive e somente os dois slots de marca selecionados são entregues pelo endpoint público. **Envie apenas imagens destinadas à identidade pública; nunca conteúdo de assinatura.** Arquivos substituídos/removidos ficam privados no Drive para revisão manual. Nenhum link de mídia privada ou ID de arquivo é exposto pela API de configurações.

As configurações são armazenadas nos campos opcionais `siteSettings` e `siteRevision` do mesmo JSON schema 2, sem migração obrigatória. O painel é o único escritor, com revisão independente para evitar sobrescrita de alterações de configuração. Salvar preserva os registros e credenciais dos clientes. O cliente busca a configuração ao abrir a página e ao atualizar a biblioteca. Sem configurações salvas, usa os padrões/APP_CONFIG anterior; a primeira edição no painel começa com padrões, portanto copie personalizações anteriores antes de salvar. Depois de salvar, o JSON é a fonte de verdade.

Para instalar v0.6 sobre v0.5, atualize Code.gs e Index.html **dos dois projetos** e publique novas versões. Não altere o ID do banco. Abra Meu site, confira a prévia, salve e atualize a página do cliente. O login, regras de plano e limite de vídeo não mudam.

## Atualização v0.5

- Perfil com banner, avatar de iniciais, nome, bio, feed e abas de fotos/vídeos. Cada coleção existente aparece como publicação, usando títulos e datas do Drive. Personalize PROFILE_NAME, PROFILE_HANDLE e PROFILE_BIO no APP_CONFIG. Banner e avatar são visuais provisórios, não mídias reais.
- Só aparecem coleções autorizadas pelo servidor; os planos continuam cumulativos (Básico; Básico + Premium; todos para VIP). Não há publicações bloqueadas ou anúncios de outros planos.
- Player próprio com controles sobrepostos e galeria simplificada com pontos, setas, gestos e zoom. O limite de 8 MiB e a alternativa explícita pelo Drive permanecem.
- Login por e-mail e senha, cadastro e redefinição pelo admin. Não há registro público nem recuperação automática por e-mail.
- Senhas de clientes armazenadas com PBKDF2-HMAC-SHA256 (600 mil iterações, salt individual; SJCL 1.0.8 sob licença BSD). Senhas e hashes não são retornados pelo painel. O limite de tentativas baseado em CacheService é best-effort, sujeito a evicção e quotas; teste desempenho no Apps Script. A credencial separada do proprietário do painel continua como antes.

**Migração obrigatória de v0.2–v0.4:** pare as implantações antigas. Atualize os dois projetos (Code.gs e Index.html), execute configurarGerenciador no admin para migrar schema 1 → 2 e gerar backup privado. Os clientes mantêm nome/plano/validade/status, mas ficam sem credenciais até cadastrar e-mail e senha pelo formulário Editar. Os códigos antigos não funcionam e as sessões antigas expiram. Não publique o backup. Execute instalarPlataforma e publique novas versões após validar o acesso.

## Interface do cliente — histórico v0.3

- Páginas independentes: Início, Fotos, Vídeos e Minha conta.
- Início mostra coleções recentes de fotos e vídeos, com acesso rápido às categorias.
- Busca sem distinção de acentos, filtro por plano, ordenação e carregamento incremental de 24 coleções.
- Navegação fixa no celular, botões maiores, retorno à posição da lista e suporte a teclado.
- Catálogo com mensagens de erro e nova tentativa, proteção contra respostas atrasadas e cache limitado de imagens.
- Na v0.3, o painel administrativo e backend JSON permaneciam inalterados.

Para a v0.5 siga a migração acima.

## Player e galeria — v0.4

- Player HTML5 próprio para MP4, WebM e Ogg de até 8 MiB, sujeito ao codec suportado pelo navegador. O servidor valida sessão, plano e pasta antes de entregar os bytes privados via Apps Script. O navegador carrega o arquivo completo antes de reproduzir; não é streaming adaptativo.
- Controle de velocidade, salto de 10 segundos, controles nativos e navegação entre vídeos. Tela cheia depende do navegador e das permissões do iframe do Apps Script.
- Arquivos maiores ou incompatíveis oferecem uma alternativa explícita no player do Drive, com nova validação de acesso. Não é necessário tornar arquivos pequenos públicos. Vídeos privados maiores continuarão sujeitos às permissões do Drive; não altere o compartilhamento para contornar essa restrição.
- Galeria em grade quadrada, visualizador em tela inteira, zoom 2×, setas, gestos laterais, faixa de até sete indicadores e contador. Ao fechar, libera a mídia ativa e restaura foco.
- O limite de 8 MiB é uma escolha conservadora desta versão, não uma garantia de quota do Google. Os arquivos são entregues ao navegador autorizado, não há DRM. Para vídeos grandes privados com player próprio, será necessário um serviço de streaming com suporte a HTTP Range ou HLS e autorização temporária.

Teste MP4 H.264/AAC pequeno, vídeo maior e diferentes planos.

## Estrutura

- `gscript/` — implementação Google Apps Script (dois projetos independentes).
- `gscript/01_Cliente_Plataforma/` — Code.gs, Index.html e wrapper opcional.
- `gscript/02_Administracao_JSON/` — Code.gs e Index.html.
- `03_Tutoriais_Instalacao/` — instalação e migração.
- `examples/clientes.example.json` — banco vazio, sem dados reais.
- `tests/json-storage.test.js` — testes com serviços Apps Script simulados.

## Instalação

1. Crie um projeto Apps Script para o admin, copie `gscript/02_Administracao_JSON/Code.gs` e crie o HTML `Index` com o conteúdo correspondente.
2. Execute `configurarGerenciador` no editor e autorize o Drive. Guarde o e-mail, a senha inicial (quando gerada) e o ID do JSON exibidos no registro. Reexecutar a função com o ID configurado não cria outro arquivo.
3. Implante o admin como Web App, executar como você, acesso **somente você**.
4. Crie ou atualize o projeto Apps Script do cliente com os arquivos em `gscript/01_Cliente_Plataforma/`. Em Configurações do projeto > Propriedades do script, crie `PRIVEHUB_CLIENTS_JSON_ID_V1` com o ID obtido no passo 2. Ambos os projetos devem usar a mesma conta proprietária e o mesmo fuso horário.
5. Execute `instalarPlataforma` no editor. Personalize os textos e o contato em `APP_CONFIG`. A estrutura de mídia existente é preservada quando suas propriedades estão intactas.
6. Implante o cliente como Web App, executar como você, acesso qualquer pessoa. Cadastre um cliente de teste no admin e teste o acesso no cliente.

Não compartilhe o banco JSON, a senha, as propriedades ou os dados de clientes. O arquivo precisa pertencer à conta proprietária e permanecer privado, sem outros editores/leitores. O ID não é um segredo de autenticação e não substitui permissões.

## Modelo de dados

```json
{
  "schemaVersion": 2,
  "revision": 0,
  "nextId": 1,
  "clients": []
}
```

Cada cliente possui `id` numérico estável, `email`, `credentials` (hash, salt, algoritmo e iterações), `authVersion`, `nome`, `plano` (BASICO, PREMIUM ou VIP), `dataCriacao`, `dataValidade` (YYYY-MM-DD), `status` (ATIVO, BLOQUEADO ou EXPIRADO) e `observacoes`. O servidor recusa registros inválidos, IDs/e-mails duplicados e arquivos corrompidos. Datas de validade são obrigatórias. Cada alteração administrativa aumenta a revisão.

## Mídias

O Drive continua armazenando as pastas PLATAFORMA/{BASICO,PREMIUM,VIP}/{FOTOS,VIDEOS}. Crie subpastas para álbuns e coleções; utilize capa.jpg ou cover.png como capa. Execute `limparCachePlataforma` no editor para atualizar o catálogo. O wrapper opcional exige substituir a URL pelo endereço /exec publicado.

## Migração da v0.1

Suspenda as implantações antigas antes da migração. Faça backup dos registros anteriores. O novo banco nasce vazio; não há importação automática do Sheets e nenhum dado real foi migrado pelo repositório. Siga [o guia de migração](03_Tutoriais_Instalacao/04_Migracao_JSON.md) antes de permitir novos acessos. Preserve as propriedades de estrutura das mídias. Novas sessões são necessárias depois da atualização.

## Segurança e limites

O JSON não é um banco de dados transacional. O lock é válido dentro de um único projeto Apps Script administrativo. Não edite o arquivo manualmente enquanto o painel estiver em uso; mantenha backups privados. O custo de leitura e validação cresce com o número de clientes e está sujeito às quotas do Drive e Apps Script. Para escala maior, será necessário outro backend.

Links de vídeos compartilhados publicamente no Drive podem ser acessados fora da plataforma; não use essa configuração para conteúdo confidencial. A confirmação de maioridade não é verificação de idade. O repositório não implanta os Web Apps automaticamente.

## Testes

```bash
node tests/json-storage.test.js
node tests/client-navigation.test.js
node tests/media-viewers.test.js
node tests/site-settings.test.js
node tests/admin-account.test.js
node tests/install-diagnostics.test.js
node tests/publications.test.js
node tests/backups-performance.test.js
node tests/live.test.js
```

Os testes simulam os serviços do Google; a implantação real no Apps Script, suas permissões e quotas ainda precisam ser verificadas.
