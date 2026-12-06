# Migração para e-mail e senha (v0.5)

1. Desative as versões antigas do cliente e do painel. Faça backup privado do JSON original.
2. Substitua Code.gs e Index.html nos dois projetos. Execute configurarGerenciador no editor do admin. A função cria um backup privado do schema 1 e converte os registros ao schema 2, mantendo os IDs e permissões. Não há inferência de e-mails ou senhas.
3. No novo painel, abra cada registro pendente, preencha e-mail único e senha inicial de 12 a 128 caracteres. Transmita a senha por canal seguro separado. O admin não consegue recuperar a senha armazenada, só redefinir.
4. Execute instalarPlataforma no cliente, mantendo a propriedade PRIVEHUB_CLIENTS_JSON_ID_V1. Publique ambos os Web Apps; admin somente você e cliente conforme implantação anterior. Teste acesso, bloqueio, redefinição e catálogo.
5. Verifique latência e quotas de PBKDF2 no Apps Script antes de disponibilizar o serviço. Sessões antigas e códigos não são aceitos.

A migração real ocorre no Drive, não no GitHub. Nunca envie dados reais, senhas ou backups ao repositório.
