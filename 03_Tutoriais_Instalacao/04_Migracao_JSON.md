# Migração v0.1 para v0.2

1. Desative as implantações antigas do cliente e do admin; guarde uma cópia privada da planilha antiga (ou exporte CSV). Não apague a fonte antes de conferir a migração.
2. Configure o novo admin. Ele cria um JSON vazio, com ID próprio. Não crie outro arquivo com o mesmo nome esperando que a aplicação o encontre.
3. Para poucos registros, cadastre-os no novo admin com os mesmos códigos, nomes e planos; ajuste validade e status pelo formulário de edição. A criação pelo painel usa a data atual.
4. Se precisar preservar todas as datas antigas, prepare uma cópia local do JSON seguindo o exemplo abaixo. Cada ID deve ser único; nextId deve superar todos os IDs. Use o código antigo em maiúsculas, sem espaços nas extremidades, os valores de plano/status definidos no README e datas reais no formato YYYY-MM-DD. Converta ou corrija dados antigos inválidos antes de importar. Registros sem validade precisam receber uma data explícita; não atribua uma validade arbitrária sem decisão do administrador.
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
