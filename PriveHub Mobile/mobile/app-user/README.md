# PriveHub — app dos usuários v0.7 (Network v0.19)

Aplicativo único para seguir e acessar vários canais. React Native 0.81.5, React 19.1, Expo SDK 54 e TypeScript, mantendo a base do Studio. A combinação expo-image, expo-video e expo-crypto segue as versões registradas no arquivo bundledNativeModules.json do SDK 54. Não há build APK/IPA nesta entrega.

## Instalação de desenvolvimento

Inicie as APIs com o Manager, crie uma conta administrativa, cadastre usuários fictícios e verifique a maioridade no Admin. Crie canais e publicações fictícias no Studio ou pela API. Para Android Studio, use o SDK/JDK exigido pelo Expo e emulador padrão. Dentro de `PriveHub Mobile/mobile/app-user/`:

    npm install
    npx expo install --check
    npm run typecheck

Copie .env.example para .env e configure EXPO_PUBLIC_API_URL=http://10.0.2.2:8100 no emulador padrão Android. Para aparelho Android via USB privado, adb reverse tcp:8100 tcp:8100 permite usar http://127.0.0.1:8100. No simulador iOS local em macOS, use 127.0.0.1. Execute npm run android ou npm run ios. Pode ser necessário permitir HTTP apenas no build de debug ou usar proxy HTTPS confiável. Não habilite cleartext global para distribuição. Para acesso remoto, use exclusivamente Gateway HTTPS, sem redirecionamentos e com certificado confiável. Não exponha portas internas e não coloque chaves internas em EXPO_PUBLIC.

## Recursos

- Cadastro e login com declaração de maioridade, seguido de verificação administrativa obrigatória. Criador não precisa de aprovação de criador para usar o app de usuário, apenas conta de usuário ativa e maioridade verificada.
- Feed multicanal com todos os posts acessíveis, filtro de gratuitos e promocionais; paginação pode ser curta ou vazia devido ao filtro de permissão do servidor. Nenhum conteúdo exclusivo não autorizado é recebido pelo feed.
- Exploração por nome e identificador, canais seguidos, detalhes de canal, planos ativos e publicações acessíveis. Seguir/deixar de seguir usa API idempotente. A tela não presume estado inicial de follow ou like quando a API não fornece esse dado.
- Assinaturas gratuitas de 30 dias, sem renovação automática, listagem de próprias assinaturas e cancelamento com revision. Usa UUID de intenção enquanto a tela permanece montada para reduzir duplicação. O servidor é autoritativo e impede dois períodos simultâneos no mesmo canal. Planos pagos são exibidos com pagamento indisponível; não há compra, recarga ou conversão de créditos.
- Detalhe de publicação, curtida/retirada, denúncia por categoria. O app consulta o post diretamente e não inventa metadados. Anexos só são carregados mediante ação explícita. HEAD autenticado consulta MIME; imagens JPEG/PNG/WebP usam expo-image e cachePolicy none; vídeos MP4/WebM usam expo-video, autorização em headers, useCaching false, sem autoplay ou modo picture-in-picture. Apenas um anexo aberto por vez. O URL é construído a partir do UUID e origem configurada, nunca de link arbitrário retornado pelo servidor. A compatibilidade real com cabeçalhos HTTP Range, codecs, especialmente WebM no iOS, e comportamento de cache/redirect nativo precisa ser testada. Não é DRM; buffers, capturas de tela ou transferências em andamento podem persistir.
- Feed de lives autorizadas, player nativo LiveKit experimental, solicitação de chamadas, consulta de convites e entrada após aceitação.
- Conta, carteira fictícia, avisos persistentes, preferências, marcação de leitura. Ao abrir aviso, o recurso é consultado novamente e pode estar indisponível. Não há push.

## Sessões e segurança

Bearer somente em memória. Sessão não é restaurada após fechar processo. Logout local tenta revogar token remoto; falha é informada. 401 nas APIs JSON invalida a sessão correspondente. A navegação privada é desmontada ao sair do primeiro plano; na volta, exige consulta bem-sucedida da conta antes de renderizar novamente. O preview também fecha ao sair do primeiro plano. Não há cache offline intencional. O servidor continua responsável por autorização e revogação. Não assuma que bloquear o app evita captura pelo sistema operacional.

A versão é experimental, sem compilação nativa ou execução de TypeScript confirmadas. Teste com contas fictícias, canais separados, assinatura gratuita/cortesia, post exclusivo sem autorização, bloqueio de conta/canal, revogação, feed com páginas vazias, denúncias, logout, retorno do background, HEAD/Range e reproduções de arquivos fictícios. Teste redirects e ausência de cache em cada plataforma. Não utilize dados reais ou distribua o app antes de homologação, revisão de segurança, mecanismos de verificação/consentimento e requisitos legais e das plataformas. Homologação do LiveKit, push e pagamentos reais continuam pendentes.

Referências: https://github.com/expo/expo/blob/sdk-54/packages/expo/bundledNativeModules.json ; https://docs.expo.dev/versions/v54.0.0/sdk/image/ ; https://docs.expo.dev/versions/v54.0.0/sdk/video/ .

