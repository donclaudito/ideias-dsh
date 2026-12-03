/* Verifica o app publicado no GitHub Pages (hospedagem estática, sem servidor). */
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CAPTURAS = join(RAIZ, 'testes', 'capturas');
const URL_PAGES = process.env.PAGES_URL || 'https://donclaudito.github.io/ideias-dsh/';
const PORTA_CDP = 9225;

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

async function alvoDaPagina() {
  for (let i = 0; i < 100; i++) {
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
  const limite = Date.now() + 15000;
  while (Date.now() < limite) {
    try {
      const pronto = await avaliar(
        cdp,
        "document.documentElement.dataset.appPronto === '1' && (!!document.querySelector('.tela-boas-vindas') || !!document.getElementById('campo-titulo'))"
      );
      if (pronto) return;
    } catch (erro) {
      /* recarregando */
    }
    await dormir(150);
  }
  throw new Error('O app não carregou no GitHub Pages.');
}

async function esperarCondicao(cdp, expressao, tempo) {
  const limite = Date.now() + (tempo || 8000);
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

async function capturar(cdp, nome) {
  const resultado = await cdp.cmd('Page.captureScreenshot', { format: 'png' });
  const caminho = join(CAPTURAS, nome);
  writeFileSync(caminho, Buffer.from(resultado.data, 'base64'));
  return caminho;
}

const perfil = mkdtempSync(join(tmpdir(), 'ideias-pages-'));
let cdp = null;
let navegador = null;

try {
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

  await cdp.cmd('Page.navigate', { url: URL_PAGES });
  await esperarApp(cdp);
  mkdirSync(CAPTURAS, { recursive: true });

  const titulo = await avaliar(cdp, 'document.title');
  assert.match(titulo, /Ideias/i);

  const boasVindas = await avaliar(cdp, "document.querySelector('.tela-boas-vindas h2').textContent");
  assert.match(boasVindas, /próxima ideia/i);

  // Gatilho 1: atalho "Nova ideia" do manifest (?nova=1)
  await cdp.cmd('Page.navigate', { url: URL_PAGES + '?nova=1' });
  await esperarApp(cdp);
  await esperarCondicao(
    cdp,
    "document.getElementById('campo-titulo') && location.search === ''"
  );
  const ideiaNova = await avaliar(
    cdp,
    `(function () {
      return {
        titulo: document.getElementById('campo-titulo').value,
        total: document.querySelectorAll('.item-ideia').length
      };
    })()`
  );
  assert.equal(ideiaNova.titulo, '');
  assert.equal(ideiaNova.total, 1);

  // Gatilho 2: compartilhar texto/URL de outro app
  await cdp.cmd('Page.navigate', {
    url:
      URL_PAGES +
      '?compartilhar=1&titulo=Ideia%20compartilhada&texto=Texto%20vindo%20de%20outro%20app&url=https%3A%2F%2Fexample.com'
  });
  await esperarApp(cdp);
  await esperarCondicao(
    cdp,
    "document.getElementById('campo-titulo') && document.getElementById('campo-titulo').value === 'Ideia compartilhada'"
  );
  const ideiaCompartilhada = await avaliar(
    cdp,
    `(function () {
      return {
        titulo: document.getElementById('campo-titulo').value,
        descricao: document.getElementById('campo-descricao').value,
        consulta: location.search,
        total: document.querySelectorAll('.item-ideia').length
      };
    })()`
  );
  assert.equal(ideiaCompartilhada.titulo, 'Ideia compartilhada');
  assert.ok(ideiaCompartilhada.descricao.includes('Texto vindo de outro app'));
  assert.ok(ideiaCompartilhada.descricao.includes('https://example.com'));
  assert.equal(ideiaCompartilhada.consulta, '');
  assert.ok(ideiaCompartilhada.total >= 2);

  const semChave = await avaliar(cdp, "document.getElementById('btn-ia').textContent");
  assert.equal(semChave, 'Configurar API da DeepSeek');

  await avaliar(cdp, "document.getElementById('btn-ia').click(); true");
  await dormir(200);
  const ajustesAbertos = await avaliar(
    cdp,
    `(function () {
      return {
        aberto: !document.getElementById('modal-config').hidden,
        campo: !!document.getElementById('config-ia-url'),
        foco: document.activeElement && document.activeElement.id
      };
    })()`
  );
  assert.equal(ajustesAbertos.aberto, true);
  assert.equal(ajustesAbertos.campo, true);
  assert.equal(ajustesAbertos.foco, 'config-chave');

  await avaliar(
    cdp,
    `(function () {
      document.getElementById('config-chave').value = 'sk-teste';
      document.getElementById('config-modelo').value = 'deepseek-chat';
      document.getElementById('salvar-config').click();
      return true;
    })()`
  );
  await dormir(700);

  const servicoPendente = await avaliar(cdp, "document.getElementById('btn-ia').textContent");
  assert.equal(servicoPendente, 'Configurar serviço de IA');

  await avaliar(cdp, "document.getElementById('btn-ia').click(); true");
  await dormir(250);
  const focoServico = await avaliar(
    cdp,
    `(function () {
      return {
        aberto: !document.getElementById('modal-config').hidden,
        foco: document.activeElement && document.activeElement.id
      };
    })()`
  );
  assert.equal(focoServico.aberto, true);
  assert.equal(focoServico.foco, 'config-ia-url');
  await avaliar(cdp, "document.getElementById('fechar-config').click(); true");
  await dormir(150);

  await avaliar(cdp, "document.getElementById('btn-gerar').click(); true");
  await dormir(200);
  const prompt = await avaliar(
    cdp,
    `(function () {
      return {
        aberto: !document.getElementById('modal-prompt').hidden,
        texto: document.getElementById('prompt-texto').value
      };
    })()`
  );
  assert.equal(prompt.aberto, true);
  assert.ok(prompt.texto.includes('Ideia compartilhada'));
  await avaliar(cdp, "document.getElementById('fechar-prompt').click(); true");
  await dormir(150);

  await avaliar(
    cdp,
    "document.querySelectorAll('.toast').forEach(function (item) { item.remove(); }); true"
  );
  const capturaDesktop = await capturar(cdp, '10-pages-desktop.png');

  await cdp.cmd('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true
  });
  await dormir(250);

  const movel = await avaliar(
    cdp,
    `(function () {
      var barra = document.getElementById('barra-movel');
      var retangulo = barra.getBoundingClientRect();
      return {
        largura: window.innerWidth,
        rolagem: document.documentElement.scrollWidth,
        barraVisivel: !barra.hidden && getComputedStyle(barra).display !== 'none',
        barraY: Math.round(retangulo.y),
        barraAltura: Math.round(retangulo.height),
        janela: window.innerHeight
      };
    })()`
  );
  assert.ok(movel.rolagem <= movel.largura + 1, 'O app publicado estoura na horizontal.');
  assert.equal(movel.barraVisivel, true);
  assert.ok(movel.barraY + movel.barraAltura <= movel.janela + 1);

  const capturaMovel = await capturar(cdp, '11-pages-mobile.png');

  assert.equal(cdp.excecoes.length, 0, 'Erros de JavaScript: ' + cdp.excecoes.join(' | '));

  console.log('\nGitHub Pages: OK');
  console.log('  ' + URL_PAGES);
  console.log('  boas-vindas: ' + boasVindas);
  console.log('  modo estático: ' + servicoPendente);
  console.log('  prompt: ' + prompt.texto.length + ' caracteres');
  console.log('  celular: ' + movel.largura + 'px sem estouro');
  console.log('  capturas: ' + capturaDesktop + ', ' + capturaMovel + '\n');
} catch (erro) {
  if (cdp && cdp.excecoes.length) {
    console.error('Erros de JavaScript: ' + cdp.excecoes.join(' | '));
  }
  console.error('\nTeste do GitHub Pages FALHOU');
  console.error(erro);
  process.exitCode = 1;
} finally {
  try {
    if (navegador) navegador.kill();
  } catch (erro) {
    /* ignora */
  }
  try {
    rmSync(perfil, { recursive: true, force: true });
  } catch (erro) {
    /* perfil pode estar em uso */
  }
}
