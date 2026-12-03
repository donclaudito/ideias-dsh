/* Ideias -> DeepSeek Harness — núcleo sem DOM (também roda no Node para testes). */
(function (raiz) {
  'use strict';

  const CHAVE_IDEIAS = 'ideias.dsh.v1';
  const CHAVE_CONFIG = 'ideias.dsh.config.v1';

  const STATUS = [
    { valor: 'capturada', rotulo: 'Capturada' },
    { valor: 'refinando', rotulo: 'Refinando' },
    { valor: 'pronta', rotulo: 'Pronta' },
    { valor: 'executada', rotulo: 'Executada' }
  ];

  const CAMPOS = [
    { chave: 'problema', rotulo: 'Problema', dica: 'A dor ou oportunidade que a ideia resolve.' },
    { chave: 'publico', rotulo: 'Público', dica: 'Quem usa e em que contexto.' },
    { chave: 'solucao', rotulo: 'Solução (MVP)', dica: 'O menor recorte que já entrega valor.' },
    { chave: 'entregavel', rotulo: 'Entregável', dica: 'O que existe no fim e como é aberto.' },
    { chave: 'restricoes', rotulo: 'Restrições', dica: 'Stack, tempo, o que não pode.' },
    { chave: 'criterios', rotulo: 'Critérios de sucesso', dica: 'Como verificar que funcionou.' }
  ];

  const MODOS = [
    {
      valor: 'refinar',
      rotulo: 'Refinar',
      descricao: 'Transforma a ideia em uma especificação curta e executável.'
    },
    {
      valor: 'planejar',
      rotulo: 'Planejar',
      descricao: 'Monta fases, decisões e riscos antes de codar.'
    },
    {
      valor: 'executar',
      rotulo: 'Executar',
      descricao: 'Pede a implementação completa no workspace, com verificação.'
    },
    {
      valor: 'revisar',
      rotulo: 'Revisar',
      descricao: 'Audita o que foi entregue contra os critérios.'
    }
  ];

  const CONFIG_PADRAO = {
    pasta: '',
    contexto:
      'Windows 11, PowerShell, Node.js 22 ou mais recente. Sem dependências externas quando possível. Interface e textos em português do Brasil.',
    urlDsh: 'http://127.0.0.1:3080',
    iaUrl: ''
  };

  const CHAVE_API = 'ideias.dsh.api.v1';
  const MODELO_PADRAO = 'deepseek-chat';
  const MODELOS_SUGERIDOS = ['deepseek-chat', 'deepseek-reasoner'];

  function agoraIso() {
    return new Date().toISOString();
  }

  function gerarId() {
    return 'i_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function texto(valor) {
    return typeof valor === 'string' ? valor : '';
  }

  function aparado(valor) {
    return texto(valor).trim();
  }

  function dataValida(valor, padrao) {
    if (typeof valor === 'string' && !Number.isNaN(Date.parse(valor))) return valor;
    return padrao;
  }

  function normalizarTags(valor) {
    if (Array.isArray(valor)) {
      return valor
        .map(function (tag) {
          return typeof tag === 'string' ? tag.trim() : '';
        })
        .filter(Boolean)
        .slice(0, 12);
    }
    if (typeof valor === 'string') {
      return valor
        .split(',')
        .map(function (tag) {
          return tag.trim();
        })
        .filter(Boolean)
        .slice(0, 12);
    }
    return [];
  }

  function novaIdeia(parcial) {
    const agora = agoraIso();
    return Object.assign(
      {
        id: gerarId(),
        titulo: '',
        descricao: '',
        problema: '',
        publico: '',
        solucao: '',
        entregavel: '',
        restricoes: '',
        criterios: '',
        respostaDsh: '',
        tags: [],
        status: 'capturada',
        criadaEm: agora,
        atualizadaEm: agora
      },
      parcial || {}
    );
  }

  function normalizarIdeia(item) {
    const base = novaIdeia();
    const dados = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
    return {
      id: texto(dados.id) || base.id,
      titulo: texto(dados.titulo),
      descricao: texto(dados.descricao),
      problema: texto(dados.problema),
      publico: texto(dados.publico),
      solucao: texto(dados.solucao),
      entregavel: texto(dados.entregavel),
      restricoes: texto(dados.restricoes),
      criterios: texto(dados.criterios),
      respostaDsh: texto(dados.respostaDsh),
      tags: normalizarTags(dados.tags),
      status: STATUS.some(function (s) {
        return s.valor === dados.status;
      })
        ? dados.status
        : 'capturada',
      criadaEm: dataValida(dados.criadaEm, base.criadaEm),
      atualizadaEm: dataValida(dados.atualizadaEm, dados.criadaEm || base.atualizadaEm)
    };
  }

  function ideiaExemplo() {
    return novaIdeia({
      titulo: 'Lista de compras por corredor',
      descricao:
        'Um app simples onde eu colo a lista de compras em texto livre e ele reorganiza os itens pela ordem dos corredores do mercado onde eu costumo comprar, para não ficar voltando.',
      problema:
        'A lista sai em ordem aleatória e eu esqueço itens porque volto em corredores que já passei.',
      publico: 'Quem faz compras semanais em um mercado grande e usa lista no celular.',
      solucao:
        'Colar a lista, escolher o mercado e ver os itens agrupados por corredor. Arrastar para reordenar corredores. Salvar as últimas listas.',
      entregavel:
        'Página web local em HTML, CSS e JS sem dependências, que abre no navegador e salva no localStorage.',
      restricoes: 'Sem login, sem servidor, funcionar offline e ter interface em português.',
      criterios:
        '1. Colar 10 itens e ver todos agrupados por corredor.\n2. Reordenar um corredor arrastando.\n3. Recarregar a página e manter a lista.\n4. Funcionar bem em tela de celular.',
      tags: ['app', 'utilidades', 'local'],
      status: 'refinando'
    });
  }

  function normalizarImportacao(dados) {
    if (!dados || typeof dados !== 'object') {
      return { erro: 'Arquivo inválido: esperava um JSON com ideias.' };
    }
    const lista = Array.isArray(dados)
      ? dados
      : Array.isArray(dados.ideias)
        ? dados.ideias
        : null;
    if (!lista) {
      return { erro: 'Não encontrei uma lista de ideias no arquivo.' };
    }
    const ideias = [];
    let invalidas = 0;
    lista.forEach(function (item) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        invalidas++;
        return;
      }
      ideias.push(normalizarIdeia(item));
    });
    return { ideias: ideias, invalidas: invalidas };
  }

  function dadosParaExportar(ideias, config) {
    return {
      versao: 1,
      exportadoEm: agoraIso(),
      config: {
        pasta: texto(config && config.pasta),
        contexto: texto(config && config.contexto),
        urlDsh: texto(config && config.urlDsh),
        iaUrl: texto(config && config.iaUrl).trim().replace(/\/+$/, '')
      },
      ideias: Array.isArray(ideias) ? ideias : []
    };
  }

  function calcularCompletude(ideia) {
    const checagens = [{ chave: 'descricao' }].concat(
      CAMPOS.map(function (campo) {
        return { chave: campo.chave };
      })
    );
    let cheios = 0;
    const detalhes = checagens.map(function (item) {
      const preenchido = aparado(ideia[item.chave]).length >= 8;
      if (preenchido) cheios++;
      return { chave: item.chave, preenchido: preenchido };
    });
    return {
      cheios: cheios,
      total: checagens.length,
      percentual: Math.round((cheios / checagens.length) * 100),
      detalhes: detalhes
    };
  }

  function rotuloCompletude(percentual) {
    if (percentual >= 100) return 'Completa';
    if (percentual >= 70) return 'Quase completa';
    if (percentual >= 35) return 'Em refino';
    return 'Rascunho';
  }

  function rotuloModo(valor) {
    const modo = MODOS.find(function (m) {
      return m.valor === valor;
    });
    return modo ? modo.rotulo : 'Executar';
  }

  function blocoContexto(config) {
    const linhas = [];
    if (aparado(config.pasta)) linhas.push('- Workspace: `' + aparado(config.pasta) + '`');
    else linhas.push('- Workspace: o workspace atual do DSH.');
    if (aparado(config.contexto)) linhas.push('- Ambiente: ' + aparado(config.contexto));
    linhas.push('- Idioma: português do Brasil nos textos, na interface e nos comentários.');
    return linhas.join('\n');
  }

  function blocoEspecificacao(ideia) {
    const partes = [];
    partes.push('**Título:** ' + (aparado(ideia.titulo) || '(sem título)'));
    partes.push('**Descrição:**\n' + (aparado(ideia.descricao) || '(ainda não escrita)'));
    CAMPOS.forEach(function (campo) {
      const valor = aparado(ideia[campo.chave]);
      if (valor) partes.push('**' + campo.rotulo + ':**\n' + valor);
    });
    const tags = (ideia.tags || []).filter(Boolean);
    if (tags.length) partes.push('**Tags:** ' + tags.join(', '));
    return partes.join('\n\n');
  }

  function blocoRefinoAtual(ideia) {
    const preenchidos = CAMPOS.filter(function (campo) {
      return aparado(ideia[campo.chave]);
    });
    if (!preenchidos.length) return '';
    const linhas = preenchidos.map(function (campo) {
      return '**' + campo.rotulo + ':** ' + aparado(ideia[campo.chave]);
    });
    return '## Refino atual (parcial)\n\n' + linhas.join('\n\n');
  }

  function promptRefinar(ideia, opcoes, config) {
    const partes = [];
    partes.push('# Refino de ideia');
    partes.push(
      'Atue como parceiro de produto sênior. Transforme a ideia abaixo em uma especificação curta e executável. **Não implemente código nesta etapa.**'
    );
    partes.push('## Ideia\n\n' + blocoEspecificacao(ideia));
    const atual = blocoRefinoAtual(ideia);
    if (atual) partes.push(atual);
    if (opcoes.contexto) {
      partes.push('## Contexto técnico\n\n' + blocoContexto(config));
    }

    const secoes = [
      '## Título\nUm nome curto e memorável. Se o título provisório já funcionar, mantenha.',
      '## Problema\nA dor concreta e por que ela importa agora. No máximo 2 parágrafos.',
      '## Público\nQuem é o usuário principal, em que contexto usa e o que já usa hoje.',
      '## Solução (MVP)\nO menor recorte que já entrega valor, com o fluxo principal passo a passo. Diga o que fica de fora.',
      '## Entregável\nO artefato concreto no fim: aplicação, página, script, documento. Formato e como abrir ou executar.',
      '## Restrições\nStack, tempo, dependências, segurança e o que não pode ser feito.',
      '## Critérios de sucesso\nDe 3 a 6 critérios verificáveis, sem achismo.'
    ];
    if (opcoes.perguntas) {
      secoes.push(
        '## Perguntas em aberto\nAté 5 perguntas objetivas que mudariam o escopo. Se não houver nenhuma, escreva "Nenhuma".'
      );
    }

    partes.push(
      '## O que entregar\n\nResponda em português do Brasil, em markdown, usando exatamente estas seções (`##`):\n\n' +
        secoes.join('\n\n')
    );
    partes.push(
      '## Regras\n\n' +
        '- Seja específico: troque adjetivos por decisões.\n' +
        '- Não invente métricas, usuários ou dados. Se precisar supor, marque como suposição.\n' +
        '- Preserve o que já está bom no refino atual e melhore o resto.\n' +
        '- Se a ideia for ampla demais, corte para um MVP executável em uma sessão e diga o que fica para depois.\n' +
        '- Responda somente com o refino, sem introdução nem despedida.'
    );
    return partes.join('\n\n');
  }

  function promptPlanejar(ideia, opcoes, config) {
    const partes = [];
    partes.push('# Plano de execução');
    partes.push(
      'Atue como líder técnico. A partir da especificação abaixo, monte um plano de execução enxuto. **Não implemente nada nesta etapa.**'
    );
    partes.push('## Especificação\n\n' + blocoEspecificacao(ideia));
    if (opcoes.contexto) {
      partes.push('## Contexto técnico\n\n' + blocoContexto(config));
    }
    partes.push(
      '## O que entregar\n\nResponda em português do Brasil, em markdown:\n\n' +
        '1. **Resumo em 3 linhas** do que será construído.\n' +
        '2. **Fases** (no máximo 6), em ordem. Para cada fase: objetivo em 1 frase, entregável concreto e como verificar (comando, teste ou inspeção).\n' +
        '3. **Decisões técnicas** que precisam ser tomadas antes de começar, com uma recomendação e o porquê em 1 linha.\n' +
        '4. **Riscos** (no máximo 5) com mitigação.\n' +
        '5. **Fora de escopo** explícito.\n' +
        '6. **Primeira ação** que um agente deve executar.'
    );
    partes.push(
      '## Regras\n\n' +
        '- Fases pequenas o bastante para serem concluídas e verificadas separadamente.\n' +
        '- Prefira o caminho mais simples que atende aos critérios.\n' +
        '- Nada de cronograma com datas; foque em ordem e dependências.\n' +
        '- Responda somente com o plano.'
    );
    return partes.join('\n\n');
  }

  function promptExecutar(ideia, opcoes, config) {
    const partes = [];
    partes.push('# Tarefa de implementação');
    partes.push(
      'Você é o agente de implementação do DeepSeek Harness (DSH). Execute a tarefa abaixo de ponta a ponta, com autonomia, no workspace indicado.'
    );
    partes.push('## Ideia\n\n' + blocoEspecificacao(ideia));
    if (opcoes.contexto) {
      partes.push('## Contexto técnico\n\n' + blocoContexto(config));
    } else {
      partes.push(
        '## Contexto técnico\n\n- Use o workspace atual do DSH.\n- Idioma: português do Brasil nos textos e na interface.'
      );
    }
    partes.push(
      '## Como trabalhar\n\n' +
        '1. Leia o estado atual do workspace antes de alterar qualquer arquivo e diga em 2 linhas o que encontrou.\n' +
        '2. Se faltar uma informação que muda o resultado, faça no máximo 3 perguntas objetivas. Se der para assumir com segurança, assuma, registre a suposição e siga.\n' +
        '3. Implemente apenas o MVP descrito. Não amplie o escopo e não adicione dependências sem necessidade.\n' +
        '4. Verifique de forma real: execute o projeto, rode os testes disponíveis e percorra o fluxo principal.\n' +
        '5. Corrija o que quebrar antes de finalizar. Se algo ficar pendente, diga explicitamente.'
    );
    partes.push(
      '## Definição de pronto\n\n' +
        '- O entregável principal existe e cumpre os critérios de sucesso.\n' +
        '- Nenhum placeholder, TODO ou função vazia no que foi entregue.\n' +
        '- Instruções de uso em português no README ou na própria tela.\n' +
        '- Resumo final com: o que foi feito, arquivos criados e alterados, como executar, suposições e o que ficou fora do escopo.'
    );
    const criterios = aparado(ideia.criterios);
    partes.push(
      '## Critérios de sucesso\n\n' +
        (criterios ||
          'Não informados. Antes de implementar, defina de 3 a 6 critérios verificáveis, registre-os e siga.')
    );
    const restricoes = aparado(ideia.restricoes);
    partes.push(
      '## Restrições\n\n' + (restricoes || 'Nenhuma além do contexto técnico.')
    );
    return partes.join('\n\n');
  }

  function promptRevisar(ideia, opcoes, config) {
    const partes = [];
    partes.push('# Revisão de implementação');
    partes.push(
      'Atue como revisor técnico rigoroso. Revise a implementação existente para a ideia abaixo. Não reescreva o projeto: aponte problemas concretos e corrija apenas o que for seguro e claramente necessário.'
    );
    partes.push('## Especificação\n\n' + blocoEspecificacao(ideia));
    if (opcoes.contexto) {
      partes.push('## Contexto técnico\n\n' + blocoContexto(config));
    }
    partes.push(
      '## O que verificar\n\n' +
        '- O fluxo principal funciona de ponta a ponta, do jeito que o usuário vai usar?\n' +
        '- Cada critério de sucesso está atendido? Avalie um por um.\n' +
        '- Estados vazios, erros, entradas inválidas e perda de dados estão tratados?\n' +
        '- A solução está simples? O que pode ser removido sem perder valor?\n' +
        '- Se houver entrada de dados ou persistência: riscos básicos de segurança e privacidade.'
    );
    partes.push(
      '## Formato da resposta\n\n' +
        '1. **Veredito:** pronto, pronto com ressalvas ou não pronto, em 1 linha.\n' +
        '2. **Achados:** até 10, ordenados por gravidade, com arquivo e linha quando possível.\n' +
        '3. **Correções aplicadas:** o que você mudou e como validar.\n' +
        '4. **Testes manuais:** no máximo 5 passos para eu conferir.'
    );
    return partes.join('\n\n');
  }

  function mensagensRefinoIA(ideia) {
    const sistema = [
      'Você é um parceiro de produto sênior, direto e prático.',
      'Sua tarefa é transformar ideias cruas em especificações curtas e executáveis.',
      'Responda em português do Brasil. Não implemente código e não faça perguntas antes de entregar o refino.',
      'Não invente métricas, usuários ou dados: quando precisar supor, marque como suposição.'
    ].join(' ');

    const secoes = [
      '## Título\nUm nome curto e memorável. Se o título atual já funcionar, mantenha.',
      '## Problema\nA dor concreta e por que ela importa. No máximo 2 parágrafos.',
      '## Público\nQuem é o usuário principal, em que contexto usa e o que já usa hoje.',
      '## Solução (MVP)\nO menor recorte que já entrega valor, com o fluxo principal passo a passo. Diga o que fica de fora.',
      '## Entregável\nO artefato concreto no fim e como ele é aberto ou executado.',
      '## Restrições\nStack, tempo, dependências, segurança e o que não pode ser feito.',
      '## Critérios de sucesso\nDe 3 a 6 critérios verificáveis, sem achismo.',
      '## Perguntas em aberto\nAté 5 perguntas objetivas que mudariam o escopo. Se não houver, escreva "Nenhuma".'
    ];

    const partes = [
      'Refine a ideia abaixo. Use o refino atual como ponto de partida e melhore o que estiver vago.',
      '## Ideia\n\n' + blocoEspecificacao(ideia)
    ];

    const atual = blocoRefinoAtual(ideia);
    if (atual) partes.push(atual);

    partes.push(
      '## Formato da resposta\n\nResponda somente com markdown, usando exatamente estas seções, nesta ordem:\n\n' +
        secoes.join('\n\n')
    );
    partes.push(
      '## Regras\n\n' +
        '- Seja específico: troque adjetivos por decisões.\n' +
        '- Corte a ideia para um MVP executável em uma sessão e diga o que fica para depois.\n' +
        '- Preserve o que já está bom no refino atual.\n' +
        '- Responda somente com o refino, sem introdução nem despedida.'
    );

    return [
      { role: 'system', content: sistema },
      { role: 'user', content: partes.join('\n\n') }
    ];
  }

  function gerarPrompt(ideia, modo, opcoes, config) {
    const cfg = Object.assign({}, CONFIG_PADRAO, config || {});
    const ops = Object.assign({ contexto: true, perguntas: true }, opcoes || {});
    switch (modo) {
      case 'refinar':
        return promptRefinar(ideia, ops, cfg);
      case 'planejar':
        return promptPlanejar(ideia, ops, cfg);
      case 'revisar':
        return promptRevisar(ideia, ops, cfg);
      case 'executar':
      default:
        return promptExecutar(ideia, ops, cfg);
    }
  }

  function semAcento(valor) {
    return String(valor || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function chaveNormalizada(valor) {
    return semAcento(valor)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  const ALIASES = {
    titulo: ['titulo', 'nome', 'nome da ideia', 'nome do projeto'],
    problema: ['problema', 'dor', 'dor do usuario', 'problema que resolve', 'oportunidade'],
    publico: ['publico', 'publico alvo', 'para quem', 'usuarios', 'audiencia'],
    solucao: ['solucao', 'solucao mvp', 'mvp', 'proposta', 'solucao proposta', 'produto'],
    entregavel: ['entregavel', 'entrega', 'resultado', 'resultado esperado'],
    restricoes: ['restricoes', 'limitacoes', 'restricoes e limitacoes', 'nao objetivos'],
    criterios: ['criterios', 'criterios de sucesso', 'criterios de aceite', 'sucesso', 'definicao de pronto'],
    perguntas: ['perguntas', 'perguntas em aberto', 'duvidas', 'questoes em aberto']
  };

  const MAPA_ALIASES = (function () {
    const mapa = {};
    Object.keys(ALIASES).forEach(function (chave) {
      ALIASES[chave].forEach(function (alias) {
        mapa[chaveNormalizada(alias)] = chave;
      });
    });
    return mapa;
  })();

  function chaveDaSecao(titulo) {
    const normal = chaveNormalizada(titulo);
    if (!normal) return null;
    if (MAPA_ALIASES[normal]) return MAPA_ALIASES[normal];
    const semNumero = normal.replace(/^\d+\s*/, '');
    if (MAPA_ALIASES[semNumero]) return MAPA_ALIASES[semNumero];
    const achado = Object.keys(MAPA_ALIASES).find(function (alias) {
      return semNumero.startsWith(alias);
    });
    return achado ? MAPA_ALIASES[achado] : null;
  }

  function extrairSecoes(textoEntrada) {
    const entrada = String(textoEntrada || '')
      .replace(/^\s*```(?:markdown|md)?\s*\r?\n/i, '')
      .replace(/\r?\n```\s*$/i, '');
    const linhas = entrada.split(/\r?\n/);
    const secoes = [];
    let atual = null;
    linhas.forEach(function (linha) {
      const achado = linha.match(/^\s*#{2,3}\s+(.+?)\s*#*\s*$/);
      if (achado) {
        atual = {
          titulo: achado[1].replace(/^\d+[.)]\s*/, '').trim(),
          corpo: []
        };
        secoes.push(atual);
      } else if (atual) {
        atual.corpo.push(linha);
      }
    });
    return secoes.map(function (secao) {
      return { titulo: secao.titulo, corpo: secao.corpo.join('\n').trim() };
    });
  }

  function limparTitulo(valor) {
    return String(valor || '')
      .replace(/^\s*#+\s*/, '')
      .replace(/^\*\*(.+)\*\*$/, '$1')
      .replace(/^["'“”](.+)["'“”]$/, '$1')
      .split('\n')[0]
      .trim();
  }

  function incorporarResposta(ideia, textoEntrada) {
    const secoes = extrairSecoes(textoEntrada);
    const atualizada = Object.assign({}, ideia);
    const preenchidos = [];
    secoes.forEach(function (secao) {
      const chave = chaveDaSecao(secao.titulo);
      if (!chave || chave === 'perguntas') return;
      const valor = secao.corpo.trim();
      if (!valor) return;
      if (chave === 'titulo') {
        const titulo = limparTitulo(valor);
        if (titulo) {
          atualizada.titulo = titulo;
          preenchidos.push('titulo');
        }
      } else {
        atualizada[chave] = valor;
        preenchidos.push(chave);
      }
    });
    atualizada.respostaDsh = String(textoEntrada || '');
    atualizada.atualizadaEm = agoraIso();
    return {
      ideia: atualizada,
      preenchidos: Array.from(new Set(preenchidos)),
      secoes: secoes
    };
  }

  function slug(valor) {
    return (
      semAcento(valor)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'ideia'
    );
  }

  function carregarIdeias() {
    try {
      const bruto = localStorage.getItem(CHAVE_IDEIAS);
      if (!bruto) return [];
      const dados = JSON.parse(bruto);
      if (!Array.isArray(dados)) return [];
      return dados.map(normalizarIdeia);
    } catch (erro) {
      return [];
    }
  }

  function salvarIdeias(lista) {
    try {
      localStorage.setItem(CHAVE_IDEIAS, JSON.stringify(lista));
      return true;
    } catch (erro) {
      return false;
    }
  }

  function carregarConfig() {
    try {
      const bruto = localStorage.getItem(CHAVE_CONFIG);
      const dados = bruto ? JSON.parse(bruto) : {};
      const base = dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
      return {
        pasta: 'pasta' in base ? texto(base.pasta).trim() : CONFIG_PADRAO.pasta,
        contexto: 'contexto' in base ? texto(base.contexto).trim() : CONFIG_PADRAO.contexto,
        urlDsh: 'urlDsh' in base ? texto(base.urlDsh).trim() : CONFIG_PADRAO.urlDsh,
        iaUrl: 'iaUrl' in base ? texto(base.iaUrl).trim().replace(/\/+$/, '') : CONFIG_PADRAO.iaUrl
      };
    } catch (erro) {
      return Object.assign({}, CONFIG_PADRAO);
    }
  }

  function salvarConfig(config) {
    try {
      localStorage.setItem(CHAVE_CONFIG, JSON.stringify(config));
      return true;
    } catch (erro) {
      return false;
    }
  }

  function carregarApi() {
    try {
      const bruto = localStorage.getItem(CHAVE_API);
      const dados = bruto ? JSON.parse(bruto) : {};
      const base = dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
      return {
        chave: texto(base.chave).trim(),
        modelo: texto(base.modelo).trim() || MODELO_PADRAO
      };
    } catch (erro) {
      return { chave: '', modelo: MODELO_PADRAO };
    }
  }

  function salvarApi(api) {
    try {
      const dados = {
        chave: texto(api && api.chave).trim(),
        modelo: texto(api && api.modelo).trim() || MODELO_PADRAO
      };
      localStorage.setItem(CHAVE_API, JSON.stringify(dados));
      return true;
    } catch (erro) {
      return false;
    }
  }

  raiz.Logica = {
    CHAVE_IDEIAS: CHAVE_IDEIAS,
    CHAVE_CONFIG: CHAVE_CONFIG,
    CHAVE_API: CHAVE_API,
    MODELO_PADRAO: MODELO_PADRAO,
    MODELOS_SUGERIDOS: MODELOS_SUGERIDOS,
    STATUS: STATUS,
    CAMPOS: CAMPOS,
    MODOS: MODOS,
    CONFIG_PADRAO: CONFIG_PADRAO,
    novaIdeia: novaIdeia,
    ideiaExemplo: ideiaExemplo,
    gerarId: gerarId,
    normalizarIdeia: normalizarIdeia,
    normalizarImportacao: normalizarImportacao,
    dadosParaExportar: dadosParaExportar,
    carregarIdeias: carregarIdeias,
    salvarIdeias: salvarIdeias,
    carregarConfig: carregarConfig,
    salvarConfig: salvarConfig,
    carregarApi: carregarApi,
    salvarApi: salvarApi,
    calcularCompletude: calcularCompletude,
    rotuloCompletude: rotuloCompletude,
    rotuloModo: rotuloModo,
    gerarPrompt: gerarPrompt,
    mensagensRefinoIA: mensagensRefinoIA,
    extrairSecoes: extrairSecoes,
    incorporarResposta: incorporarResposta,
    chaveDaSecao: chaveDaSecao,
    slug: slug
  };
})(typeof window !== 'undefined' ? window : globalThis);
