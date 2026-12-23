import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../shared/config.js';

// Só formatos: os valores são testados pela dona de cada módulo.
const EXPORTACOES = {
  'shared/tempo.js': {
    camadaEm: 'function',
    ritmoDaCamada: 'function',
    calcularTempo: 'function',
    gastoDeAr: 'function',
    multiplicadorDaFome: 'function',
  },
  'shared/terreno.js': {
    altura: 'function',
    centroDaTrilha: 'function',
    TRONCOS: 'object',
    resolverColisao: 'function',
    gerador: 'function',
    espalhar: 'function',
  },
  'shared/economia.js': {
    perfilNovo: 'function',
    validarPerfil: 'function',
    validarEquipamento: 'function',
    comprarMelhoria: 'function',
    custoExtras: 'function',
    iniciarExpedicao: 'function',
    aplicarResultado: 'function',
    cancelarExpedicao: 'function',
  },
  'server/maquina.js': { criarMaquina: 'function' },
  'server/partida.js': { criarPartida: 'function' },
  'server/sala.js': { criarSala: 'function' },
  'server/salas.js': { criarSalas: 'function' },
  'server/registro.js': { gravarRegistro: 'function' },
};

for (const [arquivo, nomes] of Object.entries(EXPORTACOES)) {
  test(`${arquivo} exporta o que a seção 5 promete`, async () => {
    const modulo = await import(`../${arquivo}`);
    for (const [nome, tipo] of Object.entries(nomes)) {
      assert.equal(typeof modulo[nome], tipo, `${arquivo}: ${nome}`);
    }
  });
}

function conferirMetodos(objeto, nomes) {
  for (const nome of nomes) assert.equal(typeof objeto[nome], 'function', nome);
}

test('contratos.js carrega como módulo', async () => {
  await import('../shared/contratos.js');
});

test('TRONCOS é uma lista', async () => {
  const { TRONCOS } = await import('../shared/terreno.js');
  assert.ok(Array.isArray(TRONCOS));
});

test('criarMaquina devolve os métodos do contrato', async () => {
  const { criarMaquina } = await import('../server/maquina.js');
  conferirMetodos(criarMaquina({ aleatorio: () => 0.5 }), ['ouvir', 'acertar', 'passo', 'estado']);
});

test('criarPartida devolve os métodos do contrato', async () => {
  const { criarPartida } = await import('../server/partida.js');
  const equipamento = {
    niveis: { tanque: 0, mochila: 0, coldre: 0 },
    extras: { municao: 0, iscas: 0 },
  };
  const partida = criarPartida({
    partidaId: 'teste',
    semente: 1,
    jogadores: [{ id: 'a', nome: 'A', cor: 0, equipamento }],
  });
  conferirMetodos(partida, [
    'mover', 'interagir', 'largar', 'largarItem', 'usarCapsula', 'recarregar', 'gatilho', 'guardarArma', 'pular', 'atirar', 'lancarIsca', 'acenar', 'ausentar', 'voltar',
    'passo', 'estado', 'mundo', 'drenarEventos', 'resultado', 'resumo', 'depurar',
  ]);
  assert.equal(partida.resultado(), null);
});

test('criarSala devolve os métodos do contrato', async () => {
  const { criarSala } = await import('../server/sala.js');
  const { criarPartida } = await import('../server/partida.js');
  const sala = criarSala({ criarPartida, aoTerminar() {} });
  conferirMetodos(sala, ['conectar', 'passo']);
  conferirMetodos(sala.conectar(() => {}), ['receber', 'fechar']);
});

test('CONFIG tem as camadas em ordem crescente', () => {
  assert.equal(CONFIG.camadas[0].zMin, 0);
  for (let i = 1; i < CONFIG.camadas.length; i++) {
    assert.ok(CONFIG.camadas[i].zMin > CONFIG.camadas[i - 1].zMin);
  }
});
