/* Ideias -> DeepSeek Harness — interface e interação. */
(function () {
  'use strict';

  const L = window.Logica;

  const estado = {
    ideias: L.carregarIdeias(),
    config: L.CONFIG_PADRAO,
    api: L.carregarApi(),
    servidorIA: false,
    selecionadaId: null,
    filtro: 'todas',
    busca: '',
    modo: 'executar',
    opcoes: { contexto: true, perguntas: true },
    prompt: '',
    timerSalvar: null,
    ia: {
      carregando: false,
      resultado: '',
      erro: '',
      secoes: [],
      abort: null,
      modelo: '',
      duracaoMs: 0,
      uso: null
    }
  };

  let testandoApi = false;

  let focoAnterior = null;

  /* ---------- utilidades ---------- */

  function $(seletor, raiz) {
    return (raiz || document).querySelector(seletor);
  }

  function $$(seletor, raiz) {
    return Array.from((raiz || document).querySelectorAll(seletor));
  }

  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizarBusca(valor) {
    return String(valor || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function quando(iso) {
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) return '';
    const minutos = Math.round((Date.now() - data.getTime()) / 60000);
    if (minutos < 1) return 'agora';
    if (minutos < 60) return 'há ' + minutos + ' min';
    const horas = Math.round(minutos / 60);
    if (horas < 24) return 'há ' + horas + ' h';
    const dias = Math.round(horas / 24);
    if (dias === 1) return 'ontem';
    if (dias < 7) return 'há ' + dias + ' dias';
    return data.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  }

  function dataCurta(iso) {
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) return '—';
    return data.toLocaleDateString('pt-BR');
  }

  function ordemRecentes(a, b) {
    return String(b.atualizadaEm).localeCompare(String(a.atualizadaEm));
  }

  function normalizarChave(valor) {
    return String(valor || '')
      .trim()
      .replace(/^Bearer\s+/i, '');
  }

  function chaveApi() {
    return normalizarChave(estado.api && estado.api.chave);
  }

  function modeloApi() {
    const modelo = estado.api && estado.api.modelo ? String(estado.api.modelo).trim() : '';
    return modelo || L.MODELO_PADRAO;
  }

  function baseIA() {
    const url = estado.config && estado.config.iaUrl ? String(estado.config.iaUrl).trim() : '';
    return url.replace(/\/+$/, '');
  }

  function temConfigSalva() {
    try {
      return localStorage.getItem(L.CHAVE_CONFIG) !== null;
    } catch (erro) {
      return false;
    }
  }

  function atualizarCartaoIA() {
    const botao = document.getElementById('btn-ia');
    const nota = document.getElementById('ia-card-nota');
    if (!botao || !nota) return;

    const servico = baseIA();
    const disponivel = estado.servidorIA || !!servico;

    botao.classList.remove('ia', 'fantasma');
    nota.classList.remove('ok');

    if (!chaveApi()) {
      botao.textContent = 'Configurar API da DeepSeek';
      botao.classList.add('fantasma');
      nota.textContent = 'Cadastre a chave nos Ajustes para usar a IA.';
      return;
    }

    if (!disponivel) {
      botao.textContent = 'Configurar serviço de IA';
      botao.classList.add('fantasma');
      nota.textContent = 'A IA precisa do servidor local ou de uma URL de serviço nos Ajustes.';
      return;
    }

    botao.textContent = 'Refinar ideia com IA';
    botao.classList.add('ia');

    if (servico) {
      nota.textContent =
        'Chave ativa · ' + modeloApi() + (estado.servidorIA ? ' · serviço externo' : ' · serviço externo sem resposta');
    } else {
      nota.textContent = 'Chave ativa · ' + modeloApi();
    }
    if (!servico || estado.servidorIA) nota.classList.add('ok');
  }

  function secoesDetectadas(texto) {
    const secoes = L.extrairSecoes(texto);
    const vistos = {};
    const resultado = [];
    const rotulos = [{ chave: 'titulo', rotulo: 'Título' }].concat(L.CAMPOS);
    secoes.forEach(function (secao) {
      const chave = L.chaveDaSecao(secao.titulo);
      if (!chave || chave === 'perguntas' || vistos[chave]) return;
      vistos[chave] = true;
      const campo = rotulos.find(function (item) {
        return item.chave === chave;
      });
      resultado.push({ chave: chave, rotulo: campo ? campo.rotulo : chave });
    });
    return resultado;
  }

  function iconeFaisca() {
    return (
      '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M12 1.8l2.35 7.85L22.2 12l-7.85 2.35L12 22.2l-2.35-7.85L1.8 12l7.85-2.35z"/>' +
      '</svg>'
    );
  }

  function iconeBusca() {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">' +
      '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>'
    );
  }

  /* ---------- seleção e listagem ---------- */

  function ideiaSelecionada() {
    if (!estado.selecionadaId) return null;
    const achada = estado.ideias.find(function (ideia) {
      return ideia.id === estado.selecionadaId;
    });
    return achada || null;
  }

  function filtrarIdeias() {
    const termo = normalizarBusca(estado.busca.trim());
    return estado.ideias
      .filter(function (ideia) {
        return estado.filtro === 'todas' || ideia.status === estado.filtro;
      })
      .filter(function (ideia) {
        if (!termo) return true;
        const alvo = normalizarBusca(
          [
            ideia.titulo,
            ideia.descricao,
            ideia.problema,
            ideia.publico,
            ideia.solucao,
            ideia.entregavel,
            ideia.restricoes,
            ideia.criterios,
            (ideia.tags || []).join(' ')
          ].join(' ')
        );
        return alvo.indexOf(termo) !== -1;
      })
      .sort(ordemRecentes);
  }

  function selecionar(id, focarTitulo) {
    persistir();
    estado.selecionadaId = id;
    renderLista();
    renderEditor();
    if (focarTitulo) {
      setTimeout(function () {
        const campo = $('#campo-titulo');
        if (campo) {
          campo.focus();
          campo.select();
        }
      }, 40);
    }
  }

  function renderFiltros() {
    const contagens = { todas: estado.ideias.length };
    L.STATUS.forEach(function (status) {
      contagens[status.valor] = estado.ideias.filter(function (ideia) {
        return ideia.status === status.valor;
      }).length;
    });
    const chips = [{ valor: 'todas', rotulo: 'Todas' }].concat(
      L.STATUS.map(function (status) {
        return { valor: status.valor, rotulo: status.rotulo };
      })
    );
    $('#filtros').innerHTML = chips
      .map(function (chip) {
        return (
          '<button type="button" class="chip ' +
          (estado.filtro === chip.valor ? 'ativo' : '') +
          '" data-filtro="' +
          chip.valor +
          '">' +
          chip.rotulo +
          '<span class="chip-contagem">' +
          (contagens[chip.valor] || 0) +
          '</span></button>'
        );
      })
      .join('');
  }

  function renderLista() {
    const lista = $('#lista-ideias');
    const filtradas = filtrarIdeias();
    const total = estado.ideias.length;
    $('#contagem-ideias').textContent = total === 1 ? '1 ideia' : total + ' ideias';

    if (!filtradas.length) {
      if (!total) {
        lista.innerHTML =
          '<div class="lista-vazia"><strong>Nenhuma ideia ainda</strong>Capture a primeira no botão “Nova ideia”.</div>';
      } else {
        lista.innerHTML =
          '<div class="lista-vazia"><strong>Nada com esse filtro</strong>' +
          '<button type="button" class="link-limpar" data-limpar>Limpar busca e filtros</button></div>';
      }
      return;
    }

    lista.innerHTML = filtradas
      .map(function (ideia) {
        const status =
          L.STATUS.find(function (s) {
            return s.valor === ideia.status;
          }) || L.STATUS[0];
        const titulo = (ideia.titulo || '').trim() || 'Sem título';
        const resumo =
          (ideia.descricao || ideia.problema || ideia.solucao || '').trim() ||
          'Sem descrição ainda.';
        const tags = (ideia.tags || [])
          .slice(0, 2)
          .map(function (tag) {
            return '<span class="tag">' + esc(tag) + '</span>';
          })
          .join('');
        return (
          '<button type="button" class="item-ideia ' +
          (ideia.id === estado.selecionadaId ? 'ativo' : '') +
          '" data-id="' +
          esc(ideia.id) +
          '">' +
          '<span class="item-topo"><span class="item-titulo">' +
          esc(titulo) +
          '</span><span class="ponto ponto--' +
          status.valor +
          '" title="' +
          status.rotulo +
          '"></span></span>' +
          '<span class="item-resumo">' +
          esc(resumo) +
          '</span>' +
          '<span class="item-rodape"><span class="item-data">' +
          quando(ideia.atualizadaEm) +
          '</span><span class="item-tags">' +
          tags +
          '</span></span>' +
          '</button>'
        );
      })
      .join('');
  }

  /* ---------- editor ---------- */

  function statusOpcoes(atual) {
    return L.STATUS.map(function (status) {
      return (
        '<option value="' +
        status.valor +
        '"' +
        (status.valor === atual ? ' selected' : '') +
        '>' +
        status.rotulo +
        '</option>'
      );
    }).join('');
  }

  function campoRefino(campo, ideia) {
    const largo = campo.chave === 'problema' || campo.chave === 'solucao';
    return (
      '<label class="campo-refino ' +
      (largo ? 'campo-refino--largo' : '') +
      '">' +
      '<span class="campo-refino-topo"><strong>' +
      campo.rotulo +
      '</strong><span>' +
      campo.dica +
      '</span></span>' +
      '<textarea id="campo-' +
      campo.chave +
      '" rows="3" spellcheck="true">' +
      esc(ideia[campo.chave]) +
      '</textarea>' +
      '</label>'
    );
  }

  function checklistHTML(completude) {
    const itens = [{ chave: 'descricao', rotulo: 'Ideia crua' }].concat(
      L.CAMPOS.map(function (campo) {
        return { chave: campo.chave, rotulo: campo.rotulo };
      })
    );
    return itens
      .map(function (item) {
        const detalhe = completude.detalhes.find(function (d) {
          return d.chave === item.chave;
        });
        const ok = detalhe && detalhe.preenchido;
        return (
          '<li><button type="button" class="check ' +
          (ok ? 'ok' : '') +
          '" data-campo="' +
          item.chave +
          '"><span class="check-ponto" aria-hidden="true"></span>' +
          item.rotulo +
          '</button></li>'
        );
      })
      .join('');
  }

  function templateEditor(ideia, completude) {
    return (
      '<div class="editor-conteudo">' +
      '<header class="editor-cabecalho">' +
      '<div class="linha-titulo">' +
      '<input id="campo-titulo" class="campo-titulo" value="' +
      esc(ideia.titulo) +
      '" placeholder="Dê um nome à ideia" autocomplete="off" spellcheck="false" aria-label="Título da ideia">' +
      '<div class="acoes-ideia">' +
      '<span class="indicador-salvo" id="indicador-salvo" aria-live="polite"></span>' +
      '<button type="button" class="botao fantasma pequeno" id="btn-duplicar">Duplicar</button>' +
      '<button type="button" class="botao perigo pequeno" id="btn-apagar">Apagar</button>' +
      '</div>' +
      '</div>' +
      '<div class="linha-meta">' +
      '<label class="campo-meta"><span class="rotulo-mini">Status</span>' +
      '<select id="campo-status" class="select-status">' +
      statusOpcoes(ideia.status) +
      '</select></label>' +
      '<label class="campo-meta"><span class="rotulo-mini">Tags</span>' +
      '<input id="campo-tags" class="input-tags" value="' +
      esc((ideia.tags || []).join(', ')) +
      '" placeholder="app, web, utilidade..." autocomplete="off"></label>' +
      '<span class="meta-data">Criada em ' +
      dataCurta(ideia.criadaEm) +
      ' · editada ' +
      quando(ideia.atualizadaEm) +
      '</span>' +
      '</div>' +
      '</header>' +
      '<div class="editor-grade">' +
      '<div class="coluna-principal">' +
      '<section class="bloco">' +
      '<div class="bloco-topo"><div><p class="sobretitulo">01 · Captura</p><h2>A ideia crua</h2></div>' +
      '<span class="contador" id="contador-descricao">' +
      (ideia.descricao || '').length +
      '</span></div>' +
      '<p class="dica">Escreva sem filtro. Pode ser uma frase, um problema, um “e se...”.</p>' +
      '<textarea id="campo-descricao" rows="5" placeholder="Ex.: um app que transforma recibos fotografados em uma planilha de gastos...">' +
      esc(ideia.descricao) +
      '</textarea>' +
      '</section>' +
      '<section class="bloco">' +
      '<div class="bloco-topo"><div><p class="sobretitulo">02 · Refino</p><h2>O que precisa estar claro</h2></div></div>' +
      '<p class="dica">Preencha direto ou peça o refino ao DSH e incorpore a resposta abaixo.</p>' +
      '<div class="grade-refino">' +
      L.CAMPOS.map(function (campo) {
        return campoRefino(campo, ideia);
      }).join('') +
      '</div>' +
      '</section>' +
      '<section class="bloco">' +
      '<div class="bloco-topo"><div><p class="sobretitulo">03 · Retorno</p><h2>Resposta do DSH</h2></div></div>' +
      '<p class="dica">Cole aqui a resposta do prompt de refino. Ao incorporar, as seções viram campos do refino.</p>' +
      '<textarea id="campo-resposta" rows="6" placeholder="Cole a resposta em markdown...">' +
      esc(ideia.respostaDsh) +
      '</textarea>' +
      '<div class="acoes-bloco">' +
      '<button type="button" class="botao" id="btn-incorporar">Incorporar ao refino</button>' +
      '<span class="ajuda-incorporar">Funciona com títulos como ## Título, ## Problema, ## Público...</span>' +
      '</div>' +
      '</section>' +
      '</div>' +
      '<aside class="coluna-lateral">' +
      '<section class="cartao cartao-completude">' +
      '<div class="cartao-topo"><span class="rotulo-mini">Completude do refino</span><strong id="pct-completude">' +
      completude.percentual +
      '%</strong></div>' +
      '<div class="barra"><span id="barra-completude" style="width:' +
      completude.percentual +
      '%"></span></div>' +
      '<p class="estado-completude" id="rotulo-completude">' +
      L.rotuloCompletude(completude.percentual) +
      '</p>' +
      '<details class="detalhes-checklist">' +
      '<summary><span>Checklist do refino</span><span class="resumo-check" id="checklist-resumo">' +
      completude.cheios +
      '/' +
      completude.total +
      '</span></summary>' +
      '<ul class="checklist" id="checklist">' +
      checklistHTML(completude) +
      '</ul>' +
      '</details>' +
      '</section>' +
      '<section class="cartao cartao-ia">' +
      '<div class="cartao-topo"><p class="sobretitulo">Assistente IA</p><span class="selo-ia">DeepSeek</span></div>' +
      '<p class="texto-miudo">Um clique para a IA propor o refino completo. Você revisa antes de aplicar.</p>' +
      '<button type="button" class="botao largo ' +
      (chaveApi() ? 'ia' : 'fantasma') +
      '" id="btn-ia">' +
      (chaveApi() ? 'Refinar ideia com IA' : 'Configurar API da DeepSeek') +
      '</button>' +
      '<p class="nota-ia ' +
      (chaveApi() ? 'ok' : '') +
      '" id="ia-card-nota">' +
      (chaveApi() ? 'Chave ativa · ' + esc(modeloApi()) : 'Cadastre a chave nos Ajustes para usar a IA.') +
      '</p>' +
      '</section>' +
      '<section class="cartao">' +
      '<p class="sobretitulo">Gerar prompt</p>' +
      '<div class="modos" id="modos" role="radiogroup" aria-label="Tipo de prompt">' +
      L.MODOS.map(function (modo) {
        return (
          '<button type="button" class="modo ' +
          (modo.valor === estado.modo ? 'ativo' : '') +
          '" data-modo="' +
          modo.valor +
          '" role="radio" aria-checked="' +
          (modo.valor === estado.modo) +
          '">' +
          modo.rotulo +
          '</button>'
        );
      }).join('') +
      '</div>' +
      '<p class="modo-descricao" id="modo-descricao"></p>' +
      '<label class="opcao"><input type="checkbox" id="opt-contexto" ' +
      (estado.opcoes.contexto ? 'checked' : '') +
      '> Incluir contexto técnico</label>' +
      '<label class="opcao" id="opcao-perguntas"><input type="checkbox" id="opt-perguntas" ' +
      (estado.opcoes.perguntas ? 'checked' : '') +
      '> Pedir perguntas em aberto</label>' +
      '<button type="button" class="botao primario largo" id="btn-gerar">Gerar prompt para o DSH</button>' +
      '<a class="link-dsh" id="link-dsh" href="' +
      esc(estado.config.urlDsh || '#') +
      '" target="_blank" rel="noopener">Abrir o DeepSeek Harness ↗</a>' +
      '</section>' +
      '<section class="cartao cartao-ciclo">' +
      '<p class="rotulo-mini">O ciclo</p>' +
      '<p class="texto-miudo">1. Refine aqui ou peça ao DSH.<br>2. Gere o prompt de execução.<br>3. Cole no DSH e acompanhe.<br>4. Volte, cole a resposta e atualize.</p>' +
      '</section>' +
      '</aside>' +
      '</div>' +
      '</div>'
    );
  }

  function templateBoasVindas() {
    return (
      '<div class="tela-vazia tela-boas-vindas">' +
      '<div class="simbolo-grande">' +
      iconeFaisca() +
      '</div>' +
      '<p class="sobretitulo">Comece aqui</p>' +
      '<h2>Sua próxima ideia começa como um rascunho.</h2>' +
      '<p class="texto-guia">Capture o que está na cabeça, refine com o DeepSeek Harness e gere um prompt pronto para executar. O ciclo fecha: ideia → refino → prompt → resultado.</p>' +
      '<ol class="passos">' +
      '<li><span>1</span><div><strong>Capture</strong><p>Escreva a ideia sem filtro. Só o essencial.</p></div></li>' +
      '<li><span>2</span><div><strong>Refine com o DSH</strong><p>Use o prompt de refino e traga a resposta de volta para cá.</p></div></li>' +
      '<li><span>3</span><div><strong>Execute</strong><p>Gere o prompt de implementação e cole no DeepSeek Harness.</p></div></li>' +
      '</ol>' +
      '<div class="acoes-vazias">' +
      '<button type="button" class="botao primario" id="btn-primeira">Criar primeira ideia</button>' +
      '<button type="button" class="botao fantasma" id="btn-exemplo">Carregar exemplo</button>' +
      '</div>' +
      '</div>'
    );
  }

  function templateNenhumaSelecionada() {
    return (
      '<div class="tela-vazia">' +
      '<div class="simbolo-grande">' +
      iconeFaisca() +
      '</div>' +
      '<h2>Nenhuma ideia selecionada</h2>' +
      '<p class="texto-guia">Escolha uma ideia na lista ou crie uma nova para continuar.</p>' +
      '<div class="acoes-vazias" style="margin-top:22px">' +
      '<button type="button" class="botao primario" id="btn-vazia-nova">Criar nova ideia</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderEditor() {
    const editor = $('#editor');
    const ideia = ideiaSelecionada();

    const barraMovel = document.getElementById('barra-movel');
    if (barraMovel) barraMovel.hidden = !ideia;

    if (!ideia) {
      editor.innerHTML = estado.ideias.length ? templateNenhumaSelecionada() : templateBoasVindas();
      const primeira = $('#btn-primeira');
      if (primeira) primeira.addEventListener('click', function () { criarIdeia(); });
      const exemplo = $('#btn-exemplo');
      if (exemplo) exemplo.addEventListener('click', carregarExemplo);
      const vaziaNova = $('#btn-vazia-nova');
      if (vaziaNova) vaziaNova.addEventListener('click', function () { criarIdeia(); });
      return;
    }

    const completude = L.calcularCompletude(ideia);
    editor.innerHTML = templateEditor(ideia, completude);
    ligarEditor(ideia);
    atualizarCompletude(ideia);
    atualizarControlesModo();
    atualizarLinkDsh();
    atualizarCartaoIA();
  }

  function ligarEditor(ideia) {
    const mapa = {
      'campo-titulo': 'titulo',
      'campo-descricao': 'descricao',
      'campo-problema': 'problema',
      'campo-publico': 'publico',
      'campo-solucao': 'solucao',
      'campo-entregavel': 'entregavel',
      'campo-restricoes': 'restricoes',
      'campo-criterios': 'criterios',
      'campo-resposta': 'respostaDsh'
    };

    Object.keys(mapa).forEach(function (id) {
      const campo = document.getElementById(id);
      if (!campo) return;
      const chave = mapa[id];
      campo.addEventListener('input', function () {
        ideia[chave] = campo.value;
        tocar(ideia);
        if (chave === 'descricao') {
          const contador = document.getElementById('contador-descricao');
          if (contador) contador.textContent = campo.value.length;
        }
        if (chave === 'titulo' || chave === 'descricao' || chave === 'problema' || chave === 'solucao') {
          renderLista();
        }
        atualizarCompletude(ideia);
        agendarSalvar();
      });
    });

    const tags = document.getElementById('campo-tags');
    if (tags) {
      tags.addEventListener('input', function () {
        ideia.tags = tags.value
          .split(',')
          .map(function (tag) { return tag.trim(); })
          .filter(Boolean)
          .slice(0, 12);
        tocar(ideia);
        renderLista();
        agendarSalvar();
      });
      tags.addEventListener('blur', function () {
        tags.value = (ideia.tags || []).join(', ');
      });
    }

    const status = document.getElementById('campo-status');
    if (status) {
      status.addEventListener('change', function () {
        ideia.status = status.value;
        tocar(ideia);
        persistir();
        renderFiltros();
        renderLista();
      });
    }

    const modos = document.getElementById('modos');
    if (modos) {
      modos.addEventListener('click', function (evento) {
        const botao = evento.target.closest('.modo');
        if (!botao) return;
        estado.modo = botao.dataset.modo;
        atualizarControlesModo();
      });
    }

    const optContexto = document.getElementById('opt-contexto');
    if (optContexto) {
      optContexto.addEventListener('change', function () {
        estado.opcoes.contexto = optContexto.checked;
      });
    }
    const optPerguntas = document.getElementById('opt-perguntas');
    if (optPerguntas) {
      optPerguntas.addEventListener('change', function () {
        estado.opcoes.perguntas = optPerguntas.checked;
      });
    }

    const checklist = document.getElementById('checklist');
    if (checklist) {
      checklist.addEventListener('click', function (evento) {
        const botao = evento.target.closest('.check');
        if (!botao) return;
        const campo = document.getElementById('campo-' + botao.dataset.campo);
        if (!campo) return;
        campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
        campo.focus({ preventScroll: true });
      });
    }

    const btnDuplicar = document.getElementById('btn-duplicar');
    if (btnDuplicar) btnDuplicar.addEventListener('click', duplicarIdeia);

    const btnGerar = document.getElementById('btn-gerar');
    if (btnGerar) btnGerar.addEventListener('click', abrirPrompt);

    const btnIa = document.getElementById('btn-ia');
    if (btnIa) btnIa.addEventListener('click', aoClicarIA);

    const btnIncorporar = document.getElementById('btn-incorporar');
    if (btnIncorporar) {
      btnIncorporar.addEventListener('click', function () {
        const textoResposta = (document.getElementById('campo-resposta').value || '').trim();
        if (!textoResposta) {
          toast('Cole primeiro a resposta do DSH.', 'erro');
          return;
        }
        const resultado = aplicarResposta(ideia, textoResposta);
        if (resultado.preenchidos.length) {
          toast('Refino atualizado: ' + resultado.preenchidos.length + ' campo(s).');
        } else {
          toast('Resposta salva, mas não encontrei seções ## para preencher o refino.', 'erro');
        }
      });
    }

    const btnApagar = document.getElementById('btn-apagar');
    if (btnApagar) {
      let confirmando = false;
      let timerConfirmar = null;
      btnApagar.addEventListener('click', function () {
        if (!confirmando) {
          confirmando = true;
          btnApagar.textContent = 'Confirmar?';
          btnApagar.classList.add('confirmando');
          timerConfirmar = setTimeout(function () {
            if (!document.body.contains(btnApagar)) return;
            confirmando = false;
            btnApagar.textContent = 'Apagar';
            btnApagar.classList.remove('confirmando');
          }, 3200);
          return;
        }
        clearTimeout(timerConfirmar);
        estado.ideias = estado.ideias.filter(function (item) {
          return item.id !== ideia.id;
        });
        persistir();
        const proximas = filtrarIdeias();
        const proxima = proximas.length
          ? proximas[0]
          : estado.ideias.slice().sort(ordemRecentes)[0];
        estado.selecionadaId = proxima ? proxima.id : null;
        renderFiltros();
        renderLista();
        renderEditor();
        toast('Ideia apagada.');
      });
    }
  }

  function atualizarCompletude(ideia) {
    const completude = L.calcularCompletude(ideia);
    const pct = document.getElementById('pct-completude');
    if (!pct) return;
    pct.textContent = completude.percentual + '%';
    const barra = document.getElementById('barra-completude');
    if (barra) barra.style.width = completude.percentual + '%';
    const rotulo = document.getElementById('rotulo-completude');
    if (rotulo) rotulo.textContent = L.rotuloCompletude(completude.percentual);
    const resumo = document.getElementById('checklist-resumo');
    if (resumo) resumo.textContent = completude.cheios + '/' + completude.total;
    $$('#checklist .check').forEach(function (botao) {
      const detalhe = completude.detalhes.find(function (item) {
        return item.chave === botao.dataset.campo;
      });
      botao.classList.toggle('ok', !!(detalhe && detalhe.preenchido));
    });
  }

  function descricaoDoModo() {
    const modo = L.MODOS.find(function (item) {
      return item.valor === estado.modo;
    });
    return modo ? modo.descricao : '';
  }

  function atualizarControlesModo() {
    const modos = document.getElementById('modos');
    if (!modos) return;
    $$('#modos .modo').forEach(function (botao) {
      const ativo = botao.dataset.modo === estado.modo;
      botao.classList.toggle('ativo', ativo);
      botao.setAttribute('aria-checked', String(ativo));
    });
    const descricao = document.getElementById('modo-descricao');
    if (descricao) descricao.textContent = descricaoDoModo();
    const opcaoPerguntas = document.getElementById('opcao-perguntas');
    if (opcaoPerguntas) opcaoPerguntas.hidden = estado.modo !== 'refinar';
  }

  function preencherFormulario(ideia) {
    const mapa = {
      'campo-titulo': 'titulo',
      'campo-descricao': 'descricao',
      'campo-problema': 'problema',
      'campo-publico': 'publico',
      'campo-solucao': 'solucao',
      'campo-entregavel': 'entregavel',
      'campo-restricoes': 'restricoes',
      'campo-criterios': 'criterios',
      'campo-resposta': 'respostaDsh'
    };
    Object.keys(mapa).forEach(function (id) {
      const campo = document.getElementById(id);
      if (campo) campo.value = ideia[mapa[id]] || '';
    });
    const tags = document.getElementById('campo-tags');
    if (tags) tags.value = (ideia.tags || []).join(', ');
    const contador = document.getElementById('contador-descricao');
    if (contador) contador.textContent = (ideia.descricao || '').length;
    const status = document.getElementById('campo-status');
    if (status) status.value = ideia.status;
  }

  function aplicarResposta(ideia, texto) {
    const resultado = L.incorporarResposta(ideia, texto);
    Object.assign(ideia, resultado.ideia);

    if (resultado.preenchidos.length && ideia.status === 'capturada') {
      ideia.status = 'refinando';
    }

    preencherFormulario(ideia);
    atualizarCompletude(ideia);
    if (resultado.preenchidos.length) renderFiltros();
    persistir();
    renderLista();
    return resultado;
  }

  /* ---------- ações de ideia ---------- */

  function tocar(ideia) {
    ideia.atualizadaEm = new Date().toISOString();
  }

  function persistir() {
    if (estado.timerSalvar) {
      clearTimeout(estado.timerSalvar);
      estado.timerSalvar = null;
    }
    L.salvarIdeias(estado.ideias);
    L.salvarConfig(estado.config);
  }

  function agendarSalvar() {
    const indicador = document.getElementById('indicador-salvo');
    if (indicador) {
      indicador.textContent = 'salvando…';
      indicador.classList.add('pendente');
    }
    if (estado.timerSalvar) clearTimeout(estado.timerSalvar);
    estado.timerSalvar = setTimeout(function () {
      persistir();
      const atual = document.getElementById('indicador-salvo');
      if (atual && document.body.contains(atual)) {
        atual.textContent = 'salvo';
        atual.classList.remove('pendente');
        setTimeout(function () {
          if (atual && document.body.contains(atual)) atual.textContent = '';
        }, 1800);
      }
    }, 400);
  }

  function criarIdeia(dados, focar) {
    persistir();
    const ideia = L.novaIdeia(dados || {});
    estado.ideias.unshift(ideia);
    estado.selecionadaId = ideia.id;
    estado.modo = 'refinar';
    persistir();
    renderFiltros();
    renderLista();
    renderEditor();
    if (focar !== false) {
      setTimeout(function () {
        const campo = document.getElementById('campo-titulo');
        if (campo) campo.focus();
      }, 50);
    }
  }

  function processarGatilho() {
    let params;
    try {
      params = new URLSearchParams(location.search);
    } catch (erro) {
      return;
    }

    const compartilhar = params.get('compartilhar') === '1';
    const nova = params.get('nova') === '1';
    if (!compartilhar && !nova) return;

    let titulo = '';
    let descricao = '';

    if (compartilhar) {
      titulo = (params.get('titulo') || '').trim();
      const texto = (params.get('texto') || '').trim();
      const url = (params.get('url') || '').trim();
      descricao = texto;
      if (url && descricao.indexOf(url) === -1) {
        descricao = descricao ? descricao + '\n\n' + url : url;
      }
    }

    criarIdeia({ titulo: titulo, descricao: descricao }, !compartilhar);

    try {
      history.replaceState({}, '', location.pathname + location.hash);
    } catch (erro) {
      /* alguns navegadores bloqueiam em file:// */
    }

    toast(compartilhar ? 'Ideia criada a partir do compartilhamento.' : 'Ideia nova criada.');
  }

  function carregarExemplo() {
    persistir();
    const exemplo = L.ideiaExemplo();
    estado.ideias.unshift(exemplo);
    estado.selecionadaId = exemplo.id;
    estado.modo = 'refinar';
    persistir();
    renderFiltros();
    renderLista();
    renderEditor();
    toast('Exemplo carregado. Edite ou apague quando quiser.');
  }

  function duplicarIdeia() {
    const original = ideiaSelecionada();
    if (!original) return;
    const copia = L.novaIdeia({
      titulo: (original.titulo || 'Sem título') + ' (cópia)',
      descricao: original.descricao,
      problema: original.problema,
      publico: original.publico,
      solucao: original.solucao,
      entregavel: original.entregavel,
      restricoes: original.restricoes,
      criterios: original.criterios,
      respostaDsh: original.respostaDsh,
      tags: original.tags.slice(),
      status: 'capturada'
    });
    estado.ideias.unshift(copia);
    estado.selecionadaId = copia.id;
    estado.modo = 'executar';
    persistir();
    renderFiltros();
    renderLista();
    renderEditor();
    toast('Ideia duplicada.');
    setTimeout(function () {
      const campo = document.getElementById('campo-titulo');
      if (campo) {
        campo.focus();
        campo.select();
      }
    }, 40);
  }

  /* ---------- prompt ---------- */

  function dicaDoPrompt(modo) {
    const dicas = {
      refinar: 'Cole no DSH para gerar o refino. Depois traga a resposta para o campo “Resposta do DSH”.',
      planejar: 'Cole no DSH para receber o plano. Use o resultado para decidir o que executar primeiro.',
      executar: 'Cole no DSH para implementar. O agente trabalha no workspace configurado em Ajustes.',
      revisar: 'Cole no DSH para revisar o que já foi implementado contra os critérios.'
    };
    return dicas[modo] || dicas.executar;
  }

  function abrirPrompt() {
    const ideia = ideiaSelecionada();
    if (!ideia) return;
    persistir();
    estado.prompt = L.gerarPrompt(ideia, estado.modo, estado.opcoes, estado.config);
    const campo = document.getElementById('prompt-texto');
    campo.value = estado.prompt;
    document.getElementById('prompt-contador').textContent =
      estado.prompt.length.toLocaleString('pt-BR') + ' caracteres';
    document.getElementById('modal-prompt-modo').textContent = 'Prompt · ' + L.rotuloModo(estado.modo);
    document.getElementById('modal-prompt-dica').textContent = dicaDoPrompt(estado.modo);

    const link = document.getElementById('modal-link-dsh');
    const url = (estado.config.urlDsh || '').trim();
    if (/^https?:\/\//i.test(url)) {
      link.href = url;
      link.hidden = false;
    } else {
      link.hidden = true;
    }

    abrirModal('modal-prompt');
    setTimeout(function () {
      campo.scrollTop = 0;
      campo.setSelectionRange(0, 0);
      const copiar = document.getElementById('btn-copiar');
      if (copiar) copiar.focus();
    }, 40);
  }

  function copiarTexto(texto) {
    return new Promise(function (resolver) {
      if (navigator.clipboard && window.isSecureContext !== false) {
        navigator.clipboard.writeText(texto).then(
          function () { resolver(true); },
          function () { resolver(fallbackCopiar(texto)); }
        );
        return;
      }
      resolver(fallbackCopiar(texto));
    });
  }

  function fallbackCopiar(texto) {
    try {
      const area = document.createElement('textarea');
      area.value = texto;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch (erro) {
      return false;
    }
  }

  function copiarPrompt() {
    if (!estado.prompt) return;
    copiarTexto(estado.prompt).then(function (ok) {
      toast(
        ok ? 'Prompt copiado. Cole no DeepSeek Harness.' : 'Não deu para copiar. Selecione o texto manualmente.',
        ok ? 'ok' : 'erro'
      );
    });
  }

  function baixarPrompt() {
    if (!estado.prompt) return;
    const ideia = ideiaSelecionada();
    const nome = 'prompt-' + L.slug(ideia ? ideia.titulo || 'ideia' : 'ideia') + '-' + estado.modo + '.md';
    baixarArquivo(estado.prompt, nome, 'text/markdown;charset=utf-8');
    toast('Prompt baixado em .md.');
  }

  /* ---------- assistente IA ---------- */

  function definirStatusApi(texto, tipo) {
    const status = document.getElementById('status-api');
    if (!status) return;
    status.textContent = texto || '';
    status.classList.toggle('ok', tipo === 'ok');
    status.classList.toggle('erro', tipo === 'erro');
  }

  function preencherModelos(modelos) {
    const lista = document.getElementById('modelos-sugeridos');
    if (!lista) return;
    const vistos = {};
    const valores = (Array.isArray(modelos) && modelos.length ? modelos : L.MODELOS_SUGERIDOS).filter(
      function (id) {
        if (typeof id !== 'string' || !id || vistos[id]) return false;
        vistos[id] = true;
        return true;
      }
    );
    lista.innerHTML = valores
      .map(function (id) {
        return '<option value="' + esc(id) + '"></option>';
      })
      .join('');
  }

  function mensagemErroIA(erro) {
    const status = erro && erro.status;
    if (status === 401) return 'Chave da API inválida ou sem permissão. Confira nos Ajustes.';
    if (status === 402) return 'Saldo insuficiente na sua conta DeepSeek.';
    if (status === 404) return 'O modelo configurado não foi encontrado. Confira o nome em Ajustes.';
    if (status === 429) return 'Muitas requisições. Aguarde alguns segundos e tente de novo.';
    if (status === 504) return 'A DeepSeek demorou demais para responder. Tente de novo.';
    if (erro && erro.name === 'TypeError') {
      return 'Não consegui falar com o serviço de IA. Ele está rodando?';
    }
    const mensagem = erro && erro.message ? String(erro.message) : '';
    return mensagem && mensagem !== 'Failed to fetch'
      ? mensagem
      : 'Não consegui refinar com IA. Tente de novo.';
  }

  function aoClicarIA() {
    if (!chaveApi()) {
      abrirConfig();
      setTimeout(function () {
        const campo = document.getElementById('config-chave');
        if (campo) campo.focus();
      }, 70);
      toast('Cadastre a chave da DeepSeek para usar a IA.', 'erro');
      return;
    }

    if (!estado.servidorIA && !baseIA()) {
      abrirConfig();
      setTimeout(function () {
        const campo = document.getElementById('config-ia-url');
        if (campo) campo.focus();
      }, 70);
      toast('Configure a URL do serviço de IA ou abra pelo servidor local.', 'erro');
      return;
    }

    abrirRefinoIA();
  }

  async function detectarServidorIA() {
    const base = baseIA();
    if (!base && location.protocol === 'file:') {
      estado.servidorIA = false;
      atualizarCartaoIA();
      return;
    }

    const controlador = new AbortController();
    const timer = setTimeout(function () {
      controlador.abort();
    }, 1500);

    try {
      const resposta = await fetch((base || '') + '/api/versao', {
        signal: controlador.signal,
        cache: 'no-store'
      });
      if (!resposta.ok) throw new Error('sem servidor');
      const dados = await resposta.json();
      estado.servidorIA = !!(dados && dados.app === 'ideias-dsh');
      if (estado.servidorIA && !estado.config.pasta && !temConfigSalva() && dados.raiz) {
        estado.config.pasta = dados.raiz;
      }
    } catch (erro) {
      estado.servidorIA = false;
    } finally {
      clearTimeout(timer);
    }

    atualizarCartaoIA();
  }

  function testarConexaoIA() {
    if (testandoApi) return;
    if (location.protocol === 'file:' && !baseIA()) {
      definirStatusApi('Abra o app pelo servidor local para testar a API.', 'erro');
      return;
    }

    const campo = document.getElementById('config-chave');
    const chave = normalizarChave(campo.value);
    if (!chave) {
      definirStatusApi('Informe a chave antes de testar.', 'erro');
      campo.focus();
      return;
    }

    testandoApi = true;
    const botao = document.getElementById('btn-testar-api');
    const rotulo = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Testando...';
    definirStatusApi('Falando com a DeepSeek...', '');

    fetch(baseIA() + '/api/modelos', { headers: { 'X-Chave-Api': chave } })
      .then(function (resposta) {
        return resposta
          .json()
          .catch(function () {
            return {};
          })
          .then(function (dados) {
            if (!resposta.ok) {
              const erro = new Error((dados && dados.erro) || 'A chave não foi aceita.');
              erro.status = resposta.status;
              throw erro;
            }
            return dados;
          });
      })
      .then(function (dados) {
        const modelos = Array.isArray(dados.modelos) ? dados.modelos : [];
        preencherModelos(modelos);
        definirStatusApi(
          'Conexão OK · ' + modelos.length + ' modelo(s). Salve para guardar.',
          'ok'
        );
      })
      .catch(function (erro) {
        definirStatusApi(mensagemErroIA(erro), 'erro');
      })
      .finally(function () {
        testandoApi = false;
        botao.disabled = false;
        botao.textContent = rotulo;
      });
  }

  function abortarIA() {
    if (estado.ia.abort) {
      try {
        estado.ia.abort.abort();
      } catch (erro) {
        /* ignora */
      }
      estado.ia.abort = null;
    }
    estado.ia.carregando = false;
  }

  function abrirRefinoIA() {
    const ideia = ideiaSelecionada();
    if (!ideia) return;

    if (!chaveApi()) {
      abrirConfig();
      setTimeout(function () {
        const campo = document.getElementById('config-chave');
        if (campo) campo.focus();
      }, 70);
      toast('Cadastre a chave da DeepSeek para usar a IA.', 'erro');
      return;
    }

    if (!estado.servidorIA && !baseIA()) {
      abrirConfig();
      setTimeout(function () {
        const campo = document.getElementById('config-ia-url');
        if (campo) campo.focus();
      }, 70);
      toast('A IA precisa do servidor local ou de uma URL de serviço.', 'erro');
      return;
    }

    const temConteudo =
      String(ideia.descricao || '').trim().length >= 8 ||
      L.CAMPOS.some(function (campo) {
        return String(ideia[campo.chave] || '').trim().length >= 8;
      });
    if (!temConteudo) {
      toast('Escreva a ideia antes de refinar com IA.', 'erro');
      const campo = document.getElementById('campo-descricao');
      if (campo) campo.focus();
      return;
    }

    if (location.protocol === 'file:' && !baseIA()) {
      toast('A IA precisa do servidor local. Abra o app pelo iniciar.cmd.', 'erro');
      return;
    }

    estado.ia = {
      carregando: true,
      resultado: '',
      erro: '',
      secoes: [],
      abort: null,
      modelo: modeloApi(),
      duracaoMs: 0,
      uso: null
    };

    document.getElementById('ia-subtitulo').textContent = 'Assistente · ' + modeloApi();
    document.getElementById('ia-carregando-texto').textContent =
      'Modelo ' + modeloApi() + ' · isso pode levar alguns segundos.';
    document.getElementById('ia-resultado').textContent = '';

    renderEstadoIA();
    abrirModal('modal-ia');
    setTimeout(function () {
      const fechar = document.getElementById('fechar-ia');
      if (fechar) fechar.focus();
    }, 40);

    executarRefinoIA();
  }

  async function executarRefinoIA() {
    const ideia = ideiaSelecionada();
    if (!ideia || !chaveApi()) return;

    estado.ia.carregando = true;
    estado.ia.erro = '';
    estado.ia.resultado = '';
    estado.ia.secoes = [];
    if (estado.ia.abort) {
      try {
        estado.ia.abort.abort();
      } catch (erro) {
        /* ignora */
      }
    }

    const controlador = new AbortController();
    estado.ia.abort = controlador;
    renderEstadoIA();

    const inicio = performance.now();
    try {
      const resposta = await fetch(baseIA() + '/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Chave-Api': chaveApi()
        },
        body: JSON.stringify({
          modelo: modeloApi(),
          mensagens: L.mensagensRefinoIA(ideia),
          max_tokens: 1800,
          temperatura: 0.7
        }),
        signal: controlador.signal
      });

      const dados = await resposta.json().catch(function () {
        return {};
      });

      if (!resposta.ok) {
        const erro = new Error((dados && dados.erro) || 'A IA não conseguiu responder.');
        erro.status = resposta.status;
        throw erro;
      }
      if (!dados.texto) {
        throw new Error('A IA respondeu sem texto. Tente de novo.');
      }

      estado.ia.resultado = String(dados.texto);
      estado.ia.modelo = dados.modelo || modeloApi();
      estado.ia.duracaoMs =
        typeof dados.duracaoMs === 'number' ? dados.duracaoMs : Math.round(performance.now() - inicio);
      estado.ia.uso = dados.uso || null;
      estado.ia.secoes = secoesDetectadas(estado.ia.resultado);
      estado.ia.carregando = false;
      estado.ia.abort = null;
      renderEstadoIA();

      if (!document.getElementById('modal-ia').hidden) {
        setTimeout(function () {
          const aplicar = document.getElementById('btn-ia-aplicar');
          if (aplicar) aplicar.focus();
        }, 60);
      }
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return;
      estado.ia.carregando = false;
      estado.ia.abort = null;
      if (document.getElementById('modal-ia').hidden) return;
      estado.ia.erro = mensagemErroIA(erro);
      renderEstadoIA();
      setTimeout(function () {
        const tentar = document.getElementById('btn-ia-tentar');
        if (tentar) tentar.focus();
      }, 60);
    }
  }

  function renderEstadoIA() {
    const carregando = document.getElementById('ia-carregando');
    if (!carregando) return;

    const erro = document.getElementById('ia-erro');
    const area = document.getElementById('ia-resultado-area');
    const temResultado = !!estado.ia.resultado && !estado.ia.carregando && !estado.ia.erro;

    carregando.hidden = !estado.ia.carregando;
    erro.hidden = !estado.ia.erro;
    area.hidden = !temResultado;

    const aplicar = document.getElementById('btn-ia-aplicar');
    const copiar = document.getElementById('btn-ia-copiar');
    if (aplicar) aplicar.disabled = !temResultado;
    if (copiar) copiar.disabled = !temResultado;

    if (estado.ia.erro) {
      document.getElementById('ia-mensagem-erro').textContent = estado.ia.erro;
    }

    if (temResultado) {
      const pre = document.getElementById('ia-resultado');
      pre.textContent = estado.ia.resultado;
      pre.scrollTop = 0;

      const meta = [];
      if (estado.ia.modelo) meta.push(estado.ia.modelo);
      if (estado.ia.duracaoMs) {
        if (estado.ia.duracaoMs < 1000) {
          meta.push(Math.max(1, Math.round(estado.ia.duracaoMs)) + ' ms');
        } else {
          meta.push(
            (estado.ia.duracaoMs / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' s'
          );
        }
      }
      if (estado.ia.uso && estado.ia.uso.total_tokens) {
        meta.push(Number(estado.ia.uso.total_tokens).toLocaleString('pt-BR') + ' tokens');
      }
      document.getElementById('ia-meta').textContent = meta.join(' · ');

      const secoes = document.getElementById('ia-secoes');
      secoes.innerHTML = estado.ia.secoes.length
        ? estado.ia.secoes
            .map(function (secao) {
              return '<span class="chip-secao">' + esc(secao.rotulo) + '</span>';
            })
            .join('')
        : '<span class="nota-ia">Nenhuma seção reconhecida. Dá para copiar o texto, mas ele não preenche os campos.</span>';

      document.getElementById('ia-rodape').textContent = estado.ia.secoes.length
        ? estado.ia.secoes.length + ' seção(ões) reconhecida(s).'
        : '';
    } else {
      document.getElementById('ia-meta').textContent = '';
      document.getElementById('ia-secoes').innerHTML = '';
      document.getElementById('ia-rodape').textContent = estado.ia.carregando
        ? 'Aguardando a DeepSeek…'
        : '';
    }
  }

  function aplicarRefinoIA() {
    const ideia = ideiaSelecionada();
    if (!ideia || !estado.ia.resultado) return;

    const resultado = aplicarResposta(ideia, estado.ia.resultado);
    fecharModal('modal-ia');

    if (resultado.preenchidos.length) {
      toast('Refino da IA aplicado: ' + resultado.preenchidos.length + ' campo(s).');
    } else {
      toast('Resposta da IA salva em “Resposta do DSH”.', 'erro');
    }
  }

  function copiarResultadoIA() {
    if (!estado.ia.resultado) return;
    copiarTexto(estado.ia.resultado).then(function (ok) {
      toast(ok ? 'Refino da IA copiado.' : 'Não deu para copiar. Selecione o texto manualmente.', ok ? 'ok' : 'erro');
    });
  }

  /* ---------- modais ---------- */

  function abrirModal(id) {
    const modal = document.getElementById(id);
    if (!modal || !modal.hidden) return;
    focoAnterior = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-aberto');
  }

  function fecharModal(id) {
    const modal = document.getElementById(id);
    if (!modal || modal.hidden) return;
    if (id === 'modal-ia') abortarIA();
    modal.hidden = true;
    if (!document.querySelector('.modal-fundo:not([hidden])')) {
      document.body.classList.remove('modal-aberto');
    }
    if (focoAnterior && typeof focoAnterior.focus === 'function') {
      try {
        focoAnterior.focus({ preventScroll: true });
      } catch (erro) {
        /* elemento pode ter sido removido */
      }
    }
    focoAnterior = null;
  }

  function abrirConfig() {
    document.getElementById('config-pasta').value = estado.config.pasta || '';
    document.getElementById('config-contexto').value = estado.config.contexto || '';
    document.getElementById('config-url').value = estado.config.urlDsh || '';
    document.getElementById('config-ia-url').value = baseIA();
    document.getElementById('config-chave').value = chaveApi();
    document.getElementById('config-chave').type = 'password';
    document.getElementById('mostrar-chave').checked = false;
    document.getElementById('config-modelo').value = modeloApi();
    preencherModelos(L.MODELOS_SUGERIDOS);
    definirStatusApi('', '');
    abrirModal('modal-config');
    setTimeout(function () {
      document.getElementById('config-chave').focus();
    }, 40);
  }

  function salvarConfigTela() {
    const pasta = document.getElementById('config-pasta').value.trim();
    const contexto = document.getElementById('config-contexto').value.trim();
    const url = document.getElementById('config-url').value.trim();
    let iaUrl = document.getElementById('config-ia-url').value.trim();
    const chave = normalizarChave(document.getElementById('config-chave').value);
    const modelo = document.getElementById('config-modelo').value.trim() || L.MODELO_PADRAO;

    if (url && !/^https?:\/\//i.test(url)) {
      toast('A URL do DSH precisa começar com http:// ou https://', 'erro');
      document.getElementById('config-url').focus();
      return;
    }

    if (iaUrl && !/^https?:\/\//i.test(iaUrl)) {
      toast('A URL do serviço de IA precisa começar com http:// ou https://', 'erro');
      document.getElementById('config-ia-url').focus();
      return;
    }
    iaUrl = iaUrl.replace(/\/+$/, '');

    if (!/^[A-Za-z0-9._:-]{2,80}$/.test(modelo)) {
      toast('Informe um modelo válido, como deepseek-chat.', 'erro');
      document.getElementById('config-modelo').focus();
      return;
    }

    estado.config = { pasta: pasta, contexto: contexto, urlDsh: url, iaUrl: iaUrl };
    estado.api = { chave: chave, modelo: modelo };
    L.salvarApi(estado.api);
    persistir();
    atualizarLinkDsh();
    atualizarCartaoIA();
    definirStatusApi('', '');
    fecharModal('modal-config');
    detectarServidorIA();
    toast(chave ? 'Ajustes salvos. IA pronta para uso.' : 'Ajustes salvos.');
  }

  function atualizarLinkDsh() {
    const link = document.getElementById('link-dsh');
    if (!link) return;
    const url = (estado.config.urlDsh || '').trim();
    if (/^https?:\/\//i.test(url)) {
      link.href = url;
      link.hidden = false;
    } else {
      link.hidden = true;
    }
  }

  /* ---------- exportar / importar ---------- */

  function baixarArquivo(conteudo, nome, tipo) {
    const blob = new Blob([conteudo], { type: tipo || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nome;
    document.body.appendChild(link);
    link.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      link.remove();
    }, 500);
  }

  function exportar() {
    persistir();
    const dados = L.dadosParaExportar(estado.ideias, estado.config);
    const nome = 'ideias-dsh-' + new Date().toISOString().slice(0, 10) + '.json';
    baixarArquivo(JSON.stringify(dados, null, 2), nome, 'application/json;charset=utf-8');
    toast('Backup exportado.');
  }

  function importarArquivo(arquivo) {
    arquivo
      .text()
      .then(function (conteudo) {
        let dados;
        try {
          dados = JSON.parse(conteudo);
        } catch (erro) {
          toast('Esse arquivo não é um JSON válido.', 'erro');
          return;
        }
        const resultado = L.normalizarImportacao(dados);
        if (resultado.erro) {
          toast(resultado.erro, 'erro');
          return;
        }
        if (!resultado.ideias.length) {
          toast('Nenhuma ideia encontrada no arquivo.', 'erro');
          return;
        }

        let adicionadas = 0;
        let atualizadas = 0;
        resultado.ideias.forEach(function (importada) {
          const indice = estado.ideias.findIndex(function (ideia) {
            return ideia.id === importada.id;
          });
          if (indice >= 0) {
            estado.ideias[indice] = importada;
            atualizadas++;
          } else {
            estado.ideias.push(importada);
            adicionadas++;
          }
        });

        persistir();
        renderFiltros();
        renderLista();
        if (!ideiaSelecionada()) {
          const primeira = filtrarIdeias()[0] || estado.ideias[0];
          if (primeira) estado.selecionadaId = primeira.id;
        }
        renderEditor();
        toast(adicionadas + ' nova(s) e ' + atualizadas + ' atualizada(s).');
      })
      .catch(function () {
        toast('Não deu para ler o arquivo.', 'erro');
      })
      .finally(function () {
        document.getElementById('arquivo-importar').value = '';
      });
  }

  /* ---------- toasts ---------- */

  function toast(mensagem, tipo) {
    const container = document.getElementById('toasts');
    const item = document.createElement('div');
    item.className = 'toast ' + (tipo === 'erro' ? 'toast--erro' : '');
    item.textContent = mensagem;
    container.appendChild(item);
    setTimeout(function () {
      item.classList.add('saindo');
    }, 3200);
    setTimeout(function () {
      item.remove();
    }, 3650);
  }

  /* ---------- eventos globais ---------- */

  function atalhos(evento) {
    const modal = document.querySelector('.modal-fundo:not([hidden])');

    if (evento.key === 'Escape' && modal) {
      evento.preventDefault();
      fecharModal(modal.id);
      return;
    }

    if (evento.key === 'Tab' && modal) {
      prenderFoco(evento, modal);
      return;
    }

    if (modal) return;

    const alvo = evento.target;
    const digitando =
      alvo &&
      (alvo.tagName === 'INPUT' ||
        alvo.tagName === 'TEXTAREA' ||
        alvo.tagName === 'SELECT' ||
        alvo.isContentEditable);

    if (evento.key === '/' && !digitando) {
      evento.preventDefault();
      document.getElementById('busca').focus();
      return;
    }

    if (
      (evento.key === 'n' || evento.key === 'N') &&
      !digitando &&
      !evento.ctrlKey &&
      !evento.metaKey &&
      !evento.altKey
    ) {
      evento.preventDefault();
      criarIdeia();
      return;
    }

    if ((evento.ctrlKey || evento.metaKey) && evento.key === 'Enter') {
      evento.preventDefault();
      abrirPrompt();
      return;
    }

    if ((evento.ctrlKey || evento.metaKey) && (evento.key === 's' || evento.key === 'S')) {
      evento.preventDefault();
      persistir();
      toast('Tudo salvo.');
    }
  }

  function prenderFoco(evento, modal) {
    const caixa = modal.querySelector('.modal');
    if (!caixa) return;
    const focaveis = $$(
      'a[href], button:not([disabled]), textarea, input:not([type="hidden"]), select, [tabindex]:not([tabindex="-1"])',
      caixa
    ).filter(function (elemento) {
      return elemento.getClientRects().length > 0;
    });
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (evento.shiftKey && document.activeElement === primeiro) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primeiro.focus();
    }
  }

  function ligarEventosGlobais() {
    document.getElementById('btn-nova').addEventListener('click', criarIdeia);
    document.getElementById('btn-exportar').addEventListener('click', exportar);
    document.getElementById('btn-importar').addEventListener('click', function () {
      document.getElementById('arquivo-importar').click();
    });
    document.getElementById('arquivo-importar').addEventListener('change', function (evento) {
      const arquivo = evento.target.files && evento.target.files[0];
      if (arquivo) importarArquivo(arquivo);
    });
    document.getElementById('btn-movel-ia').addEventListener('click', aoClicarIA);
    document.getElementById('btn-movel-prompt').addEventListener('click', abrirPrompt);

    document.getElementById('busca').addEventListener('input', function (evento) {
      estado.busca = evento.target.value;
      renderLista();
    });

    document.getElementById('lista-ideias').addEventListener('click', function (evento) {
      if (evento.target.closest('[data-limpar]')) {
        estado.filtro = 'todas';
        estado.busca = '';
        document.getElementById('busca').value = '';
        renderFiltros();
        renderLista();
        return;
      }
      const item = evento.target.closest('.item-ideia');
      if (item) selecionar(item.dataset.id);
    });

    document.getElementById('filtros').addEventListener('click', function (evento) {
      const chip = evento.target.closest('[data-filtro]');
      if (!chip) return;
      estado.filtro = chip.dataset.filtro;
      renderFiltros();
      renderLista();
    });

    document.getElementById('btn-config').addEventListener('click', abrirConfig);
    document.getElementById('fechar-config').addEventListener('click', function () {
      fecharModal('modal-config');
    });
    document.getElementById('cancelar-config').addEventListener('click', function () {
      fecharModal('modal-config');
    });
    document.getElementById('salvar-config').addEventListener('click', salvarConfigTela);
    document.getElementById('btn-testar-api').addEventListener('click', testarConexaoIA);
    document.getElementById('mostrar-chave').addEventListener('change', function () {
      document.getElementById('config-chave').type = this.checked ? 'text' : 'password';
    });

    document.getElementById('fechar-prompt').addEventListener('click', function () {
      fecharModal('modal-prompt');
    });
    document.getElementById('btn-copiar').addEventListener('click', copiarPrompt);
    document.getElementById('btn-baixar-prompt').addEventListener('click', baixarPrompt);

    document.getElementById('fechar-ia').addEventListener('click', function () {
      fecharModal('modal-ia');
    });
    document.getElementById('btn-ia-fechar').addEventListener('click', function () {
      fecharModal('modal-ia');
    });
    document.getElementById('btn-ia-aplicar').addEventListener('click', aplicarRefinoIA);
    document.getElementById('btn-ia-copiar').addEventListener('click', copiarResultadoIA);
    document.getElementById('btn-ia-tentar').addEventListener('click', executarRefinoIA);
    document.getElementById('btn-ia-ajustes').addEventListener('click', function () {
      fecharModal('modal-ia');
      abrirConfig();
      setTimeout(function () {
        const campo = document.getElementById('config-chave');
        if (campo) campo.focus();
      }, 80);
    });

    $$('.modal-fundo').forEach(function (fundo) {
      fundo.addEventListener('click', function (evento) {
        if (evento.target === fundo) fecharModal(fundo.id);
      });
    });

    document.addEventListener('keydown', atalhos);
    window.addEventListener('beforeunload', persistir);
  }

  /* ---------- início ---------- */

  function registrarServiceWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    navigator.serviceWorker.register('sw.js').catch(function () {
      /* instalação/atalhos são opcionais */
    });
  }

  function iniciar() {
    estado.config = L.carregarConfig();
    estado.api = L.carregarApi();
    if (!Array.isArray(estado.ideias)) estado.ideias = [];

    const armazenamentoOk = (function () {
      try {
        const chave = '__ideias_teste__';
        localStorage.setItem(chave, '1');
        localStorage.removeItem(chave);
        return true;
      } catch (erro) {
        return false;
      }
    })();

    if (estado.ideias.length) {
      const recente = estado.ideias.slice().sort(ordemRecentes)[0];
      estado.selecionadaId = recente.id;
      estado.modo = L.calcularCompletude(recente).percentual < 35 ? 'refinar' : 'executar';
    }

    renderFiltros();
    renderLista();
    renderEditor();
    ligarEventosGlobais();
    document.documentElement.dataset.appPronto = '1';
    detectarServidorIA();
    processarGatilho();
    registrarServiceWorker();

    if (!armazenamentoOk) {
      toast('O navegador bloqueou o armazenamento local. Abra pelo iniciar.cmd para salvar as ideias.', 'erro');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
