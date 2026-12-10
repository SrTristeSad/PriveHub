# PriveHub

**v0.10 — Plataforma de conteúdo exclusivo com lives e chat**

Três implementações independentes da plataforma. Escolha a que se adapta à sua hospedagem.

- **[PriveHub Mobile](PriveHub%20Mobile/)**: nova API multicanal em microsserviços Node.js/MySQL, com gateway, identidade, canais, planos, conteúdo (gratuito, promocional e exclusivo, álbuns, revisão e denúncias) armazenamento privado de mídia com HTTP Range e assinaturas independentes por canal carteira contábil de créditos de teste e controle experimental de lives/chamadas com LiveKit próprio notificações persistentes e mensagens privadas por canal. Apps React Native, conteúdo e LiveKit ainda em desenvolvimento. Veja [instalação e contrato da API](PriveHub%20Mobile/api/README.md), [PriveHub Manager](PriveHub%20Mobile/api/manager/README.md) e [PriveHub Admin](PriveHub%20Mobile/api/admin/README.md), painel web administrativo local. O [PriveHub Studio](PriveHub%20Mobile/mobile/app-studio/README.md) e o [PriveHub](PriveHub%20Mobile/mobile/app-user/README.md) são os aplicativos móveis em React Native, com integração nativa experimental de LiveKit e mensagens privadas.

- **[PHP](php/)**: PHP 8.2+, MySQL/MariaDB, armazenamento privado no servidor, player HTTP Range, álbuns por plano, envio em lote sem limite fixo da aplicação e chat SQL. Não depende de Google Drive, JSON como banco ou Ably. Veja o [guia PHP](php/Instalacao.html).
- **[Google Apps Script](gscript/)**: dois Web Apps independentes, Google Drive e banco JSON privado. Sem VPS, Docker ou Google Sheets.

## PHP — instalação facilitada

Crie um banco MySQL/MariaDB vazio e um usuário dedicado no painel da hospedagem. Coloque uma chave aleatória em `setup.key` fora da raiz pública, abra `/install.php` por HTTPS e informe os dados do banco e do administrador. O instalador verifica requisitos, cria tabelas, prepara a pasta privada e grava `config.php` automaticamente sem sobrescrever configurações. Consulte o [tutorial visual](php/Instalacao.html). Não publique a chave, credenciais ou arquivos privados.

## PHP — álbuns e upload

O painel Álbuns e mídias permite criar álbuns de fotos ou vídeos, filtrar por plano, tipo e situação, arrastar e enviar vários arquivos com progresso, visualizar miniaturas e mover arquivos entre rascunhos do mesmo tipo. Não há teto de tamanho ou quantidade no aplicativo; os limites de PHP, proxy, armazenamento e hospedagem continuam valendo. Um arquivo por requisição; não há upload fragmentado. O schema SQL existente é preservado. Links de mídia privada são assinados por sessão, com verificação de plano e status a cada requisição. Links externos de contato são validados na gravação e exibição. A proteção não é DRM. Consulte o [manual](php/Instalacao.html).

## Google Apps Script

## Implementação

| Cliente | Administração |
| --- | --- |
| Login por e-mail e senha | Assinantes, planos, validade e bloqueios |
| Perfil, feed, galeria e player | Personalização do site e assistência |
| Conteúdo conforme o plano | Publicações, rascunhos e arquivamento |
| Sala de live e chat | Agenda, provedor, recepção e moderação do chat |
| Conta e contatos | Conta administrativa e backups |

## Organização

```text
PriveHub/
  PriveHub Mobile/
    api/                     # APIs, Manager, Server Manager, Admin e deploy
    mobile/                  # código-fonte e build dos aplicativos
      app-user/
      app-studio/
  php/                       # edição PHP / MySQL
  gscript/
    01_Cliente_Plataforma/   # Code.gs e Index.html
    02_Administracao_JSON/   # Code.gs e Index.html
    03_Tutoriais_Instalacao/
      01_Instalacao.html
      02_Manual_Painel.html
      03_Live_Chat.html
    SJCL-LICENSE.txt
  README.md
```

## Instalação e documentação

- [Instalação dos dois projetos e checklist de testes](gscript/03_Tutoriais_Instalacao/01_Instalacao.html)
- [Manual do painel administrativo](gscript/03_Tutoriais_Instalacao/02_Manual_Painel.html)
- [Dacast, StreamingVideoProvider e Ably](gscript/03_Tutoriais_Instalacao/03_Live_Chat.html)

Comece pelo admin. Execute `configurarGerenciador`, guarde as credenciais iniciais e o ID do banco, depois configure `PRIVEHUB_CLIENTS_JSON_ID_V1` no cliente e execute `instalarPlataforma`. Os projetos devem usar a mesma conta proprietária e fuso horário. Admin: acesso somente ao proprietário. Cliente: teste primeiro com acesso restrito. Use a URL /exec direta. O wrapper de iframe obsoleto foi removido.

## Dados e segurança

O painel é o único escritor de `privehub-clientes.json`; o cliente lê o banco a cada autorização. Schema 2: revision, nextId, clients e campos opcionais siteSettings, siteRevision, publications e live. Cada cliente possui id, email, credentials (PBKDF2-HMAC-SHA256, 600 mil iterações, salt individual), authVersion, nome, plano, dataCriacao, dataValidade, status e observacoes. Planos BASICO, PREMIUM e VIP são cumulativos. Status ATIVO, BLOQUEADO e EXPIRADO. Datas YYYY-MM-DD. A credencial do administrador fica separada nas propriedades do script.

Nunca publique dados reais, credenciais ou backups. Mantenha os arquivos e pastas privados. O lock serializa gravações dentro de um único projeto administrativo, não entre projetos independentes. O JSON não é transacional. A confirmação 18+ não equivale à verificação de idade.

## Limites atuais

- Fotos até 4 MiB; vídeo próprio até 8 MiB, carregado integralmente. Sem streaming privado de arquivos grandes ou DRM.
- Publicações: até 50 arquivos, um tipo de mídia por publicação; coleções antigas preservadas. Avatar e banner são públicos na marca.
- Backups: cópia do JSON, não das mídias nem das propriedades ou credencial administrativa. Ativação diária opcional, sem restauração ou exclusão automática.
- Live: uma agenda por vez, início manual, provedores externos; a proteção SVP depende do provedor. Chat Ably REST com atualização a cada 8 s, não WebSocket.
- Cotas, latência de autenticação e integrações externas ainda precisam de validação no Apps Script real. Não é uma versão certificada para produção.

## Documentação visual

Baixe o repositório (Code > Download ZIP), extraia e abra `gscript/03_Tutoriais_Instalacao/01_Instalacao.html` no navegador. Os três guias HTML funcionam localmente, com navegação, checklist de instalação e impressão. O GitHub normalmente exibe o código HTML em vez de renderizar o manual.

A suíte de testes simulados foi removida da árvore atual a pedido do proprietário; permanece no [commit anterior](https://github.com/SrTristeSad/PriveHub/tree/46e1643c06ad8faf992354097563decdc576c997/tests). Testes reais continuam necessários.

Licença da biblioteca SJCL: [gscript/SJCL-LICENSE.txt](gscript/SJCL-LICENSE.txt).
