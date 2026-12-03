import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const memoria = (() => {
  const dados = new Map();
  return {
    getItem: (chave) => (dados.has(chave) ? dados.get(chave) : null),
    setItem: (chave, valor) => dados.set(chave, String(valor)),
    removeItem: (chave) => dados.delete(chave),
    limpar: () => dados.clear()
  };
})();

const contexto = { console, localStorage: memoria };
vm.createContext(contexto);
vm.runInContext(
  readFileSync(new URL('../js/logica.js', import.meta.url), 'utf8'),
  contexto,
  { filename: 'logica.js' }
);

const L = contexto.Logica;
assert.ok(L, 'Logica não foi exportada');

let passou = 0;
function teste(nome, funcao) {
  try {
    funcao();
    passou++;
    console.log('  ok  ' + nome);
  } catch (erro) {
    console.error('  FALHOU  ' + nome);
    throw erro;
  }
}

console.log('\nTestes da lógica\n');

teste('catálogos básicos existem', () => {
  assert.equal(L.STATUS.length, 4);
  assert.equal(L.CAMPOS.length, 6);
  assert.equal(L.MODOS.length, 4);
  assert.equal(
    JSON.stringify(L.MODOS.map((m) => m.valor)),
    JSON.stringify(['refinar', 'planejar', 'executar', 'revisar'])
  );
});

teste('nova ideia vem com padrões e id único', () => {
  const ideia = L.novaIdeia();
  assert.match(ideia.id, /^i_[a-z0-9]+_[a-z0-9]+$/);
  assert.equal(ideia.status, 'capturada');
  assert.equal(ideia.tags.length, 0);
  assert.ok(!Number.isNaN(Date.parse(ideia.criadaEm)));
  assert.notEqual(L.novaIdeia().id, ideia.id);
});

teste('ideia de exemplo é utilizável', () => {
  const exemplo = L.ideiaExemplo();
  assert.ok(exemplo.titulo.length > 3);
  assert.ok(exemplo.criterios.includes('1.'));
  assert.equal(exemplo.status, 'refinando');
  assert.ok(L.calcularCompletude(exemplo).percentual >= 80);
});

teste('prompt de refino ensina o formato de retorno', () => {
  const ideia = L.novaIdeia({ titulo: 'App de receitas', descricao: 'Guardar receitas por ingrediente.' });
  const prompt = L.gerarPrompt(
    ideia,
    'refinar',
    { contexto: true, perguntas: true },
    { pasta: 'C:\\proj', contexto: 'Windows 11', urlDsh: '' }
  );
  assert.ok(prompt.includes('# Refino de ideia'));
  assert.ok(prompt.includes('**Título:** App de receitas'));
  assert.ok(prompt.includes('## Problema'));
  assert.ok(prompt.includes('## Perguntas em aberto'));
  assert.ok(prompt.includes('C:\\proj'));
  assert.ok(prompt.includes('Nenhuma'));
});

teste('prompt de refino respeita as opções', () => {
  const ideia = L.novaIdeia({ titulo: 'X', descricao: 'Y' });
  const semPerguntas = L.gerarPrompt(ideia, 'refinar', { contexto: true, perguntas: false }, L.CONFIG_PADRAO);
  assert.ok(!semPerguntas.includes('## Perguntas em aberto'));

  const semContexto = L.gerarPrompt(ideia, 'refinar', { contexto: false, perguntas: true }, L.CONFIG_PADRAO);
  assert.ok(!semContexto.includes('## Contexto técnico'));
});

teste('prompt de execução traz contexto, critérios e definição de pronto', () => {
  const ideia = L.novaIdeia({
    titulo: 'Painel de hábitos',
    descricao: 'Acompanhar hábitos diários.',
    criterios: '1. Marcar hábito. 2. Ver sequência.',
    restricoes: 'Sem login.'
  });
  const prompt = L.gerarPrompt(ideia, 'executar', { contexto: true }, {
    pasta: 'C:\\projetos\\app',
    contexto: 'Node.js 22, sem dependências',
    urlDsh: ''
  });
  assert.ok(prompt.includes('# Tarefa de implementação'));
  assert.ok(prompt.includes('C:\\projetos\\app'));
  assert.ok(prompt.includes('1. Marcar hábito. 2. Ver sequência.'));
  assert.ok(prompt.includes('## Definição de pronto'));
  assert.ok(prompt.includes('Sem login.'));
});

teste('prompt de execução sem contexto usa o workspace atual', () => {
  const ideia = L.novaIdeia({ titulo: 'X' });
  const prompt = L.gerarPrompt(ideia, 'executar', { contexto: false }, L.CONFIG_PADRAO);
  assert.ok(prompt.includes('Use o workspace atual do DSH.'));
  assert.ok(!prompt.includes('Workspace: `'));
});

teste('contexto sem pasta aponta para o workspace atual do DSH', () => {
  const ideia = L.novaIdeia({ titulo: 'X' });
  const prompt = L.gerarPrompt(ideia, 'refinar', { contexto: true }, {
    pasta: '',
    contexto: '',
    urlDsh: ''
  });
  assert.ok(prompt.includes('o workspace atual do DSH'));
  assert.ok(prompt.includes('Idioma: português do Brasil'));
});

