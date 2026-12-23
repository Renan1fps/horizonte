// Página de prova: toca cada som como o jogo tocaria, com uma Visao falsa. Só existe em desenvolvimento.
import { CONFIG } from '../../shared/config.js';
import { altura } from '../../shared/terreno.js';
import { criarSom } from '../som.js';

const LONGE = 500;

/** Cada situação muda a Visao falsa. `uma` acontece num quadro só; `fica` dura enquanto ligada. */
export const SITUACOES = {
  'Só o ambiente': {},
  'Camada Crista': { fica: (v) => { v.eu.camada = 'Crista'; } },
  'Camada Fundo': { fica: (v) => { v.eu.camada = 'Fundo'; } },
  'Meu passo': { uma: (v) => { v.passos = ['pe']; } },
  'Andar na Crista': { fica: (v, d, s) => andar(v, 'Crista', s) },
  'Andar na Mata': { fica: (v, d, s) => andar(v, 'Mata', s) },
  'Andar no Fundo': { fica: (v, d, s) => andar(v, 'Fundo', s) },
  'Correr na Crista': { fica: (v, d, s) => andar(v, 'Crista', s, 'correndo') },
  'Correr na Mata': { fica: (v, d, s) => andar(v, 'Mata', s, 'correndo') },
  'Correr no Fundo': { fica: (v, d, s) => andar(v, 'Fundo', s, 'correndo') },
  'Agachado na Mata': { fica: (v, d, s) => andar(v, 'Mata', s, 'agachado') },
  'Amigo correndo': { fica: (v, d, s) => passada(s, 'correndo') && evento(v, 'passo', 'b', { postura: 'correndo' }) },
  Tiro: { uma: (v) => evento(v, 'tiro', 'b') },
  'Meu tiro': { uma: (v) => evento(v, 'tiro', 'a') },
  'Minha agulha': { uma: (v) => evento(v, 'tiro', 'a', { arma: 'agulha' }) },
  'Agulha do amigo': { uma: (v) => evento(v, 'tiro', 'b', { arma: 'agulha' }) },
  Recarregar: { uma: (v) => evento(v, 'recarregou', 'a', { arma: 'matraca' }) },
  'Minha matraca': { fica: (v, d, s) => rajada(s) && evento(v, 'tiro', 'a', { arma: 'matraca' }) },
  'Matraca do amigo': { fica: (v, d, s) => rajada(s) && evento(v, 'tiro', 'b', { arma: 'matraca' }) },
  Acerto: { uma: (v) => evento(v, 'acerto', 'b') },
  Coleta: { uma: (v) => evento(v, 'coleta', 'b') },
  'Minha cápsula de ar': { uma: (v) => evento(v, 'capsula', 'a') },
  'Minha recarga na nave': { uma: (v) => evento(v, 'recarga', 'a') },
  'Fui socorrido': { uma: (v) => evento(v, 'socorrido', 'b', { quem: 'a' }) },
  'Amigo socorrido': { uma: (v) => evento(v, 'socorrido', 'a', { quem: 'b' }) },
  Isca: { fica: (v, d, s) => { v.estado.iscas = [{ id: 'k', x: 0, z: 200 + d, restaSeg: 8 - (s % 8) }]; } },
  'Máquina andando': { fica: (v, d, s) => maquina(v, d, 'vagar', Math.sin(s * 0.5) * 3) },
  'Máquina escutando': { fica: (v, d) => maquina(v, d, 'escutar') },
  'Máquina caçando': { fica: (v, d, s) => maquina(v, d, 'cacar', Math.sin(s * 1.1) * 6) },
  'Máquina cai': { uma: (v) => evento(v, 'atordoada') },
  Guincho: { fica: (v) => { v.estado.guincho.pos = 0.5; Object.assign(v.camera, { x: 6, y: altura(355) + 1.65, z: 355 }); } },
  'Motor, 60 s': { fica: (v, d, s) => { v.estado.motorRestaSeg = Math.max(0, 60 - s); Object.assign(v.camera, { y: altura(30) + 1.65, z: 30 }); } },
  Decolagem: { uma: (v) => { Object.assign(v.camera, { y: altura(30) + 1.65, z: 30 }); evento(v, 'decolou'); } },
  'Pouco ar': { fica: (v) => { v.eu.ar = 6; } },
  'Planeta sendo puxado': { fica: (v, d, s) => { v.estado.planetaMin = Math.min(CONFIG.mareMin, CONFIG.mareMin * (0.5 + s * 0.05)); } },
  'Engolido pelo buraco, 10 s': { fica: (v, d, s) => { v.estado.planetaMin = CONFIG.mareMin; v.estado.colapsoRestaSeg = Math.max(0, CONFIG.colapsoSeg - s); } },
};

