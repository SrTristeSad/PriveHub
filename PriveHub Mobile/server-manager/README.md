# PriveHub Server Manager — v0.3

Aplicativo desktop para administrar uma VPS dedicada pelo SSH. Não instala agente ou painel de gerenciamento público na VPS. A versão inicial controla o instalador privado TEST v0.22, sem alterar a API.

## Usar

Baixe o executável do artefato Windows no workflow **Server Manager** (GitHub Actions), quando o build estiver concluído e validado. Não há instalador assinado nem release distribuída nesta etapa. O pacote contém a API do mesmo commit do build.

Informe IP/domínio, porta, usuário SSH, impressão digital SHA256 da chave de host (confira por canal confiável do provedor) e senha ou arquivo de chave privada. Usuário root ou sudo sem senha é necessário; não habilite acesso root por senha apenas para usar o aplicativo. Senhas não são gravadas. A verificação de chave é obrigatória. Não aceite uma impressão digital obtida apenas da conexão que deseja autenticar.

Clique Conectar, depois Instalar / reparar. O instalador configura a VPS de teste, em seguida use Criar administrador. Os botões de status, iniciar/parar/reiniciar, diagnóstico e logs operam sobre o instalador existente. A saída é exibida na interface. O processo pode levar tempo conforme apt/npm; não feche durante instalação. Uma falha ou desconexão não significa rollback; reconecte e confira o estado.

Instalação sem interação usa o pacote da API incorporado; execução exige internet na VPS. A instalação não atualiza uma versão já preparada. Na v0.2, use Abrir painel para abrir o Admin pelo túnel SSH local 127.0.0.1:8090. A porta fixa é exigida pela validação de origem do Admin; se estiver ocupada, o aplicativo não abre outro painel. O túnel fecha ao desconectar; saia da conta e feche a aba antes de trocar de VPS. Atualizar recursos consulta CPU (amostra de um segundo), RAM disponível e disco do filesystem de /opt, sem agente na VPS e sem polling contínuo. HTTPS público, LiveKit remoto e atualizações ainda não foram implementados. Não use para dados reais. A conta Unix dos serviços é compartilhada na v0.22. Testes reais SSH/VPS e validação do executável pendentes.

## Desenvolvimento (Python 3.11+ e Tk)

No diretório server-manager:

    python -m pip install -r requirements.txt
    python build_payload.py
    python -m unittest discover -s tests
    python app.py

Em Linux, instale também python3-tk se necessário. Para gerar o executável Windows, consulte o workflow Server Manager. O pacote é gerado de arquivos rastreados no commit HEAD, não de arquivos locais .env.


## Backup e mudança de VPS (v0.3)

Na origem, encerre lives/chamadas, aguarde transações pendentes, clique Criar backup e escolha um arquivo novo no PC. As APIs são pausadas até terminar a exportação e retomadas se estavam todas ativas. Python 3 deve estar instalado na VPS antiga. O arquivo gzip não é criptografado: contém dados pessoais, hashes de senhas e mídia privada; guarde em armazenamento protegido, nunca publique no GitHub. O arquivo é criado com permissão 0600 em sistemas POSIX; no Windows, a proteção depende das permissões da pasta de destino. A cópia inclui dados dos nove bancos e mídia, não inclui .env, chaves internas, credenciais SQL, sessões de login ou limites transitórios de autenticação. Não é uma imagem completa do servidor.

Para migrar, mantenha a origem parada após o backup definitivo (não use as duas cópias). Conecte uma VPS nova, clique Instalar / reparar e NÃO crie administrador. Clique Restaurar backup e selecione o arquivo confiável. O destino deve estar vazio e usar o instalador v0.3 e os mesmos schemas. O arquivo é validado por formato, nomes, tamanhos e SHA-256; isso detecta corrupção, não autentica autoria. Importe apenas seus próprios backups confiáveis. Os bancos são importados com usuários SQL restritos e novas credenciais; login antigo continua válido, sessões devem ser refeitas. A restauração não é atômica entre bancos e mídia; uma falha parcial bloqueia a inicialização via marcador persistente e desabilita o target. Não apague o marcador nem tente repetir sobre dados parciais; use um destino limpo. Não há restauração sobre instalação usada. Não execute operações concorrentes por outro terminal ou painel. A origem precisa de espaço para dumps; o destino precisa de espaço para upload, extração e dados importados.

Ainda não foi homologado em VPS real; teste em duas VPS descartáveis antes de utilizar para migração.
