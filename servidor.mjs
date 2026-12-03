import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { exec } from 'node:child_process';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));
const PORTA_BASE = Number(process.env.PORT || process.env.PORTA || 5190);
const HOSPEDADO = !!process.env.PORT;
const ABRIR = !HOSPEDADO && !process.argv.includes('--sem-abrir');
const LAN = process.argv.includes('--lan');
const HOST = LAN || HOSPEDADO ? '0.0.0.0' : '127.0.0.1';
const DEEPSEEK_BASE = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');

const LIMITE_CORPO = 512 * 1024;
const LIMITE_CONTEXTO = 60000;
const TIMEOUT_IA = 110000;
const TIMEOUT_MODELOS = 20000;
const VERSAO_APP = 1;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function aplicarCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Chave-Api');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function json(res, status, dados) {
  aplicarCors(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(dados));
}

function semConteudo(res) {
  aplicarCors(res);
  res.writeHead(204, { 'Content-Length': '0' });
  res.end();
}

function dentroDaRaiz(caminho) {
  const base = RAIZ.endsWith(sep) ? RAIZ : RAIZ + sep;
  return caminho === RAIZ || caminho.startsWith(base);
}

function responderTexto(res, status, corpo) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(corpo);
}

function lerCorpoJson(req, limite) {
  return new Promise((resolver, rejeitar) => {
    let tamanho = 0;
    let excedeu = false;
    const partes = [];

    req.on('data', (parte) => {
      if (excedeu) return;
      tamanho += parte.length;
      if (tamanho > limite) {
        excedeu = true;
        return;
      }
      partes.push(parte);
    });

    req.on('end', () => {
      if (excedeu) {
        rejeitar(Object.assign(new Error('O corpo da requisição é grande demais.'), { status: 413 }));
        return;
      }
      if (!partes.length) {
        resolver({});
        return;
      }
      try {
        resolver(JSON.parse(Buffer.concat(partes).toString('utf8')));
      } catch (erro) {
        rejeitar(Object.assign(new Error('JSON inválido.'), { status: 400 }));
      }
    });

    req.on('error', (erro) => rejeitar(erro));
  });
}

function chaveDoPedido(req) {
  const bruto = req.headers['x-chave-api'];
  const valor = Array.isArray(bruto) ? bruto[0] : bruto;
  return typeof valor === 'string' ? valor.trim() : '';
}

function statusCliente(status) {
  if (status === 400 || status === 401 || status === 402 || status === 404 || status === 429) return status;
  return 502;
}

function mensagemDeErro(status, dados) {
  const detalhe =
    dados && dados.error && typeof dados.error.message === 'string'
      ? dados.error.message.slice(0, 300)
      : '';
  let erro;
  switch (status) {
    case 401:
      erro = 'Chave da API inválida ou sem permissão. Confira a chave nos Ajustes.';
      break;
    case 402:
      erro = 'Saldo insuficiente na sua conta DeepSeek.';
      break;
    case 404:
      erro = 'O modelo configurado não foi encontrado na DeepSeek.';
      break;
    case 429:
      erro = 'Muitas requisições à DeepSeek. Aguarde um pouco e tente de novo.';
      break;
    case 400:
      erro = 'A DeepSeek recusou a requisição. Confira o modelo configurado.';
      break;
    default:
      erro =
        status >= 500
          ? 'A DeepSeek está com problemas no momento. Tente de novo em instantes.'
          : 'A DeepSeek respondeu com erro (HTTP ' + status + ').';
  }
  return { erro, detalhe, statusUpstream: status };
}

async function chamarDeepSeek(caminho, opcoes) {
  const controlador = new AbortController();
  const timer = setTimeout(() => controlador.abort(), opcoes.timeout);

  try {
    const resposta = await fetch(DEEPSEEK_BASE + caminho, {
      method: opcoes.metodo || 'GET',
      headers: Object.assign(
        { Authorization: 'Bearer ' + opcoes.chave },
        opcoes.corpo ? { 'Content-Type': 'application/json' } : {}
      ),
      body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
      signal: controlador.signal
    });
    const bruto = await resposta.text();
    let dados = null;
    if (bruto) {
      try {
        dados = JSON.parse(bruto);
      } catch (erro) {
        dados = null;
      }
    }
    return { resposta, dados };
  } finally {
    clearTimeout(timer);
  }
}

function limitarInteiro(valor, minimo, maximo, padrao) {
  const numero = typeof valor === 'number' && Number.isFinite(valor) ? valor : padrao;
  return Math.min(maximo, Math.max(minimo, Math.round(numero)));
}

function limitarNumero(valor, minimo, maximo, padrao) {
  const numero = typeof valor === 'number' && Number.isFinite(valor) ? valor : padrao;
  return Math.min(maximo, Math.max(minimo, numero));
}

