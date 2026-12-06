# PriveHub — Plataforma de Conteúdo Exclusivo

Sistema de acesso a conteúdo privado por planos (Básico, Premium e VIP), construído com **Google Apps Script, Google Drive e Google Sheets**.

O repositório contém duas aplicações independentes:
- **Plataforma do cliente:** login por código, catálogo de fotos e vídeos conforme o plano e reprodução de vídeos.
- **Gerenciador administrativo:** painel separado para cadastrar, consultar, renovar, editar, bloquear e liberar códigos de acesso.

> O histórico de conversa não faz parte deste repositório. Foram incluídos apenas os arquivos da aplicação e os tutoriais de instalação.


## v0.1 — Revisão inicial de segurança

- Funções de instalação e manutenção restritas ao proprietário; o painel deve ser implantado como **Somente eu**.
- Miniaturas em cache só são retornadas após verificar o arquivo e o plano do cliente.
- A situação do cliente é lida da planilha a cada validação, evitando cache desatualizado entre os dois projetos. Isso aumenta o consumo de chamadas ao Sheets.
- Novos códigos e tokens usam UUIDs; códigos existentes continuam válidos.
- A confirmação de maioridade deve ser verdadeira (booleano); ela não constitui verificação de identidade ou idade.
- O painel não permite incorporação externa por iframe. O wrapper do cliente continua opcional.

**Migração:** substitua os quatro arquivos Code.gs e Index.html nos dois projetos existentes, preserve as propriedades e a planilha, e publique novas versões. Se a versão anterior esteve pública, rotacione as chaves administrativas nas propriedades de script e revise os acessos e permissões do Drive. A proteção do catálogo não protege links de vídeos compartilhados publicamente; não use essa configuração para mídia confidencial. A implantação real no Google Apps Script ainda precisa ser testada.

## Estrutura

```text
PriveHub/
├── 01_Cliente_Plataforma/
│   ├── Code.gs
│   ├── Index.html
│   └── Wrapper_Tela_Cheia_Opcional.html
├── 02_Administracao_Gerenciador_Sheets/
│   ├── Code.gs
│   └── Index.html
└── 03_Tutoriais_Instalacao/
    ├── 01_Tutorial_Instalacao_Plataforma_Cliente.txt
    ├── 02_Tutorial_Instalacao_Painel_Administracao.txt
    └── 03_Dicas_Seguranca_e_Tela_Cheia.txt
```

## Requisitos

- Uma conta Google para hospedar os projetos.
- Acesso ao Google Apps Script: https://script.google.com
- Google Drive e Google Sheets habilitados na conta.
- Navegador atualizado.

Não é necessário contratar servidor próprio: as duas aplicações são publicadas como Web Apps do Google Apps Script.

## Instalação da plataforma do cliente

1. Entre em https://script.google.com e crie um **Novo projeto**.
2. Abra o arquivo `Code.gs`, substitua o conteúdo pelo arquivo [01_Cliente_Plataforma/Code.gs](01_Cliente_Plataforma/Code.gs).
3. Crie um arquivo HTML chamado exatamente `Index` e copie o conteúdo de [01_Cliente_Plataforma/Index.html](01_Cliente_Plataforma/Index.html).
4. No início do `Code.gs`, personalize o objeto `APP_CONFIG`: nome da marca, textos, link de contato e demais informações de apresentação. O link de contato incluído no código é um exemplo e deve ser substituído.
5. Salve o projeto. No seletor de funções, escolha `instalarPlataforma` e clique em **Executar**.
6. Autorize as permissões solicitadas pelo Google para Drive e Sheets. Se aparecer o aviso de app não verificado, confira que o projeto é seu antes de prosseguir pelas opções avançadas.
7. No **Registro de execução**, confira os links da pasta criada, da planilha de clientes e a chave administrativa. Guarde a chave em local seguro.
8. Para publicar, vá em **Implantar → Nova implantação → App da Web**. Configure:
   - **Executar como:** você.
   - **Quem tem acesso:** qualquer pessoa, para que os clientes possam abrir a tela de login.
9. Clique em **Implantar** e guarde a URL terminada em `/exec`.

