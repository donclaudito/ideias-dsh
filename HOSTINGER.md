# Subir no Hostinger

Este projeto tem duas formas de publicação. A escolha depende do seu plano.

## 1. Descobrir o tipo de plano

No hPanel:

1. Abra **Websites** e clique em **Gerenciar** no seu site.
2. Vá em **Avançado**.
3. Procure **Node.js** ou **Setup Node.js App**.

- Se existir: seu plano aceita o app completo, **com IA** (normalmente planos Business/Cloud).
- Se não existir: o plano é só de arquivos/PHP. Dá para publicar a interface e os prompts, mas **a IA não roda** nesse plano (veja a opção estática abaixo).

## 2. Opção A — Node.js (recomendada, com IA)

Arquivo para upload: **`hostinger-node.zip`**.

1. No hPanel, em **Avançado → Node.js / Setup Node.js App**, clique em **Criar aplicação**.
2. Escolha Node.js **18, 20 ou 22**.
3. Em **Application root**, use a pasta do site ou uma pasta própria do app.
4. Em **Application startup file**, informe **`app.js`**.
5. Em **Build command**, use **`npm install`** (o projeto não tem dependências, mas o comando é aceito).
6. Em **Start command**, use **`npm start`**.
7. Envie o `hostinger-node.zip` para a pasta da aplicação pelo **Gerenciador de Arquivos** e extraia. Os arquivos devem ficar assim na raiz:

   ```text
   app.js
   servidor.mjs
   package.json
   index.html
   estilos.css
   manifest.json
   sw.js
   icone.png
   icone-192.png
   js/app.js
   js/logica.js
   ```

8. Reinicie a aplicação no hPanel.
9. Abra o domínio e confira `https://seudominio.com/api/versao`. Deve responder um JSON com `"app":"ideias-dsh"`.
10. Ative o **SSL** e, se quiser, **Forçar HTTPS** no hPanel.
11. No app, abra **Ajustes → API da DeepSeek**, cole sua chave e salve. A IA usa o mesmo domínio; não precisa preencher a URL do serviço de IA.
12. Ainda em **Ajustes → Pasta de trabalho**, informe o caminho do projeto **no seu PC** (ex.: `C:\projetos\meu-app`). O servidor hospedado não conhece os arquivos da sua máquina, então ele não preenche esse caminho sozinho.

O servidor detecta a variável `PORT` da Hostinger, escuta em `0.0.0.0` e não tenta abrir navegador no servidor.

## 3. Opção B — Hospedagem estática (sem IA no domínio)

Arquivo para upload: **`hostinger-static.zip`**.

1. No hPanel, abra **Gerenciador de Arquivos**.
2. Entre em **`public_html`** (ou na pasta do subdomínio).
3. Envie o `hostinger-static.zip` e use **Extrair**.
4. Confirme que `index.html` está na raiz.
5. Ative o **SSL** no hPanel.
6. Abra o domínio. Captura, edição, backup e geração de prompts funcionam.
7. A IA não funciona nesse domínio porque não existe `/api`. O cartão **Assistente IA** mostra **Configurar serviço de IA**.

Para ter IA mesmo com a interface estática:

- publique o pacote Node em um subdomínio (por exemplo `ia.seudominio.com`);
- no app estático, abra **Ajustes → URL do serviço de IA** e informe `https://ia.seudominio.com`;
- salve e teste.

## 4. Segurança e acesso

- **Não envie a senha do hPanel por chat.**
- O caminho mais seguro é você mesmo enviar o ZIP pelo **Gerenciador de Arquivos**.
- Se preferir que eu suba por SFTP/SSH, crie um usuário temporário com acesso apenas à pasta do site, de preferência com chave SSH. Remova o acesso depois.
- A chave da DeepSeek fica no navegador de quem usa; o servidor Node não a armazena e ela não entra no ZIP nem no backup exportado.

## 5. Problemas comuns

- **503 / aplicação não inicia:** confira o startup file `app.js`, a versão do Node e os logs do Node.js no hPanel.
- **Página abre, mas IA falha:** confira `/api/versao`; se não existir, o domínio está estático. Use a opção A ou aponte a URL do serviço de IA para o Node.
- **Chave inválida:** confira a chave e o saldo na conta DeepSeek.
- **Service worker/atalhos no celular:** precisam de HTTPS. Ative o SSL no Hostinger.