function validarMensagens(corpo) {
  const mensagens = corpo && Array.isArray(corpo.mensagens) ? corpo.mensagens : null;
  if (!mensagens || !mensagens.length) {
    return { erro: 'Envie ao menos uma mensagem.' };
  }
  if (mensagens.length > 20) {
    return { erro: 'Envie no máximo 20 mensagens.' };
  }

  const limpas = [];
  let total = 0;
  for (const mensagem of mensagens) {
    if (!mensagem || typeof mensagem !== 'object') {
      return { erro: 'Mensagem inválida.' };
    }
    if (mensagem.role !== 'system' && mensagem.role !== 'user' && mensagem.role !== 'assistant') {
      return { erro: 'Papel de mensagem inválido.' };
    }
    const conteudo = typeof mensagem.content === 'string' ? mensagem.content.trim() : '';
    if (!conteudo) {
      return { erro: 'Mensagem vazia.' };
    }
    if (conteudo.length > 20000) {
      return { erro: 'Uma das mensagens é grande demais.' };
    }
    total += conteudo.length;
    if (total > LIMITE_CONTEXTO) {
      return { erro: 'O contexto enviado é grande demais.' };
    }
    limpas.push({ role: mensagem.role, content: conteudo });
  }
  return { mensagens: limpas };
}

async function tratarChat(req, res) {
  const chave = chaveDoPedido(req);
  if (!chave) {
    json(res, 400, { erro: 'Informe a chave da API da DeepSeek.' });
    return;
  }

  let corpo;
  try {
    corpo = await lerCorpoJson(req, LIMITE_CORPO);
  } catch (erro) {
    json(res, erro.status || 400, { erro: erro.message });
    return;
  }

  const validacao = validarMensagens(corpo);
  if (validacao.erro) {
    json(res, 400, { erro: validacao.erro });
    return;
  }

  const modelo = typeof corpo.modelo === 'string' ? corpo.modelo.trim() : '';
  if (!/^[A-Za-z0-9._:-]{2,80}$/.test(modelo)) {
    json(res, 400, { erro: 'Informe um modelo válido, como deepseek-chat.' });
    return;
  }

  const inicio = Date.now();
  try {
    const resultado = await chamarDeepSeek('/chat/completions', {
      metodo: 'POST',
      chave,
      timeout: TIMEOUT_IA,
      corpo: {
        model: modelo,
        messages: validacao.mensagens,
        stream: false,
        max_tokens: limitarInteiro(corpo.max_tokens, 64, 8000, 1800),
        temperature: limitarNumero(corpo.temperatura, 0, 2, 0.7)
      }
    });

    if (!resultado.resposta.ok) {
      json(res, statusCliente(resultado.resposta.status), mensagemDeErro(resultado.resposta.status, resultado.dados));
      return;
    }

    const escolha = resultado.dados && Array.isArray(resultado.dados.choices) ? resultado.dados.choices[0] : null;
    const texto =
      escolha && escolha.message && typeof escolha.message.content === 'string'
        ? escolha.message.content.trim()
        : '';

    if (!texto) {
      json(res, 502, { erro: 'A DeepSeek respondeu sem texto. Tente de novo.' });
      return;
    }

    json(res, 200, {
      texto,
      modelo: (resultado.dados && resultado.dados.model) || modelo,
      uso: (resultado.dados && resultado.dados.usage) || null,
      duracaoMs: Date.now() - inicio
    });
  } catch (erro) {
    if (erro && erro.name === 'AbortError') {
      json(res, 504, { erro: 'A DeepSeek demorou demais para responder. Tente de novo.' });
      return;
    }
    json(res, 502, {
      erro: 'Não consegui falar com a API da DeepSeek. Confira a conexão e tente de novo.'
    });
  }
}

async function tratarModelos(req, res) {
  const chave = chaveDoPedido(req);
  if (!chave) {
    json(res, 400, { erro: 'Informe a chave da API da DeepSeek.' });
    return;
  }

  try {
    const resultado = await chamarDeepSeek('/models', {
      metodo: 'GET',
      chave,
      timeout: TIMEOUT_MODELOS
    });

    if (!resultado.resposta.ok) {
      json(res, statusCliente(resultado.resposta.status), mensagemDeErro(resultado.resposta.status, resultado.dados));
      return;
    }

    const modelos =
      resultado.dados && Array.isArray(resultado.dados.data)
        ? resultado.dados.data
            .map((item) => (item && typeof item.id === 'string' ? item.id : ''))
            .filter(Boolean)
        : [];

    json(res, 200, { modelos });
  } catch (erro) {
    if (erro && erro.name === 'AbortError') {
      json(res, 504, { erro: 'A DeepSeek demorou demais para responder. Tente de novo.' });
      return;
    }
    json(res, 502, {
      erro: 'Não consegui falar com a API da DeepSeek. Confira a conexão e tente de novo.'
    });
  }
}

