// Quatro conexões reais, da entrada ao fim, com as regras de verdade e o relógio acelerado.
// A máquina fica parada: a sorte dela tornaria o roteiro instável.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { iniciarServidor } from '../server/index.js';
import { criarPartida } from '../server/partida.js';
import { gravarRegistro } from '../server/registro.js';
import { CONFIG } from '../shared/config.js';
import {
  aplicarResultado, cancelarExpedicao, iniciarExpedicao, perfilNovo,
} from '../shared/economia.js';
import { centroDaTrilha } from '../shared/terreno.js';

const VEZES = 10; // o jogo anda 10 passos a cada passo do servidor
const PASSO_M = 1.2; // por mensagem: cabe na velocidade permitida com o relógio acelerado
const LIMITE_MS = 60_000;

const maquinaParada = () => ({
  ouvir() {}, acertar() {},
  passo: () => ({ derrubados: [] }),
  estado: () => ({ x: 0, z: 555, rotY: 0, estado: 'vagar' }),
});

const criarPartidaRapida = (opcoes) => {
  const partida = criarPartida(opcoes, { criarMaquina: maquinaParada });
  const { passo } = partida;
  return Object.assign(partida, {
    passo(dt) {
      for (let i = 0; i < VEZES; i++) passo(dt);
    },
  });
};

class Pessoa {
  constructor(porta, nome, codigo) {
    Object.assign(this, { porta, nome, codigo, token: undefined, ultima: {}, recusas: 0, correcoes: 0, perfil: perfilNovo() });
  }

  async entrar() {
    this.ultima = {};
    this.ws = new WebSocket(`ws://127.0.0.1:${this.porta}/ws`);
    this.ws.on('message', (dados) => {
      const msg = JSON.parse(dados);
      this.ultima[msg.tipo] = msg;
      if (msg.tipo === 'corrigir') this.correcoes++;
      if (msg.tipo === 'bemvindo') Object.assign(this, { id: msg.id, token: msg.token, codigo: msg.codigo });
      if (msg.tipo === 'fim') this.perfil = aplicarResultado(this.perfil, msg, this.id);
    });
    await new Promise((pronto, falhou) => this.ws.once('open', pronto).once('error', falhou));
    if (this.codigo) this.enviar('entrar', { nome: this.nome, token: this.token, codigo: this.codigo });
    else this.enviar('criar', { nome: this.nome });
    await this.ate(() => this.ultima.bemvindo ?? this.ultima.recusado);
  }

  enviar(tipo, dados) {
    this.ws.send(JSON.stringify({ tipo, ...dados }));
  }

  async ate(condicao) {
    const limite = Date.now() + LIMITE_MS;
    while (!condicao()) {
      assert.ok(Date.now() < limite, `${this.nome}: esperou demais por ${condicao}`);
      await esperar(10);
    }
  }

  get eu() {
    return this.ultima.estado?.jogadores.find((j) => j.id === this.id);
  }

  async irAte(x, z) {
    let aqui = { x: this.eu.x, z: this.eu.z };
    for (;;) {
      const falta = Math.hypot(x - aqui.x, z - aqui.z);
      if (falta < 0.05) return;
      const t = Math.min(1, PASSO_M / falta);
      aqui = { x: aqui.x + (x - aqui.x) * t, z: aqui.z + (z - aqui.z) * t };
      this.enviar('mover', { ...aqui, rotY: Math.PI, rotX: 0, postura: 'pe' });
      await esperar(50);
    }
  }

  async pelaTrilhaAte(z) {
    const sentido = Math.sign(z - this.eu.z);
    for (let aqui = this.eu.z; (z - aqui) * sentido > 0;) {
      aqui = sentido > 0 ? Math.min(z, aqui + 6) : Math.max(z, aqui - 6);
      await this.irAte(centroDaTrilha(aqui), aqui);
    }
  }
}