teste('prompt de execução sem critérios pede critérios', () => {
  const ideia = L.novaIdeia({ titulo: 'X' });
  const prompt = L.gerarPrompt(ideia, 'executar', { contexto: false }, L.CONFIG_PADRAO);
  assert.ok(prompt.includes('Não informados. Antes de implementar'));
});

teste('prompt de planejamento não pede implementação', () => {
  const ideia = L.novaIdeia({ titulo: 'X' });
  const prompt = L.gerarPrompt(ideia, 'planejar', { contexto: true }, L.CONFIG_PADRAO);
  assert.ok(prompt.includes('# Plano de execução'));
  assert.ok(prompt.includes('Não implemente nada nesta etapa'));
  assert.ok(prompt.includes('Primeira ação'));
});

teste('prompt de revisão pede veredito e testes manuais', () => {
  const ideia = L.novaIdeia({ titulo: 'X' });
  const prompt = L.gerarPrompt(ideia, 'revisar', { contexto: true }, L.CONFIG_PADRAO);
  assert.ok(prompt.includes('# Revisão de implementação'));
  assert.ok(prompt.includes('Veredito'));
  assert.ok(prompt.includes('Testes manuais'));
});

teste('mensagens de refino por IA pedem o formato e não vazam chave', () => {
  const ideia = L.novaIdeia({
    titulo: 'App de receitas',
    descricao: 'Guardar receitas por ingrediente.',
    problema: 'As receitas ficam espalhadas em prints.'
  });
  const mensagens = L.mensagensRefinoIA(ideia);
  assert.equal(mensagens.length, 2);
  assert.equal(mensagens[0].role, 'system');
  assert.equal(mensagens[1].role, 'user');
  assert.ok(mensagens[1].content.includes('## Ideia'));
  assert.ok(mensagens[1].content.includes('App de receitas'));
  assert.ok(mensagens[1].content.includes('## Título'));
  assert.ok(mensagens[1].content.includes('## Perguntas em aberto'));
  assert.ok(mensagens[1].content.includes('Refino atual (parcial)'));
  assert.ok(!JSON.stringify(mensagens).includes('sk-'));
});

teste('chave e modelo da API persistem separados do config', () => {
  memoria.limpar();
  assert.equal(L.salvarApi({ chave: 'sk-teste-123', modelo: 'deepseek-chat' }), true);
  const api = L.carregarApi();
  assert.equal(api.chave, 'sk-teste-123');
  assert.equal(api.modelo, 'deepseek-chat');

  L.salvarApi({ chave: '', modelo: '' });
  assert.equal(L.carregarApi().chave, '');
  assert.equal(L.carregarApi().modelo, L.MODELO_PADRAO);
});

teste('extrair seções ignora cercas de código', () => {
  const texto = ['```markdown', '## Título', 'Teste', '', '## Problema', 'Um problema.', '```'].join(
    '\n'
  );
  const secoes = L.extrairSecoes(texto);
  assert.equal(secoes.length, 2);
  assert.equal(secoes[0].titulo, 'Título');
  assert.equal(secoes[1].corpo, 'Um problema.');
});

teste('extrair seções entende markdown e acentos', () => {
  const texto = [
    '# Refino',
    '',
    '## Título',
    'Leitor de recibos',
    '',
    '## Problema',
    'Muita gente perde recibos.',
    '',
    '## Público-alvo',
    'Pequenos negócios',
    '',
    '## 3. Solução (MVP)',
    'Fotografar e somar.',
    '',
    '## Critérios de aceite',
    '- Somar valores',
    '',
    '## Perguntas em aberto',
    '- Qual formato?'
  ].join('\n');
  const secoes = L.extrairSecoes(texto);
  assert.equal(secoes.length, 6);
  assert.equal(secoes[0].titulo, 'Título');
  assert.equal(secoes[2].titulo, 'Público-alvo');
  assert.equal(secoes[3].titulo, 'Solução (MVP)');
  assert.equal(L.chaveDaSecao('Público-alvo'), 'publico');
  assert.equal(L.chaveDaSecao('Critérios de aceite'), 'criterios');
  assert.equal(L.chaveDaSecao('3. Solução (MVP)'), 'solucao');
});

teste('incorporar resposta preenche campos e preserva a resposta', () => {
  const ideia = L.novaIdeia({ titulo: 'Provisório' });
  const texto = [
    '## Título',
    'Leitor de recibos',
    '',
    '## Problema',
    'Muita gente perde recibos.',
    '',
    '## Público-alvo',
    'Pequenos negócios',
    '',
    '## Solução (MVP)',
    'Fotografar e somar.',
    '',
    '## Critérios de sucesso',
    '- Somar valores corretamente'
  ].join('\n');

  const resultado = L.incorporarResposta(ideia, texto);
  assert.equal(resultado.ideia.titulo, 'Leitor de recibos');
  assert.equal(resultado.ideia.problema, 'Muita gente perde recibos.');
  assert.equal(resultado.ideia.publico, 'Pequenos negócios');
  assert.equal(resultado.ideia.solucao, 'Fotografar e somar.');
  assert.equal(resultado.ideia.criterios, '- Somar valores corretamente');
  assert.equal(resultado.ideia.respostaDsh, texto);
  assert.equal(
    JSON.stringify(resultado.preenchidos.sort()),
    JSON.stringify(['criterios', 'problema', 'publico', 'solucao', 'titulo'])
  );
  assert.equal(ideia.titulo, 'Provisório', 'não deve mutar a ideia original');
});

