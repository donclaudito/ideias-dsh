/* Teste de fumaça real: sobe o servidor, abre o app no Edge headless via CDP,
   percorre o fluxo principal e salva capturas de tela. */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CAPTURAS = join(RAIZ, 'testes', 'capturas');
const PORTA_APP = 5191;
const PORTA_CDP = 9224;
const PORTA_MOCK = 5193;
const URL_APP = 'http://127.0.0.1:' + PORTA_APP + '/';

const EDGE =
  process.env.EDGE_PATH ||
  [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].find((caminho) => existsSync(caminho));

if (!EDGE) {
  console.error('Nenhum navegador Chromium encontrado para o teste.');
  process.exit(1);
}

const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

async function esperarHttp(url, tentativas = 80) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const resposta = await fetch(url);
      if (resposta.ok) return;
      if (resposta.status >= 500) throw new Error('HTTP ' + resposta.status);
    } catch (erro) {
      /* ainda subindo */
    }
    await dormir(150);
  }
  throw new Error('O servidor não respondeu em ' + url);
}

async function alvoDaPagina() {
  for (let i = 0; i < 80; i++) {
    try {
      const resposta = await fetch('http://127.0.0.1:' + PORTA_CDP + '/json/list');
      if (resposta.ok) {
        const alvos = await resposta.json();
        const pagina = alvos.find((alvo) => alvo.type === 'page');
        if (pagina && pagina.webSocketDebuggerUrl) return pagina;
      }
    } catch (erro) {
      /* CDP ainda subindo */
    }
    await dormir(150);
  }
  throw new Error('O CDP do navegador não respondeu.');
}

function conectar(wsUrl) {
  return new Promise((resolver, rejeitar) => {
    const ws = new WebSocket(wsUrl);
    const pendentes = new Map();
    const excecoes = [];
    let proximoId = 1;

    function cmd(method, params = {}) {
      return new Promise((ok, falhar) => {
        const id = proximoId++;
        pendentes.set(id, { ok, falhar });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    ws.addEventListener('open', () => resolver({ ws, cmd, excecoes }));
    ws.addEventListener('error', () => rejeitar(new Error('Falha no WebSocket do CDP.')));
    ws.addEventListener('message', (evento) => {
      let mensagem;
      try {
        mensagem = JSON.parse(evento.data);
      } catch (erro) {
        return;
      }
      if (mensagem.id && pendentes.has(mensagem.id)) {
        const pendente = pendentes.get(mensagem.id);
        pendentes.delete(mensagem.id);
        if (mensagem.error) pendente.falhar(new Error(mensagem.error.message));
        else pendente.ok(mensagem.result);
        return;
      }
      if (mensagem.method === 'Runtime.exceptionThrown') {
        const detalhe = mensagem.params.exceptionDetails;
        excecoes.push(
          (detalhe.exception && (detalhe.exception.description || detalhe.exception.value)) || detalhe.text
        );
      }
    });
  });
}

async function avaliar(cdp, expressao) {
  const resposta = await cdp.cmd('Runtime.evaluate', {
    expression: expressao,
    returnByValue: true,
    awaitPromise: true
  });
  if (resposta.exceptionDetails) {
    const detalhe =
      (resposta.exceptionDetails.exception &&
        (resposta.exceptionDetails.exception.description || resposta.exceptionDetails.exception.value)) ||
      resposta.exceptionDetails.text;
    throw new Error('Erro na página: ' + detalhe);
  }
  return resposta.result.value;
}

async function esperarApp(cdp) {
  const limite = Date.now() + 9000;
  while (Date.now() < limite) {
    try {
      const pronto = await avaliar(
        cdp,
        "document.documentElement.dataset.appPronto === '1' && !!document.getElementById('editor')"
      );
      if (pronto) return;
    } catch (erro) {
      /* contexto recarregando */
    }
    await dormir(120);
  }
  throw new Error('O app não carregou no navegador.');
}

async function capturar(cdp, nome) {
  const resultado = await cdp.cmd('Page.captureScreenshot', { format: 'png' });
  const caminho = join(CAPTURAS, nome);
  writeFileSync(caminho, Buffer.from(resultado.data, 'base64'));
  return caminho;
}

async function limparToasts(cdp) {
  await avaliar(
    cdp,
    "document.querySelectorAll('.toast').forEach(function (item) { item.remove(); }); true"
  );
}

async function esperarCondicao(cdp, expressao, tempo) {
  const limite = Date.now() + (tempo || 10000);
  while (Date.now() < limite) {
    try {
      if (await avaliar(cdp, expressao)) return true;
    } catch (erro) {
      /* contexto mudando */
    }
    await dormir(120);
  }
  throw new Error('Condição não atendida: ' + expressao);
}

const RESPOSTA_IA = [
  '## Título',
  'Leitor de recibos com IA',
  '',
  '## Problema',
  'Os recibos ficam espalhados e ninguém sabe o total do mês.',
  '',
  '## Público',
  'Famílias que guardam recibos e querem controlar os gastos.',
  '',
  '## Solução (MVP)',
  'Fotografar o recibo, revisar os itens e somar por categoria.',
  '',
  '## Entregável',
  'Página web local em HTML, CSS e JS.',
  '',
  '## Restrições',
  'Sem login e sem servidor.',
  '',
  '## Critérios de sucesso',
  '- Somar os itens',
  '- Manter o histórico',
  '',
  '## Perguntas em aberto',
  'Nenhuma'
].join('\n');

let ultimaChamadaIA = null;

const mockIA = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const autorizacao = req.headers.authorization || '';
  const responder = (status, dados) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(dados));
  };

  if (url.pathname === '/models') {
    if (autorizacao !== 'Bearer sk-teste') {
      responder(401, { error: { message: 'Authentication Fails' } });
      return;
    }
    responder(200, {
      object: 'list',
      data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }]
    });
    return;
  }

  if (url.pathname === '/chat/completions') {
    let corpo = '';
    req.on('data', (parte) => {
      corpo += parte;
    });
    req.on('end', () => {
      if (autorizacao !== 'Bearer sk-teste') {
        responder(401, { error: { message: 'Authentication Fails' } });
        return;
      }
      try {
        ultimaChamadaIA = JSON.parse(corpo);
      } catch (erro) {
        ultimaChamadaIA = null;
      }
      responder(200, {
        id: 'chatcmpl-mock',
        object: 'chat.completion',
        model: ultimaChamadaIA ? ultimaChamadaIA.model : 'deepseek-chat',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: RESPOSTA_IA },
            finish_reason: 'stop'
          }
        ],
        usage: { prompt_tokens: 120, completion_tokens: 240, total_tokens: 360 }
      });
    });
    return;
  }

  responder(404, { error: { message: 'not found' } });
});