async function tratarApi(req, res, url) {
  if (req.method === 'OPTIONS') {
    semConteudo(res);
    return;
  }

  if (url.pathname === '/api/versao') {
    if (req.method !== 'GET') {
      json(res, 405, { erro: 'Use GET em /api/versao.' });
      return;
    }
    const dados = { app: 'ideias-dsh', versao: VERSAO_APP };
    if (!HOSPEDADO) dados.raiz = RAIZ;
    json(res, 200, dados);
    return;
  }

  if (url.pathname === '/api/chat') {
    if (req.method !== 'POST') {
      json(res, 405, { erro: 'Use POST em /api/chat.' });
      return;
    }
    await tratarChat(req, res);
    return;
  }

  if (url.pathname === '/api/modelos') {
    if (req.method !== 'GET') {
      json(res, 405, { erro: 'Use GET em /api/modelos.' });
      return;
    }
    await tratarModelos(req, res);
    return;
  }

  json(res, 404, { erro: 'Endpoint de API não encontrado.' });
}

function criarServidor() {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');

      if (url.pathname.startsWith('/api/')) {
        await tratarApi(req, res, url);
        return;
      }

      let caminhoRel = decodeURIComponent(url.pathname);
      if (caminhoRel === '/' || caminhoRel === '') caminhoRel = '/index.html';
      if (caminhoRel.endsWith('/')) caminhoRel += 'index.html';

      const caminho = join(RAIZ, caminhoRel);
      if (!dentroDaRaiz(caminho)) {
        responderTexto(res, 403, 'Acesso negado');
        return;
      }

      const conteudo = await readFile(caminho);
      const tipo = MIME[extname(caminho).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': tipo,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(conteudo);
    } catch (erro) {
      if (erro && erro.code === 'ENOENT') {
        responderTexto(res, 404, 'Arquivo não encontrado');
        return;
      }
      if (!res.headersSent) {
        responderTexto(res, 500, 'Erro ao processar a requisição');
      } else {
        res.end();
      }
    }
  });
}

function abrirNavegador(url) {
  if (!ABRIR) return;
  const comando =
    process.platform === 'win32'
      ? 'start "" "' + url + '"'
      : process.platform === 'darwin'
        ? 'open "' + url + '"'
        : 'xdg-open "' + url + '"';
  exec(comando, () => {});
}

async function instanciaExistente(porta) {
  const controlador = new AbortController();
  const timer = setTimeout(() => controlador.abort(), 1200);
  try {
    const resposta = await fetch('http://127.0.0.1:' + porta + '/api/versao', {
      signal: controlador.signal
    });
    if (!resposta.ok) return false;
    const dados = await resposta.json();
    return !!dados && dados.app === 'ideias-dsh';
  } catch (erro) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function enderecosDaRede(porta) {
  const encontrados = [];
  const interfaces = networkInterfaces();
  Object.keys(interfaces).forEach(function (nome) {
    (interfaces[nome] || []).forEach(function (info) {
      if (info && info.family === 'IPv4' && !info.internal) {
        encontrados.push({
          nome: nome,
          ip: info.address,
          endereco: 'http://' + info.address + ':' + porta
        });
      }
    });
  });

  function peso(ip) {
    if (ip.indexOf('192.168.') === 0) return 0;
    if (ip.indexOf('10.') === 0) return 1;
    if (ip.indexOf('172.') === 0) return 2;
    return 3;
  }

  encontrados.sort(function (a, b) {
    return peso(a.ip) - peso(b.ip);
  });
  return encontrados;
}

function iniciar(porta, restantes) {
  const servidor = criarServidor();

  servidor.once('error', async (erro) => {
    if (erro && erro.code === 'EADDRINUSE') {
      if (!HOSPEDADO) {
        const jaRodando = await instanciaExistente(porta);
        if (jaRodando) {
          const url = 'http://127.0.0.1:' + porta;
          console.log('');
          console.log('  O app já está rodando em ' + url);
          console.log('  Abrindo a instância existente...');
          console.log('');
          abrirNavegador(url);
          setTimeout(() => process.exit(0), 250);
          return;
        }
        if (restantes > 0) {
          iniciar(porta + 1, restantes - 1);
          return;
        }
      }
    }
    console.error('Não foi possível iniciar o servidor:', erro ? erro.message : erro);
    process.exit(1);
  });

  servidor.listen(porta, HOST, () => {
    const url = 'http://127.0.0.1:' + porta;
    console.log('');
    console.log('  Ideias — do rascunho ao prompt executável');
    if (HOSPEDADO) {
      console.log('  Rodando na hospedagem na porta ' + porta + '.');
    } else {
      console.log('  ' + url);
    }
    if (LAN) {
      const enderecos = enderecosDaRede(porta);
      if (enderecos.length) {
        console.log('');
        console.log('  Na rede local (celular no mesmo Wi-Fi):');
        enderecos.forEach(function (item) {
          console.log('  ' + item.endereco + '  (' + item.nome + ')');
        });
        console.log('');
        console.log('  Use o endereço da mesma rede do celular.');
        console.log('  Se o celular não abrir, permita o Node.js no firewall do Windows (rede privada).');
      } else {
        console.log('');
        console.log('  Nenhum endereço IPv4 de rede local encontrado.');
      }
    }
    if (!HOSPEDADO) {
      console.log('');
      console.log('  Feche esta janela (ou Ctrl+C) para parar.');
      console.log('');
    }
    abrirNavegador(url);
  });
}

iniciar(PORTA_BASE, 10);
