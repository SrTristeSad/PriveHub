# Conta administrativa e assistência — v0.7

1. Desative os Web Apps antigos e faça backup privado do JSON. Substitua Code.gs e Index.html nos dois projetos.
2. Execute configurarGerenciador no editor administrativo como proprietário. O e-mail inicial é o da conta Google proprietária; a senha antiga é mantida se tiver 12–128 caracteres, caso contrário uma senha inicial é gerada. Guarde as credenciais e o ID do JSON. A senha não é mostrada em execuções posteriores de configuração.
3. Publique o admin como somente você e mantenha o cliente com a configuração anterior. Teste o novo login.
4. Meu site > Contato e suporte: preencha a central de assistência, renovação e horário. Salve e atualize o cliente. Links precisam ser HTTPS. Não há cobrança automática.
5. Minha conta: edite o e-mail de login e/ou a senha; confirme a senha atual e salve. Entre novamente. A propriedade do projeto Google não muda.
6. Para recuperar o acesso, execute recuperarContaAdmin_ no editor do Apps Script. Use o e-mail proprietário e a senha temporária do log, depois altere a senha no painel. Não compartilhe logs, credenciais ou propriedades.

As credenciais do administrador nunca ficam no JSON público ou no endpoint de configuração. Teste a latência de PBKDF2 e as permissões no Apps Script real.
