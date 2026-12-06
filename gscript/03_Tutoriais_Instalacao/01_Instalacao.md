# Instalação e testes — PriveHub v0.10

Use dados fictícios e mídias de teste sem conteúdo pessoal. Não abra o serviço para assinantes reais antes de validar os controles.

## 1. Admin

Crie um projeto independente em https://script.google.com/ com a conta Google proprietária. Copie Code.gs da pasta gscript/02_Administracao_JSON e crie um arquivo HTML chamado Index com o conteúdo de Index.html. Execute configurarGerenciador e autorize o acesso ao Drive. Guarde o ID do banco JSON, o e-mail administrativo e a senha inicial em local seguro. Execute diagnosticarAdmin; todos os itens devem apresentar ok:true. Execute medirAutenticacaoAdmin para medir o tempo real da derivação de senha. Não compartilhe os logs de configuração nem credenciais.

Implantar > Nova implantação > Aplicativo da Web: executar como você; acesso somente você. Abra a URL /exec e entre.

## 2. Cliente

Crie outro projeto independente na mesma conta. Copie Code.gs e Index.html de gscript/01_Cliente_Plataforma. Em Configurações do projeto > Propriedades do script, adicione PRIVEHUB_CLIENTS_JSON_ID_V1 com o ID do banco criado no admin. Ajuste o mesmo fuso horário nos dois projetos (por exemplo America/Bahia). Execute instalarPlataforma, depois diagnosticarCliente. Confira todos os itens. O diagnóstico de pastas não é auditoria recursiva de permissões de todos os arquivos: confira também a privacidade das mídias individuais.

Implante inicialmente como você, acesso somente você, para validar o funcionamento. Use apenas dados de teste. Quando a conta permitir, publique o cliente como você, acesso qualquer pessoa, para testar em janela anônima. Nunca use essa configuração no admin. O endereço /dev é exclusivo de editores e não comprova acesso público.

## 3. Configuração inicial

O painel é o único escritor do JSON privado. Nunca configure outro painel para escrever no mesmo banco. Preserve o ID do arquivo e as propriedades de estrutura de mídia. Para personalização, conteúdo, conta e backups, consulte [Manual do painel](02_Manual_Painel.md). Para transmissões externas, consulte [Live e chat](03_Live_Chat.md). Instalações antigas devem seguir [Migração](04_Migracao.md) antes de serem reabertas.

## 4. Roteiro de aceitação

- [ ] Admin: login correto; senha incorreta negada; acesso por outra conta Google negado.
- [ ] Cliente: cadastre três contas fictícias, BASICO, PREMIUM e VIP.
- [ ] Drive: adicione uma foto e um MP4 pequeno de teste em cada nível. Mantenha os arquivos privados.
- [ ] Cliente: Básico vê apenas Básico; Premium vê Básico e Premium; VIP vê os três.
- [ ] Teste em janela anônima; recuse login incorreto, conta expirada e bloqueada.
- [ ] Abra fotos, navegue por gestos, verifique zoom e saída no celular.
- [ ] Reproduza um MP4 H.264/AAC menor que 8 MiB. Teste também um maior: a alternativa Drive tem suas próprias permissões e não é streaming privado independente.
- [ ] Troque a senha do cliente e confirme revogação da sessão anterior.
- [ ] Bloqueie cliente enquanto logado, atualize catálogo e confirme acesso negado.
- [ ] Meu site: salve cores, perfil e links de suporte; atualize a página do cliente.
- [ ] Minha conta: altere a senha administrativa, verifique que sessões anteriores deixam de funcionar.
- [ ] Confira tempos de autenticação, erros de execução e quotas.
- [ ] Crie um rascunho, envie mídia, publique para um plano e arquive. Confira o acesso direto às mídias após arquivamento.
- [ ] Teste backup manual, privacidade e acionador diário se ativado.
- [ ] Execute os testes de live e chat do guia específico caso configure os provedores.
- [ ] Remova os registros e arquivos fictícios quando terminar.

## 5. Relato de falhas

Anote a etapa, dispositivo, navegador, comportamento esperado e erro exibido. Não envie senhas, tokens, IDs privados, dados de clientes ou logs completos. Consulte as execuções no Apps Script. O diagnóstico é somente leitura dos dados persistentes e usa uma entrada temporária no cache.

Documentação oficial: https://developers.google.com/apps-script/guides/web?hl=pt-br e https://developers.google.com/apps-script/guides/properties?hl=pt-br.

Não é uma certificação de produção: continuam pendentes testes reais, streaming privado de arquivos grandes e revisão de segurança.