teste('incorporar sem seções mantém a resposta e não inventa campo', () => {
  const ideia = L.novaIdeia({ titulo: 'X' });
  const resultado = L.incorporarResposta(ideia, 'texto solto sem títulos');
  assert.equal(resultado.preenchidos.length, 0);
  assert.equal(resultado.ideia.respostaDsh, 'texto solto sem títulos');
  assert.equal(resultado.ideia.problema, '');
});

teste('completude mede campos com substância', () => {
  const vazia = L.novaIdeia();
  assert.equal(L.calcularCompletude(vazia).percentual, 0);

  const curta = L.novaIdeia({ descricao: 'abc' });
  assert.equal(L.calcularCompletude(curta).detalhes[0].preenchido, false);

  const cheia = L.novaIdeia({
    descricao: 'Uma descrição com substância.',
    problema: 'Um problema com substância.',
    publico: 'Um público com substância.',
    solucao: 'Uma solução com substância.',
    entregavel: 'Um entregável com substância.',
    restricoes: 'Uma restrição com substância.',
    criterios: 'Um critério com substância.'
  });
  assert.equal(L.calcularCompletude(cheia).percentual, 100);
  assert.equal(L.rotuloCompletude(100), 'Completa');
  assert.equal(L.rotuloCompletude(50), 'Em refino');
  assert.equal(L.rotuloCompletude(10), 'Rascunho');
});

teste('importação normaliza e rejeita lixo', () => {
  const resultado = L.normalizarImportacao({
    ideias: [
      { titulo: 'A', status: 'inexistente', tags: 'x, y' },
      null,
      'texto'
    ]
  });
  assert.equal(resultado.ideias.length, 1);
  assert.equal(resultado.invalidas, 2);
  assert.equal(resultado.ideias[0].status, 'capturada');
  assert.equal(JSON.stringify(resultado.ideias[0].tags), JSON.stringify(['x', 'y']));
  assert.match(resultado.ideias[0].id, /^i_/);

  const lista = L.normalizarImportacao([{ titulo: 'B' }]);
  assert.equal(lista.ideias.length, 1);

  assert.ok(L.normalizarImportacao({}).erro);
  assert.ok(L.normalizarImportacao('nada').erro);
});

teste('importação não polui protótipo', () => {
  const dados = JSON.parse('{"ideias":[{"titulo":"X","__proto__":{"poluido":true}}]}');
  const resultado = L.normalizarImportacao(dados);
  assert.equal(resultado.ideias.length, 1);
  assert.equal({}.poluido, undefined);
});

teste('exportação nunca inclui a chave da API', () => {
  const dados = L.dadosParaExportar(
    [L.novaIdeia({ titulo: 'Exportável' })],
    { pasta: 'C:\\proj', contexto: 'Windows', urlDsh: 'http://x', chave: 'sk-segredo' }
  );
  assert.equal(dados.ideias.length, 1);
  assert.equal(dados.config.pasta, 'C:\\proj');
  assert.equal(dados.config.chave, undefined);
  assert.ok(!JSON.stringify(dados).includes('sk-segredo'));
  assert.ok(!Number.isNaN(Date.parse(dados.exportadoEm)));
});

teste('slug gera nome de arquivo previsível', () => {
  assert.equal(L.slug('Lista de compras por corredor'), 'lista-de-compras-por-corredor');
  assert.equal(L.slug('Ação & Reação!'), 'acao-reacao');
  assert.equal(L.slug(''), 'ideia');
});

teste('persistência local faz ida e volta', () => {
  memoria.limpar();
  const ideia = L.novaIdeia({ titulo: 'Salva', descricao: 'Persistente.' });
  assert.equal(L.salvarIdeias([ideia]), true);
  const lidas = L.carregarIdeias();
  assert.equal(lidas.length, 1);
  assert.equal(lidas[0].titulo, 'Salva');
  assert.equal(lidas[0].id, ideia.id);

  assert.equal(L.salvarConfig({ pasta: '', contexto: 'Teste', urlDsh: 'http://x' }), true);
  const cfg = L.carregarConfig();
  assert.equal(cfg.pasta, '');
  assert.equal(cfg.contexto, 'Teste');
});

teste('armazenamento corrompido não derruba o app', () => {
  memoria.limpar();
  memoria.setItem('ideias.dsh.v1', '{isso não é json');
  memoria.setItem('ideias.dsh.config.v1', '[]');
  assert.equal(L.carregarIdeias().length, 0);
  const cfg = L.carregarConfig();
  assert.equal(cfg.pasta, L.CONFIG_PADRAO.pasta);
});

console.log('\n' + passou + ' testes passaram.\n');