test('quatro pessoas vão da entrada ao fim, e uma cai e volta no meio', { timeout: 2 * LIMITE_MS }, async (t) => {
  const pasta = await mkdtemp(join(tmpdir(), 'horizonte-'));
  const gravacoes = [];
  const servidor = await iniciarServidor({
    porta: 0,
    criarPartida: criarPartidaRapida,
    aoTerminar: (resultado, resumo) => gravacoes.push(gravarRegistro(resultado, resumo, pasta)),
  });
  const grupo = ['Lia', 'Téo', 'Rui', 'Bia'].map((nome) => new Pessoa(servidor.porta, nome));
  t.after(async () => {
    for (const p of grupo) p.ws?.terminate();
    await servidor.fechar();
    await rm(pasta, { recursive: true, force: true });
  });

  const [lia, teo, rui, bia] = grupo;
  for (const p of grupo) {
    p.codigo = lia.codigo; // Lia cria a sala; os outros entram com o código dela
    await p.entrar();
  }
  await lia.ate(() => lia.ultima.sala.jogadores.length === 4);

  // Prontos: Lia leva 1 isca extra, paga com os pontos dela.
  lia.perfil.pontos = 5;
  for (const p of grupo) {
    const inicio = iniciarExpedicao(p.perfil, { municao: 0, iscas: p === lia ? 1 : 0 });
    p.perfil = inicio.perfil;
    p.enviar('pronto', { equipamento: inicio.equipamento });
  }
  await Promise.all(grupo.map((p) => p.ate(() => p.eu && p.ultima.mundo)));
  assert.equal(lia.perfil.pontos, 2);
  assert.equal(lia.eu.iscas, CONFIG.perfil.iscas + 1);

  // Quem chega agora não entra.
  const quinta = new Pessoa(servidor.porta, 'Nina', lia.codigo);
  await quinta.entrar();
  assert.equal(quinta.ultima.recusado.motivo, 'em-andamento');
  quinta.ws.terminate();

  // Lia e Téo pegam a sucata mais perto da trilha, na Mata. Os outros esperam na nave.
  const perto = (item) => Math.abs(item.x - centroDaTrilha(item.z)) + item.z / 10;
  const sucatas = lia.ultima.mundo.itens.filter((i) => i.tipo === 'sucata').sort((a, b) => perto(a) - perto(b));
  await Promise.all([[lia, sucatas[0]], [teo, sucatas[1]]].map(async ([p, item]) => {
    await p.pelaTrilhaAte(item.z);
    await p.irAte(item.x, item.z);
    await p.ate(() => p.eu.alvo?.id === item.id);
    p.enviar('interagir', { segurando: true });
    await p.ate(() => p.eu.mochila.length === 1);
    p.enviar('interagir', { segurando: false });
  }));

  // Téo cai e volta com o mesmo token: mesmo lugar e mesma mochila.
  const antes = teo.eu;
  teo.ws.terminate();
  await lia.ate(() => lia.ultima.estado.jogadores.find((j) => j.id === teo.id).estado === 'ausente');
  await teo.entrar();
  await teo.ate(() => teo.eu?.estado === 'ativo');
  assert.equal(teo.ultima.comecou.partidaId, lia.ultima.comecou.partidaId);
  assert.deepEqual([teo.eu.x, teo.eu.z, teo.eu.mochila], [antes.x, antes.z, ['sucata']]);

  // De volta à nave. Bia fica de fora e não é extraída.
  await Promise.all([lia, teo].map(async (p) => {
    await p.irAte(centroDaTrilha(p.eu.z), p.eu.z);
    await p.pelaTrilhaAte(CONFIG.nave.z + 3);
  }));
  await bia.pelaTrilhaAte(CONFIG.nave.z + CONFIG.nave.raio + 8);
  // Com pouco ar, a primeira ação da nave seria recarregar.
  for (let i = 0; i < 3 && lia.ultima.estado.motorRestaSeg === null; i++) {
    await rui.irAte(CONFIG.nave.x, CONFIG.nave.z + 1);
    await rui.ate(() => rui.eu.alvo?.id === 'nave');
    const { tipo } = rui.eu.alvo;
    rui.enviar('interagir', { segurando: true });
    await rui.ate(() => rui.eu.alvo?.tipo !== tipo);
    rui.enviar('interagir', { segurando: false });
    await rui.ate(() => rui.eu.progresso === 0);
  }
  await Promise.all(grupo.map((p) => p.ate(() => p.ultima.fim)));

  // O mesmo resultado para todos, e o perfil de cada um.
  const fim = lia.ultima.fim;
  for (const p of grupo) assert.deepEqual(p.ultima.fim, fim);
  assert.equal(fim.motivo, 'decolagem');
  assert.deepEqual(fim.jogadores.map((j) => [j.extraido, j.ganho]), [[true, 1], [true, 1], [true, 0], [false, 0]]);
  assert.equal(lia.perfil.pontos, 2 + 1 + CONFIG.perfil.compraExtra);
  assert.equal(teo.perfil.pontos, 1);
  assert.deepEqual(cancelarExpedicao(lia.perfil), lia.perfil);
  await lia.ate(() => lia.ultima.sala.fase === 'base');

  // Um registro, sem nada que identifique alguém.
  await Promise.all(gravacoes);
  const arquivos = await readdir(pasta);
  assert.equal(arquivos.length, 1);
  const texto = await readFile(join(pasta, arquivos[0]), 'utf8');
  assert.deepEqual(JSON.parse(texto).jogadores.map((j) => j.jogador), ['J1', 'J2', 'J3', 'J4']);
  for (const p of grupo) {
    for (const segredo of [p.nome, p.id, p.token]) assert.ok(!texto.includes(segredo));
  }
  assert.ok(!/127\.0\.0\.1|token/.test(texto));
});