## LiveKit nativo — teste local (v0.12)

Os dois apps agora possuem um cliente WebRTC experimental: LiveKit React Native 2.9.6, WebRTC 137.0.2, livekit-client 2.15.8, plugin LiveKit 1.0.2 e plugin WebRTC 13.0.0 para Expo 54. As versões são uma base explícita a homologar; a combinação de plugins, dependências nativas e Expo não foi compilada neste ambiente. O Expo Go não é compatível. Execute em cada pasta de aplicativo:

    npm install
    npx expo install --check
    npm run typecheck
    npm run android

Para iOS, use macOS/Xcode e npm run ios. Se já existirem pastas nativas geradas por uma compilação anterior, faça backup de customizações e regenere com npx expo prebuild (use --clean apenas se puder descartar alterações nativas locais). Não distribua build de desenvolvimento. Referências: https://docs.livekit.io/transport/sdk-platforms/expo/ ; https://github.com/expo/config-plugins/tree/main/packages/react-native-webrtc .

### Conexão e comportamento

Inicie Manager com --with-livekit ou seu LiveKit externo de teste. Gateway permanece como entrada HTTP; o WebRTC comunica diretamente com o servidor LiveKit. Em ambiente local, o token pode apontar para ws://127.0.0.1:7880. O app converte o hostname loopback para o hostname do Gateway local no emulador Android. Em USB, use adb reverse tcp:8100 tcp:8100 e adb reverse tcp:7880 tcp:7880; para mídia via ICE/TCP, pode ser necessário adb reverse tcp:7881 tcp:7881 e configuração de candidatos alcançáveis pelo dispositivo. O mapeamento de sinalização não garante conectividade ICE/UDP/TCP; valide candidatos, portas, firewall, TURN e roteamento. Para acesso remoto use WSS e HTTPS confiáveis, com LiveKit configurado para endereços de mídia alcançáveis. Não exponha os serviços internos. O Manager local não configura acesso remoto. Use apenas dados fictícios.

- Studio: cria live gratuita ou por nível, após confirmação de direitos/consentimento; aceita ou recusa convites; configura disponibilidade manual de chamadas. Convites consultados a cada 3 s enquanto a tela está aberta. Desative disponibilidade antes de sair; não há presença automática ou push.
- PriveHub: assiste lives autorizadas, solicita chamada de voz ou vídeo com confirmação explícita, consulta o convite a cada 3 s na tela, entra após aceitação; lista chamadas próprias em aba independente. Pode bloquear/desbloquear chamadas do criador. Não há cobrança.
- Ambos: tokens de sala obtidos da API, nunca de credencial interna ou URL arbitrária digitada pelo usuário. Câmera/microfone iniciam desligados. Ativação manual, apenas participantes com permissão; chamada AUDIO não apresenta câmera e o espectador não apresenta publicação. Sala privada limitada pelo servidor. Não há compartilhamento de tela ou gravação pela plataforma. A captura de tela/gravação pelo dispositivo não é impedida.
- A sala reconsulta a autorização pelo endpoint de token a cada 15 s, sem substituir o token de conexão ativo. Falha fecha a sala local. O servidor continua responsável por expulsar participantes ou encerrar sessões. O SDK pode reconectar automaticamente. Na saída, troca de estado de AppState ou desmontagem, solicita desconexão local, para sessão de áudio e tenta encerrar sessão do host/participantes pela API; se rede indisponível, encerramento remoto não é garantido. Espectadores não encerram a live. Por segurança, a mudança para inactive também fecha a sala; uma janela nativa de permissão pode exigir que o usuário conceda permissão e reabra a sala. Teste esse comportamento no iOS. Não há chamada em segundo plano, toque nativo, E2EE, pagamento, chat ou push.
- Denúncia de sala por categoria, processamento administrativo e encerramento seguem Realtime. A declaração de consentimento não comprova maioridade/consentimento real.

### Homologação obrigatória

Teste dois dispositivos/instâncias com contas fictícias: iniciar live e ligar microfone/câmera manualmente, assistir sem publicação, restrição por assinatura, chamada recusada/aceita/expirada, áudio sem câmera, permissões do SO negadas, mudança de foreground, perda de rede, saída, bloqueio, revogação administrativa e logout. Verifique que nenhuma transmissão ou captura persiste ao fechar a tela. Não utilize conteúdo ou usuários reais, não faça distribuição e não considere esta integração pronta até executar os testes nativos e com o servidor de mídia.

## Mensagens privadas — v0.3 (Network v0.14)

Na aba Mensagens, consulte a caixa, abra conversas, envie texto, carregue páginas anteriores, marque leitura até o cursor mostrado, bloqueie/desbloqueie e denuncie mensagens recebidas. A interface distingue conversas de membro (PriveHub) e de proprietário (Studio). O Studio filtra pelo canal selecionado e pode habilitar novos contatos. No PriveHub, a página de canal permite iniciar ou recuperar conversa. Avisos MESSAGE_RECEIVED abrem a conversa correspondente quando autorizada e pertencente ao papel deste app.