function evento(v, nome, autor, dados = {}) {
  v.eventos.push({ nome, autor, x: 0, z: 200 + v.distancia, dados });
}

const mudou = {};
function virou(chave, qual) {
  const antes = mudou[chave];
  mudou[chave] = qual;
  return antes !== qual;
}
const RAPIDEZ = { agachado: CONFIG.velocidade.agachar, pe: CONFIG.velocidade.andar, correndo: CONFIG.velocidade.correr };
const passada = (s, postura) => virou('pe', Math.floor((s * RAPIDEZ[postura]) / CONFIG.passadaM[postura]));
const rajada = (s) => {
  const { cadenciaSeg, recarregarSeg, pente } = CONFIG.armas.matraca;
  const volta = pente * cadenciaSeg + recarregarSeg;
  const bala = Math.floor((s % volta) / cadenciaSeg);
  return virou('bala', `${Math.floor(s / volta)} ${bala}`) && bala < pente;
};

function andar(v, camada, s, postura = 'pe') {
  Object.assign(v.eu, { camada, postura });
  if (passada(s, postura)) v.passos = [postura];
}

function maquina(v, d, estado, lado = 0) {
  v.estado.maquina = { x: lado, z: 200 + d, rotY: 0, estado };
  v.distMaquina = Math.hypot(lado, d);
}

export function visaoFalsa(distancia) {
  const eu = { id: 'a', camada: 'Mata', ar: 80, estado: 'ativo' };
  return {
    distancia, meuId: 'a', eu, eventos: [], distMaquina: LONGE, mundo: {},
    camera: { x: 0, y: altura(200) + 1.65, z: 200, rotY: Math.PI, rotX: 0 },
    estado: {
      planetaMin: 5, motorRestaSeg: null, iscas: [], guincho: { pos: 0 },
      jogadores: [eu, { id: 'b', camada: 'Mata' }], maquina: { x: 0, z: LONGE + 200, rotY: 0, estado: 'vagar' },
    },
  };
}

const som = criarSom();
const volume = document.querySelector('#volume');
const distancia = document.querySelector('#distancia');
const ligadas = new Map(); // nome -> segundos
const agora = new Set();

volume.value = som.volume();
volume.oninput = () => som.volume(Number(volume.value));
distancia.oninput = () => {
  document.querySelector('#metros').value = `${distancia.value} m`;
};

for (const [nome, { fica }] of Object.entries(SITUACOES)) {
  const botao = document.createElement('button');
  botao.textContent = nome;
  if (fica) botao.setAttribute('aria-pressed', 'false');
  botao.onclick = () => {
    som.iniciar();
    if (!fica) agora.add(nome);
    else if (!ligadas.delete(nome)) ligadas.set(nome, 0);
    if (fica) botao.setAttribute('aria-pressed', String(ligadas.has(nome)));
  };
  document.querySelector('#botoes').append(botao);
}

let antes = performance.now();
function quadro(t) {
  const dt = Math.min(0.1, (t - antes) / 1000);
  antes = t;
  const d = Number(distancia.value);
  const v = visaoFalsa(d);
  for (const [nome, s] of ligadas) {
    SITUACOES[nome].fica(v, d, s);
    ligadas.set(nome, s + dt);
  }
  for (const nome of agora) SITUACOES[nome].uma?.(v);
  agora.clear();
  som.atualizar(dt, v);
  requestAnimationFrame(quadro);
}
requestAnimationFrame(quadro);
