# Migração de instalações antigas

Use este guia somente se já houver uma versão antiga em uso. Para nova instalação, siga [Instalação e testes](01_Instalacao.md). Desative implantações antigas e faça cópias privadas antes de modificar o banco. Nenhum dado real é enviado ao GitHub.

## Etapa histórica: planilha (v0.1) para JSON (v0.2)

As instruções históricas abaixo usam schema 1 e código de acesso. Não tente cadastrar códigos no painel atual; para dados vindos de planilha, prepare o JSON de transição offline e prossiga para a migração schema 2 com o painel atual, ou cadastre novamente usando e-mail e senha. Preserve IDs e datas quando necessário.

1. Desative as implantações antigas do cliente e do admin; guarde uma cópia privada da planilha antiga (ou exporte CSV). Não apague a fonte antes de conferir a migração.
2. Configure o novo admin. Ele cria um JSON vazio, com ID próprio. Não crie outro arquivo com o mesmo nome esperando que a aplicação o encontre.
3. Para poucos registros, cadastre-os no novo admin com os mesmos códigos, nomes e planos; ajuste validade e status pelo formulário de edição. A criação pelo painel usa a data atual.
4. Se precisar preservar todas as datas antigas, prepare uma cópia local do JSON seguindo o exemplo abaixo. Cada ID deve ser único; nextId deve superar todos os IDs. Use o código antigo em maiúsculas, sem espaços nas extremidades, os valores de plano (BASICO, PREMIUM, VIP) e status (ATIVO, BLOQUEADO, EXPIRADO) e datas reais no formato YYYY-MM-DD. Converta ou corrija dados antigos inválidos antes de importar. Registros sem validade precisam receber uma data explícita; não atribua uma validade arbitrária sem decisão do administrador.
5. Com o painel e o cliente parados, substitua o conteúdo do arquivo JSON privado existente no Drive (Gerenciar versões > Fazer upload de nova versão), preservando o ID. Não envie o JSON real ao GitHub. Execute configurarGerenciador novamente para verificar a estrutura.
6. Configure a propriedade PRIVEHUB_CLIENTS_JSON_ID_V1 no projeto cliente. Execute instalarPlataforma, publique as novas versões e confira o total, códigos, planos, vencimentos e bloqueios. Faça login de teste e verifique revogação de acesso.
7. Somente após validar a migração, arquive a planilha antiga em local privado. Ela não é necessária para operar a v0.2.

Exemplo fictício (não use códigos de exemplo em produção):

```json
{
  "schemaVersion": 1,
  "revision": 0,
  "nextId": 2,
  "clients": [
    {
      "id": 1,
      "codigo": "EXEMPLO-NAO-USAR",
      "nome": "Cliente de exemplo",
      "plano": "VIP",
      "dataCriacao": "2026-01-01",
      "dataValidade": "2027-01-01",
      "status": "BLOQUEADO",
      "observacoes": ""
    }
  ]
}
```

A importação é manual, não automática. Não modifique o arquivo com o painel ativo.

## JSON schema 1 para schema 2 (e-mail e senha)

1. Desative as versões antigas do cliente e do painel. Faça backup privado do JSON original.
2. Substitua Code.gs e Index.html nos dois projetos. Execute configurarGerenciador no editor do admin. A função cria um backup privado do schema 1 e converte os registros ao schema 2, mantendo os IDs e permissões. Não há inferência de e-mails ou senhas.
3. No novo painel, abra cada registro pendente, preencha e-mail único e senha inicial de 12 a 128 caracteres. Transmita a senha por canal seguro separado. O admin não consegue recuperar a senha armazenada, só redefinir.
4. Execute instalarPlataforma no cliente, mantendo a propriedade PRIVEHUB_CLIENTS_JSON_ID_V1. Publique ambos os Web Apps; admin somente você e cliente conforme implantação anterior. Teste acesso, bloqueio, redefinição e catálogo.
5. Verifique latência e quotas de PBKDF2 no Apps Script antes de disponibilizar o serviço. Sessões antigas e códigos não são aceitos.

A migração real ocorre no Drive, não no GitHub. Nunca envie dados reais, senhas ou backups ao repositório.

## Versões recentes

A partir da v0.5, preserve o schema 2 e a propriedade `PRIVEHUB_CLIENTS_JSON_ID_V1`. Se ainda existir a senha administrativa antiga, execute `configurarGerenciador` para a migração de credenciais do proprietário descrita no [Manual do painel](02_Manual_Painel.md). Atualize os dois projetos e teste antes de reabrir.
