# PriveHub — app dos usuários v0.1 (Network v0.11)

Aplicativo único para seguir e acessar vários canais. React Native 0.81.5, React 19.1, Expo SDK 54 e TypeScript, mantendo a base do Studio. A combinação expo-image, expo-video e expo-crypto segue as versões registradas no arquivo bundledNativeModules.json do SDK 54. Não há build APK/IPA nesta entrega.

## Instalação de desenvolvimento

Inicie as APIs com o Manager, crie uma conta administrativa, cadastre usuários fictícios e verifique a maioridade no Admin. Crie canais e publicações fictícias no Studio ou pela API. Para Android Studio, use o SDK/JDK exigido pelo Expo e emulador padrão. Dentro de network/app-user/:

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
- Feed de lives autorizadas, sem player ao vivo ou solicitação de chamada neste estágio; integração nativa LiveKit pendente.
- Conta, carteira fictícia, avisos persistentes, preferências, marcação de leitura. Ao abrir aviso, o recurso é consultado novamente e pode estar indisponível. Não há push.

## Sessões e segurança

Bearer somente em memória. Sessão não é restaurada após fechar processo. Logout local tenta revogar token remoto; falha é informada. 401 nas APIs JSON invalida a sessão correspondente. A navegação privada é desmontada ao sair do primeiro plano; na volta, exige consulta bem-sucedida da conta antes de renderizar novamente. O preview também fecha ao sair do primeiro plano. Não há cache offline intencional. O servidor continua responsável por autorização e revogação. Não assuma que bloquear o app evita captura pelo sistema operacional.

A versão é experimental, sem compilação nativa ou execução de TypeScript confirmadas. Teste com contas fictícias, canais separados, assinatura gratuita/cortesia, post exclusivo sem autorização, bloqueio de conta/canal, revogação, feed com páginas vazias, denúncias, logout, retorno do background, HEAD/Range e reproduções de arquivos fictícios. Teste redirects e ausência de cache em cada plataforma. Não utilize dados reais ou distribua o app antes de homologação, revisão de segurança, mecanismos de verificação/consentimento e requisitos legais e das plataformas. LiveKit, chamadas, push e pagamentos reais continuam pendentes.

Referências: https://github.com/expo/expo/blob/sdk-54/packages/expo/bundledNativeModules.json ; https://docs.expo.dev/versions/v54.0.0/sdk/image/ ; https://docs.expo.dev/versions/v54.0.0/sdk/video/ .
