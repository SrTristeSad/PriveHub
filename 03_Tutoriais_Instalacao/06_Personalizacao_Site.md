# Personalização do site — v0.6

1. Atualize os dois projetos Google Apps Script e mantenha a propriedade PRIVEHUB_CLIENTS_JSON_ID_V1.
2. Abra o painel privado, entre e selecione Meu site.
3. Preencha nome, subtítulo, perfil, @, biografia e mensagens.
4. Escolha um tema ou ajuste destaque, fundo e superfície. A prévia mostra perfil e entrada. Cores que não atingem contraste mínimo de 4,5:1 são rejeitadas.
5. Opcionalmente envie avatar (até 512 KiB) e banner (até 1,5 MiB) em JPG, PNG ou WebP. Essas duas imagens são públicas na marca, embora os arquivos originais permaneçam privados. Não selecione mídia exclusiva. Ao trocar ou remover, o arquivo antigo continua privado no Drive, e pode ser arquivado ou excluído manualmente após confirmar que não é o arquivo ativo.
6. Preencha os contatos públicos: e-mail de suporte, WhatsApp com DDI sem símbolos e link HTTPS opcional. O link tem prioridade, seguido de WhatsApp e e-mail. Sem contatos, os botões ficam ocultos.
7. Salve e atualize a plataforma do cliente. Não é necessário republicar o Apps Script para cada mudança posterior.
8. Se aparecer conflito de revisão, recarregue a versão salva e reaplique as alterações. Faça backup privado do banco periodicamente.

O editor v0.6 não importa automaticamente alterações feitas anteriormente no APP_CONFIG; a primeira gravação substitui esses textos por configurações do JSON. O schema 2 é preservado. Sem mudança em permissões dos assinantes.