A função `instalarPlataforma` cria ou recupera a estrutura do Drive e a planilha de controle. Ela foi projetada para poder ser executada novamente sem duplicar a estrutura existente.

### Organização do conteúdo no Drive

A instalação cria esta estrutura:

```text
PLATAFORMA/
├── BASICO/
│   ├── FOTOS/
│   └── VIDEOS/
├── PREMIUM/
│   ├── FOTOS/
│   └── VIDEOS/
└── VIP/
    ├── FOTOS/
    └── VIDEOS/
```

- **Álbuns de fotos:** crie uma subpasta dentro de `FOTOS` e coloque as imagens nela. Uma imagem `capa.jpg` ou `cover.png` pode ser usada como capa.
- **Fotos avulsas:** coloque as imagens diretamente dentro da pasta `FOTOS` do plano.
- **Coleções de vídeos:** crie uma subpasta dentro de `VIDEOS` e coloque os vídeos nela. Uma imagem de capa pode acompanhar a coleção.
- **Vídeos avulsos:** coloque os arquivos diretamente dentro de `VIDEOS`.
- **Atualizar catálogo:** o catálogo usa cache. Para atualizar imediatamente depois de enviar arquivos, execute `limparCachePlataforma` no editor.

**Atenção aos vídeos:** o player usa a prévia do Google Drive. Para que o vídeo seja reproduzido sem solicitar login do proprietário, os arquivos precisam ter uma configuração de compartilhamento compatível, como “qualquer pessoa com o link pode ver”. Isso torna o arquivo acessível a quem obtiver o link; avalie esse risco antes de usar conteúdo sensível.

## Instalação do gerenciador administrativo

O gerenciador é um **segundo projeto Apps Script**, separado da plataforma do cliente.

1. Na mesma conta Google que contém a planilha criada pela plataforma, crie outro projeto em https://script.google.com.
2. Substitua o conteúdo de `Code.gs` pelo arquivo [02_Administracao_Gerenciador_Sheets/Code.gs](02_Administracao_Gerenciador_Sheets/Code.gs).
3. Crie um arquivo HTML chamado exatamente `Index` e copie [02_Administracao_Gerenciador_Sheets/Index.html](02_Administracao_Gerenciador_Sheets/Index.html).
4. Salve e execute a função `configurarGerenciador`.
5. Autorize as permissões solicitadas. A função localizará a planilha `PLATAFORMA_CONTROLE_CLIENTES` ou criará uma caso não exista, e gerará a senha administrativa.
6. Consulte o **Registro de execução** e guarde a senha exibida.
7. Publique em **Implantar → Nova implantação → App da Web**:
   - **Executar como:** você.
   - **Quem tem acesso:** prefira **somente você**. Não publique o painel para qualquer pessoa.
8. Guarde a URL publicada do painel.

O painel permite gerar códigos, consultar clientes, alterar planos, renovar validade e bloquear/liberar acessos. A opção de vincular planilha permite apontar o gerenciador para outra planilha quando necessário.

## Wrapper opcional em tela cheia

O arquivo [Wrapper_Tela_Cheia_Opcional.html](01_Cliente_Plataforma/Wrapper_Tela_Cheia_Opcional.html) pode ser hospedado em um domínio próprio ou serviço estático. Antes de publicar, substitua o endereço de exemplo pela URL `/exec` da plataforma. Ele incorpora a aplicação em um iframe; não substitui a implantação do Apps Script.

## Segurança e manutenção

- Use, de preferência, uma conta Google dedicada ao projeto.
- Restrinja o acesso ao gerenciador administrativo.
- Não publique senhas, chaves administrativas, links privados ou dados de clientes no repositório.
- Faça backup periódico da mídia e da planilha de clientes.
- Revise as permissões de compartilhamento do Drive, principalmente para vídeos.
- O código do Apps Script executa com as permissões da conta proprietária, conforme a configuração de implantação.

## Documentação detalhada

Os tutoriais em `03_Tutoriais_Instalacao/` contêm o passo a passo original para cada implantação, organização das mídias e observações sobre segurança e tela cheia.

## Tecnologias

- Google Apps Script (JavaScript)
- Google Drive
- Google Sheets
- HTML, CSS e JavaScript
