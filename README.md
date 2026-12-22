# Douglas Desk

Transforme celulares e tablets Android em um **Stream Deck profissional**, pelo cabo USB ou pelo Wi-Fi.
Funciona no navegador do celular ou no **app Douglas Desk para Android**, que lê o QR code e conecta sozinho.

## Download

| | |
|---|---|
| **Windows** (instalador, já traz o app Android) | [Douglas-Desk-Setup-2.0.0.exe](https://github.com/Douglaslopes24/Douglas-Desk/raw/downloads/Douglas-Desk-Setup-2.0.0.exe) |
| **Android** (app) | [DouglasDesk-2.0.0.apk](https://github.com/Douglaslopes24/Douglas-Desk/raw/downloads/DouglasDesk-2.0.0.apk) |

O instalador não é assinado digitalmente: na primeira vez, o Windows SmartScreen mostra “Mais informações › Executar assim mesmo”.

![editor](docs/editor.png)

| Celular (botões) | Celular (painel ao vivo) |
|---|---|
| ![](docs/celular.png) | ![](docs/celular-painel.png) |

## O que ele faz

| Recurso | Como funciona |
|---|---|
| **USB sem configuração** | Detecta o celular via ADB, cria o túnel (`adb reverse`), acorda a tela, abre o navegador e entra em tela cheia sozinho. |
| **Vários aparelhos ao mesmo tempo** | Cada celular/tablet (USB ou Wi-Fi) é um painel independente, com a própria página aberta. |
| **Wi-Fi com QR code** | Qualquer aparelho na rede (até iPhone/iPad). A chave do QR vira um cookie assinado; gerar chave nova desconecta todos. |
| **Perfis automáticos** | O painel troca de perfil sozinho conforme o programa em primeiro plano (ex.: abriu o OBS → perfil “Live”) e volta quando você sai dele. Também casa pelo título da janela (`title:youtube`). |
| **Macros** | Sequências de ações com esperas, em série ou em paralelo. Apertar de novo durante a execução **cancela** a macro. |
| **Botões liga/desliga com estado real** | O botão “Gravar” fica vermelho quando o OBS *realmente* está gravando (eventos do OBS em tempo real), mesmo que você tenha começado pelo próprio OBS. |
| **Toque longo** | Cada botão pode ter uma segunda ação ao segurar. |
| **Pastas** | Páginas escondidas que abrem por um botão, com “Voltar”. |
| **Painel ao vivo** | Páginas com CPU, memória (com gráfico), rede, tempo ligado, relógio, data, contagem regressiva e bateria do celular. |
| **Segurança** | PIN por botão (hash scrypt, bloqueio progressivo após 5 erros), confirmação no celular, comandos de terminal desativados por padrão, senhas no cofre do sistema (DPAPI). |
| **Editor visual** | Arrastar e soltar, Alt+arrastar duplica, Ctrl+C/V entre páginas, desfazer/refazer, gravação de atalhos apertando as teclas, ícones (emoji, 67 ícones vetoriais, imagem, texto, ícone do site, ícone do programa). |
| **Salvamento automático** | Cada mudança chega ao celular em ~0,3 s. Gravação atômica + backup diário (últimos 5). |

### Ações disponíveis

Atalho de teclado (inclusive sequências como `ctrl+k ctrl+c`) · Digitar texto (Unicode, acentos e emojis) · Abrir programa/atalho · Abrir site ou link (`spotify:`, `discord:`, `steam:`…) · Mídia e volume · Sistema (bloquear, suspender, desligar, captura, área de trabalho, microfone mudo…) · Ir para página · Trocar perfil · Macro · Esperar · Webhook/HTTP · OBS (cenas, gravar, transmitir, replay, câmera virtual, mutar fonte, modo estúdio) · Tocar som no PC · Contador · Comando de terminal (opcional).

## Como usar

1. No celular: **Configurações › Sobre › toque 7× em “Número da versão”**, depois **Opções do desenvolvedor › Depuração USB**.
2. Conecte o cabo e toque em **Permitir** no aviso do celular.
3. O painel abre sozinho. Edite os botões no PC — o celular atualiza na hora.

Sem o ADB instalado, o próprio programa oferece **Baixar ADB** (direto do Google) na tela *Dispositivos*.

### App Android (opcional)

O app **Douglas Desk para Android** (`DouglasDesk.apk`, vem junto no instalador do PC) deixa a conexão automática:

- **Instalar:** com o celular no cabo, clique em **Instalar app** em *Dispositivos*. Sem cabo, em *Pela rede Wi-Fi › Aplicativo Android › Ainda não tem o app?* aparece um QR code para baixar o APK.
- **Conectar pelo Wi-Fi:** ligue *Permitir acesso pela rede*, escolha **Aplicativo Android** e escaneie o QR code com o app. Ele salva o PC e, nas próximas vezes, conecta sozinho ao abrir.
- **IP mudou?** O app procura o PC na rede (UDP 8766) pelo identificador fixo dele e reconecta. A resposta da rede não leva a chave de acesso, que só vem pelo QR code.
- **Pelo cabo:** com o app instalado, o PC abre o painel no app em vez do navegador. Isso é configurável em *Ajustes › Abrir no celular com*.
- No app, o painel fica em tela cheia de verdade, com a tela sempre ligada e vibração nativa. O botão **⋮** (ou o *voltar*) abre o menu para recarregar ou trocar de PC.

## Desenvolvimento

```bash
npm install
```

```bash
npm start
```

```bash
npm test
```

Para mexer só no painel do celular, sem Electron (as ações aparecem no terminal em vez de apertar teclas):

```bash
npm run server
```

e abra `http://localhost:8765/` no navegador.

### Compilar o app Android

Precisa de JDK 17+ e do Android SDK (`ANDROID_HOME` ou `android/local.properties` com `sdk.dir=`):

```bash
npm run android
```

O APK sai em `android-dist/DouglasDesk.apk` e entra no próximo `npm run dist`. A chave de assinatura fica em `android/keystore.properties` (fora do git). Sem ela, o APK é assinado com a chave de depuração. **Guarde a chave:** atualizações do app precisam ser assinadas com a mesma.

### Gerar o instalador do Windows

Coloque as platform-tools do Android em `vendor/platform-tools/` (opcional — sem elas o usuário baixa pelo programa) e rode:

```bash
npm run dist
```

O resultado é `dist/Douglas-Desk-Setup-<versão>.exe`. Funciona no Windows e também no Linux/macOS **sem Wine**: o electron-builder empacota o app, `scripts/after-pack.js` grava ícone e versão no `.exe` (com `resedit`, em JavaScript puro) e o `makensis` compila `scripts/installer.nsi`.

O instalador é em português, instala só para o usuário atual (sem pedir administrador), cria atalhos na área de trabalho e no menu Iniciar, aparece em “Aplicativos instalados” e o desinstalador mantém a configuração dos botões. O `.exe` não é assinado digitalmente: na primeira vez o Windows SmartScreen mostra “Mais informações › Executar assim mesmo”.

## Arquitetura

```
main.js               Electron: janela, bandeja, IPC (lista fechada de canais em preload.js)
src/core/desk.js      Núcleo: liga tudo; não depende do Electron (testável em Node puro)
src/core/server.js    HTTP + WebSocket do painel; token por sessão, chave/cookie no Wi-Fi, CSP rígida
src/core/adb.js       Vários celulares, túnel reverso, navegador, bateria, pareamento Wi-Fi
src/core/actions/     Motor de ações (registro de tipos, macros canceláveis)
src/core/platform/    Teclado: PowerShell persistente com SendInput (Windows), osascript (macOS), xdotool (Linux)
src/core/obs.js       obs-websocket v5 persistente com eventos e reconexão
src/core/profiles.js  Troca automática de perfil pelo programa em primeiro plano
src/core/schema.js    Modelo da configuração: validação de tudo que entra + migração de versões
deck/                 Painel do celular (PWA)
renderer/             Editor do PC
test/                 21 testes (node:test), incluindo um OBS falso e o servidor real
```

## Como ele se compara ao app de referência

Este projeto foi feito a partir da análise do instalador **Xerife Deck 1.11.5** (Electron, NSIS). O código aqui é novo; o original serviu de referência de funcionalidades.

| | Xerife Deck 1.11.5 | Douglas Desk 2.0 |
|---|---|---|
| Comunicação com o celular | SSE (servidor → celular) + `POST` para cada toque | **WebSocket** bidirecional com latência medida na tela |
| Celulares | Um por vez | **Vários ao mesmo tempo** (USB + Wi-Fi) |
| Perfis | Não | **Perfis com troca automática** por programa/título |
| Estado dos botões | Sem retorno | **Liga/desliga** com estado real (OBS) ou interno |
| Macros | Lista simples | Série/paralelo, esperas, **cancelamento**, macros dentro de macros |
| OBS | Abre uma conexão por comando | Conexão **persistente** com eventos em tempo real |
| Teclado | `keybd_event` | **`SendInput`** + digitação Unicode real |
| Wi-Fi | Chave na URL a cada acesso | Chave vira **cookie HttpOnly assinado**; QR code |
| PIN | scrypt | scrypt + **bloqueio progressivo** |
| Comandos de terminal | Sempre disponíveis | **Desligados por padrão** |
| Editor | Formulários | **Arrastar e soltar**, desfazer/refazer, copiar/colar, gravar atalho |
| Configuração | Gravação direta | Gravação **atômica** + backups diários + migração |
| Testes | — | **21 testes automatizados** |
| Sistemas | Windows | Windows (completo), macOS/Linux (núcleo) |

Recursos do original que ficaram de fora desta versão: celular como caixa de som (áudio do PC), Spotify, Discord, clima, redes sociais e vídeo do YouTube.
