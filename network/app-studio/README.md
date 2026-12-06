# PriveHub Studio — v0.1 (Network v0.10)

Aplicativo único para criadores de vários canais. React Native 0.81, React 19.1, TypeScript e Expo SDK 54 (base selecionada explicitamente; não é a versão mais recente do Expo). Android e iOS como alvos, sem binários gerados. Não há banco local, serviço pago de build obrigatório nem Docker. A API existente é a fonte de verdade.

## Desenvolvimento local (Android primeiro)

1. Instale Node.js 22+, Android Studio, SDK Android e configure adb/JDK conforme a documentação Expo: https://docs.expo.dev/workflow/android-studio-emulator/ .
2. Inicie as APIs em network/ com PriveHub Manager; crie um administrador e aprove uma conta fictícia usando PriveHub Admin. A declaração de maioridade não é verificação real.
3. Em network/app-studio/, copie .env.example para .env. Para emulador Android padrão, use EXPO_PUBLIC_API_URL=http://10.0.2.2:8100 (host loopback). Alternativamente, com aparelho Android conectado por USB em ambiente privado de teste, execute adb reverse tcp:8100 tcp:8100 e use http://127.0.0.1:8100. No simulador iOS em macOS use 127.0.0.1 quando o Gateway estiver na mesma máquina. O Gateway permanece restrito a loopback. Não abra as portas de APIs internas, não exponha HTTP na rede.
4. Execute:

    npm install
    npx expo install --check
    npm run typecheck
    npm run android

A primeira compilação nativa requer internet, Android SDK e ferramentas locais. Para iOS, execute npm run ios em macOS com Xcode. A configuração usa uma base Expo versionada anterior à atual; não presume compatibilidade com o Expo Go instalado hoje. Use build de desenvolvimento compatível. Se a rede HTTP local for bloqueada pelo build/dispositivo, use configuração de debug específica ou um proxy HTTPS confiável. Não habilite tráfego HTTP global em build de distribuição. Para acesso remoto, configure exclusivamente HTTPS no Gateway por proxy reverso com certificado confiável e atualize EXPO_PUBLIC_API_URL antes de compilar. Nunca inclua segredos internos em variáveis EXPO_PUBLIC.

## O que está implementado

- Cadastro, login e consulta de verificação; solicitação de aprovação de criador após maioridade verificada; somente criador aprovado acessa o Studio.
- Uma conta pode criar e selecionar vários canais. Edição de perfil, criação e edição de planos, nível imutável.
- Publicações gratuitas, promocionais e exclusivas; álbuns, filtros e paginação, criação/edição de rascunho, revisão, arquivamento.
- Seleção de fotos e vídeos locais, envio binário sequencial por expo-file-system/legacy (sem base64), progresso, vínculo e desvínculo em rascunho por revision. O seletor copia arquivos para cache; tenta apagar as cópias após a fila. Não remove o original. Falhas de upload/vínculo interrompem a fila. Um arquivo enviado e não vinculado fica privado; consulte a lista e vincule novamente. Recarregue o estado do servidor em conflito de revisão. O limite de tamanho é o do host e do armazenamento/dispositivo; não há retomada de upload, upload em segundo plano confiável ou preview/reprodução nesta versão. Navegação e saída local ficam desabilitadas durante upload, mas encerramento do sistema ou suspensão de conta ainda podem interromper o fluxo.
- Lista de assinantes por canal e saldo fictício da conta, histórico recente de notificações e preferências.
- Lives/chamadas: consulta de preferências, convites e salas; recusa de convite e encerramento. Não inicia live nem aceita convite sem SDK de mídia nativo. Salvar preferências mantém disponibilidade desativada. Não há câmera, microfone, toque, push, chamadas pagas ou player. A listagem de salas usa a primeira página da conta e filtra o canal.
- Interface escura em português, navegação interna e estados de erro/carregamento.

## Segurança e testes

Sessão Bearer somente em memória; não é gravada em armazenamento persistente. Fechar o processo exige login novamente. Logout remove a sessão local e tenta revogar o token no servidor. Expiração/revogação é validada no servidor; o app retorna ao login em 401. Ao voltar ao primeiro plano, consulta a conta. A API controla a autorização por canal; nenhuma informação do app concede acesso. Configure somente uma origem confiável sem redirecionamentos, especialmente para upload nativo (o comportamento de redirect depende do cliente de rede). HTTPS obrigatório fora do modo de desenvolvimento em loopback/emulador. Não há armazenamento de documentos de identidade, credenciais administrativas, chaves LiveKit ou chaves de serviços no app.

Esta entrega é experimental e não foi compilada em Android/iOS. O install, typecheck, compatibilidade do Expo, envio com Content-Length, cancelamento, revisão, logout durante falhas e comportamento de rede precisam ser testados. Use exclusivamente dados e mídia fictícios. Teste com dois criadores, dois canais, conta pendente, suspensão, alteração concorrente de revisão, upload inválido, arquivo grande e fila interrompida. Não publique nas lojas nem use conteúdo real sem revisar requisitos legais, proteção de menores, consentimento, políticas de distribuição e segurança. A carteira e Realtime ainda operam em TEST.

Referências: https://expo.dev/sdk/54 ; https://docs.expo.dev/versions/v54.0.0/sdk/document-picker/ ; https://docs.expo.dev/versions/v54.0.0/sdk/filesystem-legacy/ .