A caixa consulta a API a cada 5 s e o chat a cada 3 s enquanto abertos em primeiro plano. Não há WebSocket, push, grupos, anexos, links clicáveis, recibo de entrega, leitura do outro participante ou E2EE. O histórico usa páginas de até 50 e sequências decimais sem conversão para Number. Marca de leitura é explícita e inclui mensagens anteriores ao cursor. Uma tentativa de envio com falha pode ter sido registrada; repetir o mesmo texto na mesma tela mantém o requestId. Não há garantia de deduplicação se o app for encerrado antes de repetir a intenção. O rascunho é mantido somente na tela e descartado ao fechar. O chat é desmontado ao perder primeiro plano; a lista limpa dados ao sair do primeiro plano ou falhar a consulta. Não há armazenamento offline intencional. Bloqueios de mensagens são separados dos de chamadas.

Requer Channels/Messaging v0.14 em execução. Sem novas dependências além das já utilizadas no v0.12. Não foi compilado nem testado nativamente; use duas contas fictícias para homologar envio/retry, navegação por aviso, leitura, bloqueio, denúncia, segundo plano, perda de conexão, rejeição de acesso e troca de canal.

Execute `npm run test:messages` com Node 22.6+ para testar regras puras do chat; não substitui a homologação nativa.

## Chat ao vivo (Network v0.15)

Comentários de texto nas lives conectadas, com consulta HTTP a cada cinco segundos. O criador pode pausar/reabrir comentários, remover e silenciar/reativar participantes. O Admin pode resolver denúncias com ou sem remoção. Requer migração da Realtime API e atualização dos aplicativos. Consulte o manual principal para contratos, segurança, retenção e testes. Não há chat público em chamadas privadas. Ainda não homologado em dispositivos ou MySQL.

## Live em tela cheia (Network v0.16)

Vídeo ocupa a área segura da tela; comentários flutuam sobre o vídeo, no máximo quatro, por oito segundos e desaparecem gradualmente nos últimos dois segundos. Deslize a área inferior dos comentários para cima para abrir o histórico, inclusive quando não há comentário visível. Não existe botão dedicado de histórico na tela normal. Deslize o cabeçalho do histórico para baixo ou toque em Fechar para retornar. Páginas de até 50 comentários; toque num comentário no histórico (ou pressione por mais tempo um comentário flutuante) para denunciar ou moderar. Comentários removidos não aparecem em nenhuma página pública. Criador pode pausar comentários e consultar/reativar silenciados no histórico. Botão Seguir só aparece ao espectador que ainda não segue, em live aberta (minimumLevel=0); não altera o comportamento de seguir pelo perfil de canal. Contador indica participantes conectados observados pelo SDK, incluindo criador, não audiência única. Chamadas privadas mantêm interface própria. Presentes, reações, compartilhamento e WebSocket não fazem parte desta entrega. Consulta HTTP continua a cada 5 s, sem garantia de entrega instantânea. Execute npm run test:live para regras puras em Node 22.6+. Requer Channels e Realtime v0.16; sem nova migração se já estiver na v0.15. Testar em Android/iOS: camadas de vídeo nativo, gestos, teclado, acessibilidade, fades, exclusividade, remoção de comentários e perda de conexão. Não homologado nativamente.

## WebSocket das lives (Network v0.17)

A sinalização autenticada do chat passa pelo Gateway; o socket recebe apenas ready/changed, sem texto de comentários. A cada aviso, o app reconsulta a API com as permissões atuais. Mantém sincronização a cada 15 s quando conectado e fallback a cada 5 s quando desconectado, com reconexão automática. Não muda o visual nem o histórico por gesto. Requer Gateway e Realtime v0.17 e instalação de ws no servidor. Nenhuma dependência nativa nova. Não foi homologado em dispositivos; teste com contas fictícias.

## Reações e presentes (Network v0.18)

Corações gratuitos na live, com contador confirmado pela API e partículas animadas respeitando movimento reduzido. O espectador envia reações; criador observa. Pausar comentários e silenciar também restringe reações. O catálogo de presentes exibe quatro itens experimentais e o saldo fictício da Wallet API. Não permite comprar, enviar presentes ou debitar créditos. Requer Realtime v0.18 com migração e Gateway v0.17+. A interface mantém vídeo em tela cheia, histórico por gesto e botão Seguir apenas em live aberta. Execute npm run test:engagement para regras puras. Ainda não homologado em dispositivos.

## Envio de presentes de teste (Network v0.19)

O catálogo das lives permite confirmar o envio de um presente usando créditos fictícios. O servidor decide o preço, verifica acesso, saldo e destinatário e grava o resultado. Uma compra pendente por conta bloqueia novo envio; em resposta perdida, repita apenas a mesma tentativa ou consulte recibos. Não é feita recarga real e não há dinheiro, saque, estorno ou pagamento externo. A caixa Minha conta do app PriveHub inclui recibos, inclusive após sair da live. A tela do criador exibe eventos recentes de presentes liquidados. Não use com valores reais; requer Wallet e Realtime v0.19 com as duas migrações e chave compartilhada. Compilação e testes em dispositivos pendentes.