await new Promise((resolver, rejeitar) => {
  mockIA.once('error', rejeitar);
  mockIA.listen(PORTA_MOCK, '127.0.0.1', resolver);
});

const servidor = spawn(process.execPath, ['servidor.mjs', '--sem-abrir'], {
  cwd: RAIZ,
  env: Object.assign({}, process.env, {
    PORTA: String(PORTA_APP),
    DEEPSEEK_BASE_URL: 'http://127.0.0.1:' + PORTA_MOCK
  }),
  stdio: 'ignore',
  windowsHide: true
});

const perfil = mkdtempSync(join(tmpdir(), 'ideias-edge-'));
let cdp = null;
let navegador = null;
let resumo = null;

try {
  await esperarHttp(URL_APP);

  navegador = spawn(
    EDGE,
    [
      '--headless=new',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--metrics-recording-only',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--remote-debugging-port=' + PORTA_CDP,
      '--user-data-dir=' + perfil,
      '--window-size=1440,900',
      'about:blank'
    ],
    { stdio: 'ignore', windowsHide: true }
  );

  const alvo = await alvoDaPagina();
  cdp = await conectar(alvo.webSocketDebuggerUrl);
  await cdp.cmd('Page.enable');
  await cdp.cmd('Runtime.enable');
  await cdp.cmd('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });

  await cdp.cmd('Page.navigate', { url: URL_APP });
  await esperarApp(cdp);

  mkdirSync(CAPTURAS, { recursive: true });

  const boasVindas = await avaliar(cdp, "document.querySelector('.tela-boas-vindas h2').textContent");
  assert.match(boasVindas, /próxima ideia/i);
  const capturaBoasVindas = await capturar(cdp, '01-boas-vindas.png');

  await avaliar(
    cdp,
    "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true })); true"
  );
  await dormir(120);

  await avaliar(
    cdp,
    `(function () {
      function preencher(id, valor) {
        var campo = document.getElementById(id);
        campo.value = valor;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      }
      preencher('campo-titulo', 'Leitor de recibos do mercado');
      preencher('campo-descricao', 'Um app que lê recibos fotografados e soma os gastos por categoria, para fechar o mês sem planilha manual.');
      preencher('campo-problema', 'Os recibos se perdem e os gastos do mês só são somados quando alguém tem paciência de digitar tudo.');
      preencher('campo-publico', 'Famílias que guardam o recibo do mercado e querem entender para onde o dinheiro foi.');
      preencher('campo-solucao', 'Fotografar o recibo, revisar os itens reconhecidos e ver o total por categoria. O histórico fica salvo no aparelho.');
      preencher('campo-entregavel', 'Página web local em HTML, CSS e JS, sem dependências, que abre no navegador do celular.');
      preencher('campo-restricoes', 'Sem login, sem servidor, funciona offline e a interface é em português.');
      preencher('campo-criterios', '1. Fotografar um recibo e ver os itens.\\n2. Corrigir um item errado.\\n3. Ver o total por categoria.\\n4. Recarregar e manter o histórico.');
      return true;
    })()`
  );

  await dormir(700);
  const salvo = await avaliar(
    cdp,
    `(function () {
      var dados = JSON.parse(localStorage.getItem('ideias.dsh.v1') || '[]');
      return { total: dados.length, titulo: dados[0] && dados[0].titulo, status: dados[0] && dados[0].status };
    })()`
  );
  assert.equal(salvo.total, 1);
  assert.equal(salvo.titulo, 'Leitor de recibos do mercado');

  const completude = await avaliar(cdp, "document.getElementById('pct-completude').textContent");
  assert.equal(completude, '100%');

  await avaliar(cdp, "document.querySelector('[data-modo=\"executar\"]').click(); true");
  await dormir(80);
  const modoAtivo = await avaliar(cdp, "document.querySelector('.modo.ativo').dataset.modo");
  assert.equal(modoAtivo, 'executar');

  const capturaEditor = await capturar(cdp, '02-editor-preenchido.png');

  await avaliar(cdp, "document.getElementById('btn-gerar').click(); true");
  await dormir(250);
  const prompt = await avaliar(
    cdp,
    `(function () {
      var campo = document.getElementById('prompt-texto');
      return {
        aberto: !document.getElementById('modal-prompt').hidden,
        texto: campo.value,
        contador: document.getElementById('prompt-contador').textContent,
        foco: document.activeElement && document.activeElement.id,
        rolagem: campo.scrollTop,
        inicio: campo.selectionStart,
        fim: campo.selectionEnd
      };
    })()`
  );
  assert.equal(prompt.aberto, true);
  assert.match(prompt.texto, /^# Tarefa de implementação/);
  assert.ok(prompt.texto.includes('Leitor de recibos do mercado'));
  assert.ok(prompt.texto.includes(RAIZ));
  assert.ok(prompt.texto.includes('## Definição de pronto'));
  assert.match(prompt.contador, /caracteres/);
  assert.equal(prompt.foco, 'btn-copiar');
  assert.equal(prompt.rolagem, 0);
  assert.equal(prompt.inicio, 0);
  assert.equal(prompt.fim, 0);
  const capturaPrompt = await capturar(cdp, '03-prompt.png');

  await avaliar(cdp, "document.getElementById('fechar-prompt').click(); true");
  await dormir(80);

  // Ajustes: pasta e URL entram no próximo prompt
  await avaliar(cdp, "document.getElementById('btn-config').click(); true");
  await dormir(120);
  await avaliar(
    cdp,
    `(function () {
      var pasta = document.getElementById('config-pasta');
      pasta.value = 'C:/projetos/demo';
      pasta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('config-url').value = 'http://127.0.0.1:3080';
      document.getElementById('salvar-config').click();
      return true;
    })()`
  );
  await dormir(150);
  const configSalva = await avaliar(
    cdp,
    `(function () {
      var cfg = JSON.parse(localStorage.getItem('ideias.dsh.config.v1') || '{}');
      return { pasta: cfg.pasta, modalFechado: document.getElementById('modal-config').hidden };
    })()`
  );
  assert.equal(configSalva.pasta, 'C:/projetos/demo');
  assert.equal(configSalva.modalFechado, true);

  await avaliar(cdp, "document.getElementById('btn-gerar').click(); true");
  await dormir(150);
  const promptComAjustes = await avaliar(cdp, "document.getElementById('prompt-texto').value");
  assert.ok(promptComAjustes.includes('C:/projetos/demo'));
  await avaliar(cdp, "document.getElementById('fechar-prompt').click(); true");
  await dormir(80);

  // Status atualiza a lista, os filtros e o armazenamento
  await avaliar(
    cdp,
    `(function () {
      var status = document.getElementById('campo-status');
      status.value = 'pronta';
      status.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`
  );
  await dormir(150);
  const statusSalvo = await avaliar(
    cdp,
    `(function () {
      var dados = JSON.parse(localStorage.getItem('ideias.dsh.v1') || '[]');
      var chip = document.querySelector('[data-filtro="pronta"]');
      return { status: dados[0] && dados[0].status, chip: chip ? chip.textContent : '' };
    })()`
  );
  assert.equal(statusSalvo.status, 'pronta');
  assert.match(statusSalvo.chip, /1/);
  await avaliar(
    cdp,
    `(function () {
      var status = document.getElementById('campo-status');
      status.value = 'capturada';
      status.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`
  );
  await dormir(100);

  const respostaSimulada = [
    '## Título',
    'Recibos do mercado',
    '',
    '## Problema',
    'Recibos se perdem e os gastos não são somados.',
    '',
    '## Público-alvo',
    'Famílias que guardam recibo de mercado.',
    '',
    '## Solução (MVP)',
    'Fotografar o recibo e extrair os itens.',
    '',
    '## Critérios de sucesso',
    '- Somar o total',
    '- Salvar histórico'
  ].join('\n');

  const respostaJson = JSON.stringify(respostaSimulada);
  await avaliar(
    cdp,
    `(function () {
      var campo = document.getElementById('campo-resposta');
      campo.value = ${respostaJson};
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-incorporar').click();
      return true;
    })()`
  );
  await dormir(300);

  const incorporado = await avaliar(
    cdp,
    `(function () {
      return {
        titulo: document.getElementById('campo-titulo').value,
        problema: document.getElementById('campo-problema').value,
        publico: document.getElementById('campo-publico').value,
        toasts: Array.prototype.map.call(document.querySelectorAll('.toast'), function (item) {
          return item.textContent;
        }).join(' | ')
      };
    })()`
  );
  assert.equal(incorporado.titulo, 'Recibos do mercado');
  assert.match(incorporado.problema, /Recibos se perdem/);
  assert.match(incorporado.publico, /Famílias/);
  assert.match(incorporado.toasts, /Refino atualizado/);

  await cdp.cmd('Page.reload');
  await dormir(300);
  await esperarApp(cdp);
  const persistiu = await avaliar(
    cdp,
    `(function () {
      return {
        itens: document.querySelectorAll('.item-ideia').length,
        titulo: document.querySelector('.item-titulo') ? document.querySelector('.item-titulo').textContent : '',
        completude: document.getElementById('pct-completude').textContent
      };
    })()`
  );
  assert.equal(persistiu.itens, 1);
  assert.equal(persistiu.titulo, 'Recibos do mercado');
  assert.equal(persistiu.completude, '100%');

  await avaliar(cdp, "document.getElementById('busca').value = 'zzz'; document.getElementById('busca').dispatchEvent(new Event('input', { bubbles: true })); true");
  await dormir(120);
  const vazioBusca = await avaliar(cdp, "document.querySelector('.lista-vazia') ? document.querySelector('.lista-vazia').textContent : ''");
  assert.match(vazioBusca, /Nada com esse filtro/);
  await avaliar(cdp, "document.querySelector('[data-limpar]').click(); true");
  await dormir(120);
  const voltouBusca = await avaliar(cdp, "document.querySelectorAll('.item-ideia').length");
  assert.equal(voltouBusca, 1);

  await cdp.cmd('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true
  });
  await dormir(350);
  const larguraMovel = await avaliar(
    cdp,
    `(function () {
      return {
        janela: window.innerWidth,
        documento: document.documentElement.scrollWidth,
        editor: document.getElementById('editor').scrollWidth,
        editorVisivel: document.getElementById('editor').clientWidth
      };
    })()`
  );
  assert.ok(
    larguraMovel.documento <= larguraMovel.janela + 1,
    'A página estourou horizontalmente no celular'
  );
  assert.ok(
    larguraMovel.editor <= larguraMovel.editorVisivel + 1,
    'O editor estourou horizontalmente no celular'
  );

  const layoutMovel = await avaliar(
    cdp,
    `(function () {
      function caixa(seletor) {
        var elemento = document.querySelector(seletor);
        if (!elemento) return null;
        var retangulo = elemento.getBoundingClientRect();
        var estilo = getComputedStyle(elemento);
        return {
          x: Math.round(retangulo.x),
          y: Math.round(retangulo.y),
          largura: Math.round(retangulo.width),
          altura: Math.round(retangulo.height),
          minWidth: estilo.minWidth,
          flexWrap: estilo.flexWrap
        };
      }
      var titulo = caixa('#campo-titulo');
      var acoes = caixa('.acoes-ideia');
      return {
        janela: window.innerWidth,
        linha: caixa('.linha-titulo'),
        titulo: titulo,
        acoes: acoes,
        sobrepostos:
          !!titulo &&
          !!acoes &&
          titulo.x < acoes.x + acoes.largura &&
          acoes.x < titulo.x + titulo.largura &&
          titulo.y < acoes.y + acoes.altura &&
          acoes.y < titulo.y + titulo.altura
      };
    })()`
  );
  console.log('  layout móvel: ' + JSON.stringify(layoutMovel));
  assert.equal(layoutMovel.sobrepostos, false, 'Título e ações se sobrepõem no celular');

  const barraMovel = await avaliar(
    cdp,
    `(function () {
      var barra = document.getElementById('barra-movel');
      var retangulo = barra.getBoundingClientRect();
      return {
        visivel: !barra.hidden && getComputedStyle(barra).display !== 'none',
        y: Math.round(retangulo.y),
        altura: Math.round(retangulo.height),
        janela: window.innerHeight
      };
    })()`
  );
  assert.equal(barraMovel.visivel, true);
  assert.ok(barraMovel.y + barraMovel.altura <= barraMovel.janela + 1);

  const capturaMovel = await capturar(cdp, '04-editor-mobile.png');

  await cdp.cmd('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await dormir(200);
  const capturaFinal = await capturar(cdp, '05-editor-final.png');

  // --- IA: proxy local + mock da API da DeepSeek ---
  const cartaoSemChave = await avaliar(cdp, "document.getElementById('btn-ia').textContent");
  assert.equal(cartaoSemChave, 'Configurar API da DeepSeek');

  await avaliar(cdp, "document.getElementById('btn-ia').click(); true");
  await dormir(180);
  const semChave = await avaliar(
    cdp,
    `(function () {
      return {
        configAberto: !document.getElementById('modal-config').hidden,
        foco: document.activeElement && document.activeElement.id
      };
    })()`
  );
  assert.equal(semChave.configAberto, true);
  assert.equal(semChave.foco, 'config-chave');
  await avaliar(cdp, "document.getElementById('fechar-config').click(); true");
  await dormir(100);

  await avaliar(cdp, "document.getElementById('btn-config').click(); true");
  await dormir(150);
  await avaliar(
    cdp,
    `(function () {
      document.getElementById('config-chave').value = 'sk-teste';
      document.getElementById('config-modelo').value = 'deepseek-chat';
      document.getElementById('btn-testar-api').click();
      return true;
    })()`
  );
  await esperarCondicao(
    cdp,
    "document.getElementById('status-api').textContent.indexOf('Conexão OK') !== -1",
    10000
  );
  const statusConexao = await avaliar(cdp, "document.getElementById('status-api').textContent");
  assert.match(statusConexao, /Conexão OK/);
  await limparToasts(cdp);
  const capturaAjustesIA = await capturar(cdp, '06-ajustes-ia.png');

  await avaliar(cdp, "document.getElementById('salvar-config').click(); true");
  await dormir(250);
  const cartaoIA = await avaliar(
    cdp,
    `(function () {
      var cfg = JSON.parse(localStorage.getItem('ideias.dsh.config.v1') || '{}');
      var api = JSON.parse(localStorage.getItem('ideias.dsh.api.v1') || '{}');
      return {
        botao: document.getElementById('btn-ia').textContent,
        nota: document.getElementById('ia-card-nota').textContent,
        chaveSalva: api.chave || '',
        chaveNoConfig: typeof cfg.chave !== 'undefined'
      };
    })()`
  );
  assert.equal(cartaoIA.botao, 'Refinar ideia com IA');
  assert.match(cartaoIA.nota, /deepseek-chat/);
  assert.equal(cartaoIA.chaveSalva, 'sk-teste');
  assert.equal(cartaoIA.chaveNoConfig, false);

  await avaliar(cdp, "document.getElementById('btn-ia').click(); true");
  await esperarCondicao(cdp, "!document.getElementById('btn-ia-aplicar').disabled", 12000);
  await dormir(120);
  const resultadoIA = await avaliar(
    cdp,
    `(function () {
      return {
        modal: !document.getElementById('modal-ia').hidden,
        texto: document.getElementById('ia-resultado').textContent,
        meta: document.getElementById('ia-meta').textContent,
        secoes: document.getElementById('ia-secoes').textContent,
        rodape: document.getElementById('ia-rodape').textContent,
        foco: document.activeElement && document.activeElement.id
      };
    })()`
  );
  assert.equal(resultadoIA.modal, true);
  assert.match(resultadoIA.texto, /## Problema/);
  assert.ok(resultadoIA.texto.includes('Leitor de recibos com IA'));
  assert.match(resultadoIA.meta, /deepseek-chat/);
  assert.match(resultadoIA.secoes, /Problema/);
  assert.match(resultadoIA.rodape, /seção/);
  assert.equal(resultadoIA.foco, 'btn-ia-aplicar');
  await limparToasts(cdp);
  const capturaResultadoIA = await capturar(cdp, '07-ia-resultado.png');

  assert.ok(ultimaChamadaIA, 'O servidor não repassou a chamada para a DeepSeek.');
  assert.equal(ultimaChamadaIA.model, 'deepseek-chat');
  const mensagensEnviadas = JSON.stringify(ultimaChamadaIA.messages || []);
  assert.ok(mensagensEnviadas.includes('Recibos do mercado'));
  assert.ok(!mensagensEnviadas.includes('sk-teste'));
  assert.ok(!mensagensEnviadas.includes('Bearer'));

  await avaliar(cdp, "document.getElementById('btn-ia-aplicar').click(); true");
  await dormir(350);
  const aplicadoIA = await avaliar(
    cdp,
    `(function () {
      return {
        titulo: document.getElementById('campo-titulo').value,
        problema: document.getElementById('campo-problema').value,
        publico: document.getElementById('campo-publico').value,
        status: document.getElementById('campo-status').value,
        modalFechado: document.getElementById('modal-ia').hidden
      };
    })()`
  );
  assert.equal(aplicadoIA.titulo, 'Leitor de recibos com IA');
  assert.match(aplicadoIA.problema, /recibos/i);
  assert.match(aplicadoIA.publico, /Famílias/);
  assert.equal(aplicadoIA.status, 'refinando');
  assert.equal(aplicadoIA.modalFechado, true);
  await limparToasts(cdp);
  const capturaEditorIA = await capturar(cdp, '08-editor-com-ia.png');

  // Erro de chave: no teste de conexão e no refino
  await avaliar(cdp, "document.getElementById('btn-config').click(); true");
  await dormir(120);
  await avaliar(
    cdp,
    `(function () {
      document.getElementById('config-chave').value = 'sk-ruim';
      document.getElementById('btn-testar-api').click();
      return true;
    })()`
  );
  await esperarCondicao(
    cdp,
    "document.getElementById('status-api').textContent.indexOf('inválida') !== -1",
    8000
  );
  const statusInvalido = await avaliar(cdp, "document.getElementById('status-api').textContent");
  assert.match(statusInvalido, /inválida|permissão/i);
  await avaliar(cdp, "document.getElementById('salvar-config').click(); true");
  await dormir(250);

  await avaliar(cdp, "document.getElementById('btn-ia').click(); true");
  await esperarCondicao(cdp, "!document.getElementById('ia-erro').hidden", 8000);
  await dormir(150);
  const erroIA = await avaliar(
    cdp,
    `(function () {
      return {
        mensagem: document.getElementById('ia-mensagem-erro').textContent,
        aplicarDesabilitado: document.getElementById('btn-ia-aplicar').disabled,
        foco: document.activeElement && document.activeElement.id
      };
    })()`
  );
  assert.match(erroIA.mensagem, /inválida|permissão/i);
  assert.equal(erroIA.aplicarDesabilitado, true);
  assert.equal(erroIA.foco, 'btn-ia-tentar');
  await limparToasts(cdp);
  const capturaErroIA = await capturar(cdp, '09-ia-erro.png');

  await avaliar(cdp, "document.getElementById('fechar-ia').click(); true");
  await dormir(150);

  // Restaura a chave válida para deixar o perfil de teste consistente
  await avaliar(cdp, "document.getElementById('btn-config').click(); true");
  await dormir(120);
  await avaliar(
    cdp,
    `(function () {
      document.getElementById('config-chave').value = 'sk-teste';
      document.getElementById('salvar-config').click();
      return true;
    })()`
  );
  await dormir(200);

  assert.equal(cdp.excecoes.length, 0, 'Erros de JavaScript: ' + cdp.excecoes.join(' | '));

  resumo = {
    ok: true,
    promptCaracteres: prompt.texto.length,
    capturas: [
      capturaBoasVindas,
      capturaEditor,
      capturaPrompt,
      capturaMovel,
      capturaFinal,
      capturaAjustesIA,
      capturaResultadoIA,
      capturaEditorIA,
      capturaErroIA
    ],
    telas: {
      boasVindas,
      completude,
      persistencia: persistiu,
      larguraMovel,
      layoutMovel,
      barraMovel,
      focoPrompt: prompt.foco,
      ia: {
        statusConexao,
        cartaoIA: { botao: cartaoIA.botao, nota: cartaoIA.nota, chaveNoConfig: cartaoIA.chaveNoConfig },
        resultadoIA: {
          meta: resultadoIA.meta,
          secoes: resultadoIA.secoes,
          rodape: resultadoIA.rodape,
          foco: resultadoIA.foco
        },
        aplicadoIA,
        erroIA,
        promptEnviadoTamanho: mensagensEnviadas.length
      }
    }
  };
  console.log('\nQA no navegador: OK');
  console.log('  boas-vindas: ' + boasVindas);
  console.log('  prompt: ' + prompt.texto.length + ' caracteres');
  console.log('  persistência: ' + persistiu.itens + ' ideia(s), ' + persistiu.completude);
  console.log('  celular: ' + larguraMovel.janela + 'px sem estouro');
  console.log('  IA: ' + resultadoIA.meta + ' / ' + resultadoIA.rodape);
  console.log('  capturas em ' + CAPTURAS + '\n');
} catch (erro) {
  console.error('\nQA no navegador FALHOU');
  console.error(erro && erro.stack ? erro.stack : erro);
  if (cdp && cdp.excecoes.length) console.error('\nExceções na página:\n' + cdp.excecoes.join('\n'));
  process.exitCode = 1;
} finally {
  try {
    if (cdp) cdp.ws.close();
  } catch (erro) {
    /* ignora */
  }
  try {
    if (navegador && navegador.pid) {
      spawnSync('taskkill', ['/PID', String(navegador.pid), '/T', '/F'], { stdio: 'ignore' });
    }
  } catch (erro) {
    /* ignora */
  }
  try {
    servidor.kill();
  } catch (erro) {
    /* ignora */
  }
  try {
    mockIA.closeAllConnections();
  } catch (erro) {
    /* ignora */
  }
  try {
    await new Promise((resolver) => mockIA.close(resolver));
  } catch (erro) {
    /* ignora */
  }
  await dormir(300);
  try {
    rmSync(perfil, { recursive: true, force: true });
  } catch (erro) {
    /* perfil pode estar em uso */
  }
  if (resumo) {
    writeFileSync(join(RAIZ, 'testes', 'resultado.json'), JSON.stringify(resumo, null, 2));
  }
}
