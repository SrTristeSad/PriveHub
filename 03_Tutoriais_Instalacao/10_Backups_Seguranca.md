# Backups e validação v0.9

1. Atualize Code.gs e Index.html dos dois projetos e publique novas versões.
2. Abra o painel como proprietário, selecione Backups, clique Criar backup agora. Confira a pasta privada PriveHub Backups no Drive e o estado da última cópia. As cópias incluem dados sensíveis (hashes e informações de clientes); não compartilhe.
3. Se desejar, ative o backup diário. Autorize o escopo adicional do ScriptApp pelo editor se solicitado. Confirme o acionador e a primeira execução real em Acionadores/Execuções. O horário não é fixo; o Google determina a janela. Desativar não apaga cópias.
4. Guarde cópias externas protegidas. Não há exclusão automática nem restauração automática. Para restaurar, primeiro desative as implantações, preserve uma cópia atual, valide o JSON e os IDs das pastas e arquivos referenciados, revise todas as permissões e credenciais antes de reabrir. Não substitua o ID do banco sem atualizar ambos os projetos.
5. Valide imagens privadas, limites de 4 MiB, reprodução de vídeos pequenos e recusa de arquivos compartilhados. A URL do cliente deve ser a URL /exec direta; o wrapper de iframe antigo foi descontinuado por padrão.
6. Repita a aceitação de v0.7.1 e v0.8 com contas fictícias. Teste desempenho real e cotas, inclusive do acionador.

Backup não inclui bytes de mídias, Script Properties ou conta administrativa. O sistema não é ainda certificado para produção.
