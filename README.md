# PriveHub — Plataforma de conteúdo exclusivo

**v0.4 — Player e galeria do cliente, com JSON privado no Google Drive**

Dois Web Apps independentes em Google Apps Script, sem VPS e sem Google Sheets:
- **Cliente:** login por código, catálogo de fotos e vídeos por plano e validação de sessões.
- **Admin:** cadastro, edição, renovação, bloqueio e exclusão de clientes.

O painel é o único escritor do arquivo `privehub-clientes.json`. O cliente lê o mesmo arquivo, identificado pelo ID do Drive, a cada autorização. A edição usa um lock no projeto administrativo para serializar gravações. Não execute vários projetos administrativos gravando o mesmo arquivo.

## Interface do cliente — v0.3

- Páginas independentes: Início, Fotos, Vídeos e Minha conta.
- Início mostra coleções recentes de fotos e vídeos, com acesso rápido às categorias.
- Busca sem distinção de acentos, filtro por plano, ordenação e carregamento incremental de 24 coleções.
- Navegação fixa no celular, botões maiores, retorno à posição da lista e suporte a teclado.
- Catálogo com mensagens de erro e nova tentativa, proteção contra respostas atrasadas e cache limitado de imagens.
- Painel administrativo e backend JSON permanecem inalterados.

Para atualizar uma implantação existente, substitua apenas o HTML Index do projeto cliente e publique nova versão. Teste a interface em seu navegador e celular.

## Player e galeria — v0.4

- Player HTML5 próprio para MP4, WebM e Ogg de até 8 MiB, sujeito ao codec suportado pelo navegador. O servidor valida sessão, plano e pasta antes de entregar os bytes privados via Apps Script. O navegador carrega o arquivo completo antes de reproduzir; não é streaming adaptativo.
- Controle de velocidade, salto de 10 segundos, controles nativos e navegação entre vídeos. Tela cheia depende do navegador e das permissões do iframe do Apps Script.
- Arquivos maiores ou incompatíveis oferecem uma alternativa explícita no player do Drive, com nova validação de acesso. Não é necessário tornar arquivos pequenos públicos. Vídeos privados maiores continuarão sujeitos às permissões do Drive; não altere o compartilhamento para contornar essa restrição.
- Galeria em grade quadrada, visualizador em tela inteira, zoom 2×, setas, gestos laterais, faixa de até sete miniaturas e contador. Ao fechar, libera a mídia ativa e restaura foco.
- O limite de 8 MiB é uma escolha conservadora desta versão, não uma garantia de quota do Google. Os arquivos são entregues ao navegador autorizado, não há DRM. Para vídeos grandes privados com player próprio, será necessário um serviço de streaming com suporte a HTTP Range ou HLS e autorização temporária.

Atualização: substitua Code.gs e Index.html do projeto cliente, publique nova versão e teste com MP4 H.264/AAC pequeno, vídeo maior e diferentes planos. O admin e o JSON não mudam.

## Estrutura

- `01_Cliente_Plataforma/` — Code.gs, Index.html e wrapper opcional.
- `02_Administracao_JSON/` — Code.gs e Index.html.
- `03_Tutoriais_Instalacao/` — instalação e migração.
- `examples/clientes.example.json` — banco vazio, sem dados reais.
- `tests/json-storage.test.js` — testes com serviços Apps Script simulados.

## Instalação

1. Crie um projeto Apps Script para o admin, copie `02_Administracao_JSON/Code.gs` e crie o HTML `Index` com o conteúdo correspondente.
2. Execute `configurarGerenciador` no editor e autorize o Drive. Guarde a senha e o ID do JSON exibidos no registro. Reexecutar a função com o ID configurado não cria outro arquivo.
3. Implante o admin como Web App, executar como você, acesso **somente você**.
4. Crie ou atualize o projeto Apps Script do cliente com os arquivos em `01_Cliente_Plataforma/`. Em Configurações do projeto > Propriedades do script, crie `PRIVEHUB_CLIENTS_JSON_ID_V1` com o ID obtido no passo 2. Ambos os projetos devem usar a mesma conta proprietária e o mesmo fuso horário.
5. Execute `instalarPlataforma` no editor. Personalize os textos e o contato em `APP_CONFIG`. A estrutura de mídia existente é preservada quando suas propriedades estão intactas.
6. Implante o cliente como Web App, executar como você, acesso qualquer pessoa. Cadastre um cliente de teste no admin e teste o acesso no cliente.

Não compartilhe o banco JSON, a senha, as propriedades ou os dados de clientes. O arquivo precisa pertencer à conta proprietária e permanecer privado, sem outros editores/leitores. O ID não é um segredo de autenticação e não substitui permissões.

## Modelo de dados

```json
{
  "schemaVersion": 1,
  "revision": 0,
  "nextId": 1,
  "clients": []
}
```

Cada cliente possui `id` numérico estável, `codigo`, `nome`, `plano` (BASICO, PREMIUM ou VIP), `dataCriacao`, `dataValidade` (YYYY-MM-DD), `status` (ATIVO, BLOQUEADO ou EXPIRADO) e `observacoes`. O servidor recusa registros inválidos, IDs/códigos duplicados e arquivos corrompidos. Datas de validade são obrigatórias. Cada alteração administrativa aumenta a revisão.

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
```

Os testes simulam os serviços do Google; a implantação real no Apps Script, suas permissões e quotas ainda precisam ser verificadas.
