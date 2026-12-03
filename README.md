# Ideias → DeepSeek Harness

App local, sem dependências, para **capturar ideias, refinar com o DeepSeek Harness (DSH) ou com a API da DeepSeek** e gerar prompts prontos para executar.

![Tela inicial](docs/tela-inicial.png)

## Começar

1. Tenha o Node.js instalado (18 ou mais recente).
2. Dê um duplo clique em **`iniciar.cmd`**.
3. O navegador abre em `http://127.0.0.1:5190`.

Também funciona abrir `index.html` direto, mas o servidor local é mais confiável para salvar. Se a porta 5190 estiver ocupada, o servidor tenta 5191, 5192 e assim por diante.

Para parar, feche a janela do servidor ou pressione `Ctrl+C`.

## No celular

![No celular](docs/tela-mobile.png)

Duas formas de usar:

- **Na mesma rede Wi-Fi (com IA)**: no PC, dê dois cliques em `iniciar-rede.cmd`. Ele mostra os endereços da rede, por exemplo `http://192.168.0.8:5190`. Abra esse endereço no celular (mesma rede do PC). Se o Windows perguntar, permita o Node.js em redes privadas. A chave da IA é cadastrada no próprio celular.
- **GitHub Pages (fora de casa)**: abra [donclaudito.github.io/ideias-dsh](https://donclaudito.github.io/ideias-dsh/). O app funciona para capturar, editar e gerar prompts. Para usar a IA no Pages, rode o `iniciar-rede.cmd` no PC e preencha **URL do serviço de IA** nos Ajustes do celular com o endereço da rede (ex.: `http://192.168.0.8:5190`). O PC precisa estar ligado e na mesma rede.

No navegador do celular, use **Adicionar à tela de início** para abrir como um app. No Android, o app instalado ganha o atalho **Nova ideia** (pressione o ícone) e aparece no menu **Compartilhar** de outros apps: o texto ou link compartilhado vira uma ideia. Esses atalhos precisam do app no GitHub Pages (HTTPS); o endereço da rede local é para usar direto no navegador.

## Gatilhos para criar

- **Celular (Android, app instalado):** pressione o ícone → **Nova ideia**, ou compartilhe um texto/link de outro app escolhendo **Ideias**.
- **PC:** tecla `N` fora de um campo de texto.
- **URL:** `?nova=1` cria uma ideia em branco; `?compartilhar=1&titulo=...&texto=...&url=...` cria a ideia preenchida.

## O ciclo

Sem a chave da API, o app não chama IA: ele organiza a ideia e monta o prompt; quem refina e executa é o DSH. Com a chave cadastrada, o refino também pode ser feito dentro do app.

1. **Capture**: escreva a ideia sem filtro.
2. **Refine**: clique em *Refinar ideia com IA* (se a API estiver configurada) ou gere o prompt no modo *Refinar* e cole no DSH.
3. **Traga de volta**: se usou o DSH, cole a resposta em *Resposta do DSH* e clique em *Incorporar ao refino*. As seções `## Título`, `## Problema`, `## Público` etc. preenchem os campos automaticamente.
4. **Planeje ou execute**: gere o prompt no modo *Planejar* ou *Executar* e cole no DSH.
5. **Revise**: depois da entrega, use o modo *Revisar* e atualize o status da ideia.

![Editor da ideia](docs/tela-editor.png)

## Usar IA (opcional)

1. Crie uma chave em [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys).
2. Abra **Ajustes → API da DeepSeek**, cole a chave, escolha o modelo (`deepseek-chat` ou `deepseek-reasoner`) e clique em **Testar conexão**.
3. Se a IA for rodar em outro endereço (celular ou GitHub Pages), preencha a **URL do serviço de IA** com o endereço do PC na rede local. No PC, deixe vazio.
4. Salve. No editor, clique em **Refinar ideia com IA**.
5. A resposta aparece em um modal. Revise e clique em **Aplicar ao refino**: as seções reconhecidas preenchem os campos.

A chave fica salva apenas no `localStorage` deste navegador. **Ela não entra no backup exportado** e não é enviada ao DSH. O serviço de IA repassa a chamada para a API da DeepSeek e não armazena a chave. As chamadas são cobradas pela sua conta DeepSeek.

No **GitHub Pages** não existe backend: o app abre e o fluxo de prompts funciona, mas a IA precisa da URL do serviço local (ou de um proxy compatível).

![Refino com IA](docs/tela-ia.png)

![Ajustes da API](docs/tela-ajustes.png)

## Modos de prompt

| Modo | Para quê |
| --- | --- |
| Refinar | transforma o rascunho em uma especificação curta e executável |
| Planejar | fases, decisões e riscos antes de codar |
| Executar | implementação ponta a ponta, com verificação e definição de pronto |
| Revisar | audita a entrega contra os critérios de sucesso |

O botão **Copiar prompt** copia o texto; **Baixar .md** salva um arquivo. O link **Abrir o DeepSeek Harness** usa a URL configurada nos Ajustes.

![Prompt gerado](docs/tela-prompt.png)

## Ajustes

Em **Ajustes** você define o que entra nos prompts e como a IA funciona:

- **API da DeepSeek**: chave, modelo e teste de conexão. Opcional.
- **URL do serviço de IA**: opcional; vazio usa o próprio servidor. No celular ou no Pages, aponte para o `iniciar-rede.cmd` do PC.
- **Pasta de trabalho**: o workspace indicado ao DSH. No servidor local, o app preenche isso sozinho na primeira vez. Em hospedagem (Hostinger/Pages), informe o caminho do projeto no seu PC.
- **Contexto técnico**: sistema, linguagem e preferências.
- **URL do DeepSeek Harness**: usada no link de atalho (padrão `http://127.0.0.1:3080`).

## Dados e backup

- As ideias ficam no `localStorage` **deste navegador**.
- **Exportar** gera um JSON com ideias e ajustes — **sem a chave da API**.
- **Importar** mescla pelo id: ideias novas entram, ideias com o mesmo id são atualizadas.
- Com a chave configurada, o texto da ideia é enviado à DeepSeek somente quando você usa o refino por IA. Fora isso, nada sai da máquina.

## Atalhos

| Tecla | Ação |
| --- | --- |
| `/` | foca a busca |
| `N` | cria uma ideia nova |
| `Ctrl+Enter` | gera o prompt da ideia aberta |
| `Ctrl+S` | salva na hora (o app também salva sozinho) |
| `Esc` | fecha o modal aberto |

## Estrutura

```
ideias/
  index.html          interface
  estilos.css         visual
  js/logica.js        núcleo testável (ideias, refino, prompts, chave)
  js/app.js           interação, persistência e IA
  app.js              entrada para hospedagens Node.js (Hostinger)
  servidor.mjs        servidor local e proxy da API da DeepSeek
  HOSTINGER.md        passo a passo de publicação no Hostinger
  iniciar.cmd         atalho local
  iniciar-rede.cmd    atalho para a rede local (celular)
  manifest.json       instalação, atalhos e compartilhamento no celular
  sw.js               service worker mínimo (instalação)
  icone.png           ícone do app (512)
  icone-192.png       ícone do app (192)
  testes/logica.test.mjs   testes do núcleo
  testes/e2e.mjs      fluxo real no navegador (CDP) com mock da DeepSeek
  testes/pages.mjs    verificação do app publicado no GitHub Pages
  docs/               capturas de tela
```

## Desenvolvimento

```bash
npm test        # testes da lógica (Node)
npm run qa      # fluxo real no Edge headless (Node 22+, Chromium instalado)
npm run qa:pages # confere o app publicado no GitHub Pages
npm start       # servidor em http://127.0.0.1:5190
node servidor.mjs --lan   # servidor acessível na rede local (celular)
```

`npm run qa` sobe um mock da API da DeepSeek na porta 5193 e testa o fluxo de IA sem gastar chamadas reais. `npm run qa:pages` abre o endereço publicado e confere o modo estático (sem backend). As capturas ficam em `testes/capturas/`. Em ambientes com sandbox, o navegador pode precisar de acesso total para abrir os canais internos do Chromium.

## Publicação

- Repositório: [github.com/donclaudito/ideias-dsh](https://github.com/donclaudito/ideias-dsh)
- App no GitHub Pages: [donclaudito.github.io/ideias-dsh](https://donclaudito.github.io/ideias-dsh/)

O repositório é público e **não contém chave de API**. A chave fica somente no navegador de quem usa.

## Hospedagem

Para subir no **Hostinger** (Node.js com IA ou hospedagem estática), siga o passo a passo em [HOSTINGER.md](HOSTINGER.md).

## Observações

- O servidor normal escuta apenas em `127.0.0.1`. O `iniciar-rede.cmd` usa `0.0.0.0` e mostra os endereços da rede; use só em redes confiáveis, porque o app não tem login.
- Sem a chave da API, tudo funciona offline, menos o refino por IA.
- A IA precisa de internet e de uma conta DeepSeek com saldo.
- A chave e as ideias ficam no navegador de cada dispositivo. O repositório público não contém chave.
- Se o navegador bloquear o armazenamento local (raro), use `iniciar.cmd` em vez de abrir o `index.html` direto.
- Para um projeto novo, ajuste a **pasta de trabalho** e confirme que o DSH tem permissão de escrita nela.
- O app foi feito para ser simples: o valor está no ciclo ideia → refino → prompt → execução, não em esconder o processo.
