# Manual do painel — PriveHub v0.10

Instale os dois projetos conforme [Instalação e testes](01_Instalacao.md). As seções abaixo descrevem a operação do painel e preservam as instruções de cada recurso.

## Meu site

1. Atualize os dois projetos Google Apps Script e mantenha a propriedade PRIVEHUB_CLIENTS_JSON_ID_V1.
2. Abra o painel privado, entre e selecione Meu site.
3. Preencha nome, subtítulo, perfil, @, biografia e mensagens.
4. Escolha um tema ou ajuste destaque, fundo e superfície. A prévia mostra perfil e entrada. Cores que não atingem contraste mínimo de 4,5:1 são rejeitadas.
5. Opcionalmente envie avatar (até 512 KiB) e banner (até 1,5 MiB) em JPG, PNG ou WebP. Essas duas imagens são públicas na marca, embora os arquivos originais permaneçam privados. Não selecione mídia exclusiva. Ao trocar ou remover, o arquivo antigo continua privado no Drive, e pode ser arquivado ou excluído manualmente após confirmar que não é o arquivo ativo.
6. Preencha os contatos públicos: e-mail de suporte, WhatsApp com DDI sem símbolos e link HTTPS opcional. O link tem prioridade, seguido de WhatsApp e e-mail. Sem contatos, os botões ficam ocultos.
7. Salve e atualize a plataforma do cliente. Não é necessário republicar o Apps Script para cada mudança posterior.
8. Se aparecer conflito de revisão, recarregue a versão salva e reaplique as alterações. Faça backup privado do banco periodicamente.

O editor v0.6 não importa automaticamente alterações feitas anteriormente no APP_CONFIG; a primeira gravação substitui esses textos por configurações do JSON. O schema 2 é preservado. Sem mudança em permissões dos assinantes.

## Conta e assistência

1. Desative os Web Apps antigos e faça backup privado do JSON. Substitua Code.gs e Index.html nos dois projetos.
2. Execute configurarGerenciador no editor administrativo como proprietário. O e-mail inicial é o da conta Google proprietária; a senha antiga é mantida se tiver 12–128 caracteres, caso contrário uma senha inicial é gerada. Guarde as credenciais e o ID do JSON. A senha não é mostrada em execuções posteriores de configuração.
3. Publique o admin como somente você e mantenha o cliente com a configuração anterior. Teste o novo login.
4. Meu site > Contato e suporte: preencha a central de assistência, renovação e horário. Salve e atualize o cliente. Links precisam ser HTTPS. Não há cobrança automática.
5. Minha conta: edite o e-mail de login e/ou a senha; confirme a senha atual e salve. Entre novamente. A propriedade do projeto Google não muda.
6. Para recuperar o acesso, execute recuperarContaAdmin_ no editor do Apps Script. Use o e-mail proprietário e a senha temporária do log, depois altere a senha no painel. Não compartilhe logs, credenciais ou propriedades.

As credenciais do administrador nunca ficam no JSON público ou no endpoint de configuração. Teste a latência de PBKDF2 e as permissões no Apps Script real.

## Publicações

1. Atualize Code.gs e Index.html dos dois projetos. Mantenha o banco JSON e a conta Google.
2. Entre no painel e abra Publicações > Nova publicação.
3. Informe título, legenda, tipo (fotos ou vídeos) e plano mínimo. Salve o rascunho.
4. Envie arquivos um por vez: JPG/PNG/WebP até 4 MiB, MP4/WebM/Ogg até 8 MiB; limite de 50 arquivos por post. Compatibilidade de vídeo depende do codec. Salve mudanças de metadados antes de enviar ou remover mídias.
5. Escolha Publicar e salve. Atualize a biblioteca do cliente. O plano mínimo usa as permissões cumulativas existentes.
6. Para alterar mídias, volte a Rascunho; para ocultar sem apagar, escolha Arquivar. Remover arquivo em rascunho envia para a lixeira do Drive.
7. Teste com três assinantes fictícios, incluindo acesso direto a arquivo após arquivamento. Não compartilhe as pastas de publicações. Não mova as mídias gerenciadas para as coleções antigas, pois elas possuem regras próprias.
8. As coleções antigas continuam visíveis de acordo com o plano; o gerenciador não as importa automaticamente.

Não é streaming para arquivos grandes. Teste a instalação, segurança e limites de execução reais do Apps Script.

## Backups e segurança

1. Atualize Code.gs e Index.html dos dois projetos e publique novas versões.
2. Abra o painel como proprietário, selecione Backups, clique Criar backup agora. Confira a pasta privada PriveHub Backups no Drive e o estado da última cópia. As cópias incluem dados sensíveis (hashes e informações de clientes); não compartilhe.
3. Se desejar, ative o backup diário. Autorize o escopo adicional do ScriptApp pelo editor se solicitado. Confirme o acionador e a primeira execução real em Acionadores/Execuções. O horário não é fixo; o Google determina a janela. Desativar não apaga cópias.
4. Guarde cópias externas protegidas. Não há exclusão automática nem restauração automática. Para restaurar, primeiro desative as implantações, preserve uma cópia atual, valide o JSON e os IDs das pastas e arquivos referenciados, revise todas as permissões e credenciais antes de reabrir. Não substitua o ID do banco sem atualizar ambos os projetos.
5. Valide imagens privadas, limites de 4 MiB, reprodução de vídeos pequenos e recusa de arquivos compartilhados. A URL do cliente deve ser a URL /exec direta; o wrapper de iframe antigo foi descontinuado por padrão.
6. Repita a aceitação de v0.7.1 e v0.8 com contas fictícias. Teste desempenho real e cotas, inclusive do acionador.

Backup não inclui bytes de mídias, Script Properties ou conta administrativa. O sistema não é ainda certificado para produção.

## Catálogo e limites

As coleções antigas usam `PLATAFORMA/{BASICO,PREMIUM,VIP}/{FOTOS,VIDEOS}` no Drive. Crie subpastas para álbuns e coleções; use `capa.jpg` ou `cover.png` como capa. Execute `limparCachePlataforma` no editor do cliente para atualizar o catálogo legado. O player próprio carrega o arquivo completo (até 8 MiB) e não é streaming adaptativo; o acesso a vídeos maiores pelo Drive depende das permissões do próprio Google. Não torne arquivos privados públicos para contornar o limite. O wrapper antigo foi removido; use a URL `/exec` diretamente.
