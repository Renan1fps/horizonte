// Fotos e medidas das câmeras fixas, na build de produção e com 4 jogadores.
//
//   node ferramentas/fotos.js <pasta> [cenas] [--medir] [--tecnicas] [--filme] [--sem-balanco] [--baixa | --media]
//
// cenas: nomes separados por vírgula, com o minuto opcional: F1@2.5,F1@25,cristal. Sem nada, F1 a F6 no
// começo e perto do fim. F1@30+4 é 4 s depois da Maré, já no voo do fim. --medir mede chamadas, triângulos e tempo de quadro, uma câmera por vez e com
// pausa; --tecnicas mede também sem cada técnica; --filme grava 15 s de cada câmera, do minuto pedido até a
// Maré, e o voo do fim; --sem-balanco é a tecla B desligada. Usa o Chrome já instalado, numa janela invisível, e para se a placa passar de 80 °C.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import WebSocket from 'ws';
import { CONFIG } from '../shared/config.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORTA = Number(process.env.PORTA_FOTOS ?? 47390);
const PORTA_DO_CHROME = PORTA + 1;
const TEMPERATURA_MAXIMA = 80;
const PAUSA_MS = 2500;
const MEDIR_SEG = 3;
const PADRAO = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'].flatMap((f) => [`${f}@${CONFIG.mareMin / 12}`, `${f}@${CONFIG.mareMin * 5 / 6}`]);

const espera = (ms) => new Promise((pronto) => setTimeout(pronto, ms));

/** Roda dentro do navegador. É texto porque só existe aqui, fora do jogo. */
const PAGINA = /* js */ `
import { WebGLRenderer } from 'three';
import { criarCena } from '/client/cena.js';
import { carregarImagens } from '/client/imagens.js';
import { criarEntidades } from '/client/entidades.js';
import { criarHud } from '/client/hud.js';
import { criarRitmo } from '/client/ritmo.js';
import { CONFIG } from '/shared/config.js';
import { altura, centroDaTrilha } from '/shared/terreno.js';
import { AR } from '/client/shaders/atmosfera.js';
import { quantoEngoliu, voar } from '/client/voo.js';

const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
document.querySelector('#cena').append(renderer.domElement);
const cena = criarCena({ renderer, imagens: await carregarImagens() });
const { scene, camera } = cena;
const hud = criarHud({ raiz: document.querySelector('#hud') });
camera.aspect = innerWidth / innerHeight;
camera.updateProjectionMatrix();
camera.rotation.order = 'YXZ';

const T = (z, dx = 0) => centroDaTrilha(z) + dx;
const { nucleo } = CONFIG;
const bicho = (estado, z, dx, rotY, v = 0) => ({ estado, z, x: T(z, dx), rotY, v });
const naMata = (m, rotX = -0.01) => ({ z: 220, rotX, m });
const olharPara = (x, z, alvo) => Math.atan2(x - alvo.x, z - alvo.z);
const CENAS = {
  F1: { z: 50, dx: 2, rotX: -0.13 },
  // O pior caso dos bichos: todos os corpos que cabem na partida e os sifões vivos de quatro pessoas, perto e na vista.
  'F1-bichos': { z: 50, dx: 2, rotX: -0.13, m: bicho('cacar', 70, 4, 0.1, 6.5), bichos: true },
  'F1-todos': { z: 50, dx: 2, rotX: -0.13, m: bicho('cacar', 70, 4, 0.1, 6.5), bichos: true, amigos: true, eu: { arma: 'matraca', municao: 50 } },
  // O mesmo, com os bichos já sem chão, como o servidor manda no último minuto.
  'F1-solto': { z: 50, dx: 2, rotX: -0.13, m: bicho('atordoada', 64, 3, 0.1, 0), bichos: true, amigos: true, solto: 1, eu: { arma: 'matraca', municao: 50 } },
  'pedras-beira': { z: 55.3, x: 21.2, rotX: -0.75 },
  'pedras-beira-2': { z: 55.4, x: -9.1, rotX: -0.75 },
  'cabana-frente': { z: 203.4, x: 0.4, rotX: -0.02, olhar: { x: 7, z: 205 } },
  'cabana-lado': { z: 199.5, x: 2.2, rotX: 0.02, olhar: { x: 7, z: 205 } },
  'cabana-dentro': { z: 205.2, x: 8, rotX: -0.02, olhar: { x: 0, z: 204 } },
  'cabana-fundo': { z: 205, x: 4.6, rotX: 0.1, olhar: { x: 9, z: 205.6 } },
  'cabana-longe': { z: 180, rotX: -0.02 },
  'cabana-crista': { z: 36, x: 9, rotX: -0.02, olhar: { x: 18, z: 42 } },
  'casco-frente': { z: 404, x: 4, rotX: -0.02, olhar: { x: -3, z: 406 } },
  'casco-dentro': { z: 406, x: -4, rotX: -0.02, olhar: { x: 4, z: 404 } },
  // [de quem, à frente, para a direita, tipo, acima do chão]
  marcas: { z: 220, rotX: -0.08, m: bicho('vagar', 246, 3, 0.7), amigos: true, marcas: [['eu', 6, 1.6, 'chao', 0.3], ['b', 11, -3, 'chao', 0.3], ['c', 26, -3, 'maquina', 3.4], ['d', 34, 5, 'batedor', 13]] },
  F2: { z: 125, rotX: -0.03 },
  // Os três modelos do sifão, do inteiro à silhueta, em volta da distância em que cada um entra.
  'sifoes-longe': { z: 220, rotX: -0.05, fila: [6, 12, 17, 24, 27, 32, 40] },
  // [à frente, para a direita, acima da câmera, rotY, estado, segundos depois de morto]
  'batedor-perto': { semArma: true, z: 50, dx: 2, rotX: 0.12, batedores: [[3.1, 0.1, 0.6, 0.75, 'rondar']] },
  'batedor-avisa': { semArma: true, z: 50, dx: 2, rotX: 0.2, batedores: [[3.4, 0, 1.2, 0.35, 'avisar']] },
  'batedor-costas': { semArma: true, z: 50, dx: 2, rotX: 0.05, batedores: [[4, 0, 0.1, 2.5, 'rondar']] },
  'batedor-longe': { z: 50, dx: 2, rotX: 0.05, batedores: [[42, 12, 14, 0.9, 'rondar'], [70, -20, 22, -1.2, 'rondar'], [30, -9, 9, 0.4, 'avisar']] },
  'batedor-mata': { z: 220, rotX: 0.12, batedores: [[16, 1.5, 4.5, 0.5, 'avisar']] },
  'batedor-familia': { semArma: true, z: 220, rotX: 0.04, m: bicho('vagar', 227.5, 2.6, 0.7), fila: [5], batedores: [[6, -0.3, 1.4, 0.5, 'rondar']] },
  'batedor-ceu': { z: 146.8, x: -5.3, rotX: 0.72, olhar: { x: -5.3, z: 159 }, batedores: [[12, 0, 11, 0, 'avisar']] },
  'batedor-encara': { semArma: true, z: 50, dx: 2, rotX: 0.2, batedores: [[3.4, 0, 1.2, 0.35, 'rondar', true]] },
  'batedor-cai': { semArma: true, z: 50, dx: 2, rotX: 0.05, batedores: [[8, 0.5, 6, 0.6, 'avisar']], morto: 0.75 },
  'batedor-morto': { semArma: true, z: 220, rotX: -0.3, batedores: [[4, 0, 4, 0.8, 'avisar']], morto: 1.5 },
  F3: { z: 220, rotX: 0.02 },
  F4: { z: 285, x: 9, rotX: -0.05 },
  F5: { z: 450, dx: -8, rotX: 0.03, olhar: nucleo },
  N1: { z: 515, dx: 0, rotX: 0.04, olhar: CONFIG.nucleo },
  N2: { z: 529, dx: 0, rotX: 0.1, olhar: CONFIG.nucleo },
  N3: { z: 536, dx: 7, rotX: 0.12, olhar: { x: 1, z: 551 } },
  F6: naMata(bicho('escutar', 245, 1, 0.5)),
  'F6-vagar': naMata(bicho('vagar', 245, 1, 1.1, 1.5)),
  'F6-investigar': naMata(bicho('investigar', 245, 1, 0.5, 3)),
  'F6-cacar': naMata(bicho('cacar', 245, 1, 0.12, 6.5)),
  'F6-vigiar': naMata(bicho('vigiar', 245, 1, 0.8)),
  'F6-atordoada': naMata(bicho('atordoada', 245, 1, 1)),
  'maquina-40m': naMata(bicho('cacar', 260, 2, 0.1, 6.5)),
  'maquina-fundo': { z: 450, dx: -8, rotX: 0.03, olhar: nucleo, m: bicho('cacar', 489, 8, 0.4, 6.5) },
  'maquina-40m-escutar': naMata(bicho('escutar', 260, 2, 0.4)),
  'maquina-perto': naMata(bicho('cacar', 227, 0.6, 0.25, 6.5), 0.05),
  'maquina-lado': naMata(bicho('cacar', 230, 0, 1.45, 6.5)),
  nave: { z: 27, x: 5, rotY: 0.4, rotX: 0.08, motor: 42, hud: true },
  'nave-rampa': { z: 22.3, x: 0.3, rotY: 0, rotX: 0.05, motor: 40, hud: true, acao: 'Entrar na nave' },
  'nave-dentro': { z: 15, x: 0, rotX: -0.05, motor: 33, hud: true, naNave: true },
  'nave-amigos': { z: 15, x: 0, rotX: -0.12, motor: 9, hud: true, naNave: true, amigos: true },
  perigo: { z: 220, rotX: 0.02, hud: true, amigos: true, eu: { ar: 14, fator: 4 }, ritmo: 8, m: bicho('cacar', 232, 0.5, 0.12, 6.5) },
  caido: { z: 220, rotX: 0.02, hud: true, amigos: true, eu: { estado: 'caido', restaSeg: 38 }, ritmo: 8 },
  'nave-subindo': { z: 15, x: 0, rotX: -0.4, naNave: true, subiu: 45 },
  tiro: { ...naMata(bicho('investigar', 238, 0.5, 0.2, 3)), evento: ['tiro', 0.03] },
  acerto: { ...naMata(bicho('investigar', 232, 0.5, 0.2, 3)), evento: ['acerto', 0.1] },
  atordoada: { ...naMata(bicho('atordoada', 230, 0.5, 0.4)), evento: ['atordoada', 0.15] },
  'bote-arma': { ...naMata(bicho('cacar', 222, 0, 0.05, 0), 0.2), evento: ['caiu', 0.26] },
  'bote-bate': { ...naMata(bicho('cacar', 222, 0, 0.05, 0), 0.2), evento: ['caiu', 0.42] },
  amigos: { z: 220, rotX: -0.05, amigos: true },
  arma: { z: 220, rotX: 0.02, arma: true },
  ...Object.fromEntries(['lancadora', 'matraca', 'agulha'].flatMap((arma) => {
    const pecas = ['pente', 'silenciador', 'mira'];
    const dele = { arma, municao: 6, pecas };
    return [['pecas-' + arma + '', { z: 220, rotX: 0.02, arma: true, eu: dele }], ['pecas-' + arma + '-mao', { z: 220, rotX: 0.02, eu: dele }], ['pecas-' + arma + '-mira', { z: 220, rotX: 0.02, eu: dele, mirando: true }],
      ['pecas-' + arma + '-amigos', { z: 220, rotX: -0.05, semArma: true, amigos: true, dosAmigos: dele }]];
  })),
  guincho: { z: 282, x: 8.5, rotX: 0.02, olhar: { x: 12, z: 290 } },
  copas: { z: 226, rotX: 0.5 },
  ...Object.fromEntries([['mata', 220, 0], ['crista', 50, 2], ['fundo', 450, -8]].flatMap(([onde, z, dx]) => [
    ['tempestade-' + onde, { z, dx, rotX: 0.02, surpresa: { tipo: 'tempestade', fase: 'agora', restaSeg: 40 } }],
    ['ninho-' + onde, { z, dx, rotX: -0.12, ninhoEm: [13, 1], itens: [['cristal', 12.4, 0.4], ['cristal', 13.6, 1.8], ['capsula', 13, 1]] }],
    ['ninho-perto-' + onde, { z, dx, rotX: -0.3, semArma: true, ninhoEm: [6.5, 0] }],
    ['destroco-perto-' + onde, { z, dx, rotX: -0.4, semArma: true, alvosEm: [[7, -2.6, 0.9]], bateram: [[4, 0.8, 0.8]] }],
    ['ninho-longe-' + onde, { z, dx, rotX: -0.02, ninhoEm: [42, 2] }],
    ['destrocos-' + onde, { z, dx, rotX: 0.04, alvosEm: [[9, 2.5, 2.6], [15, -3, 1.2], [22, 1, 0.35]], bateram: [[7, -2.5, 1], [12, 5.5, 0.12]] }],
  ])),
  'tempestade-todos': { z: 50, dx: 2, rotX: -0.13, m: bicho('cacar', 70, 4, 0.1, 6.5), bichos: true, amigos: true, dosAmigos: { pecas: ['pente', 'silenciador', 'mira'] }, eu: { arma: 'matraca', municao: 50, pecas: ['pente', 'silenciador', 'mira'] }, surpresa: { tipo: 'tempestade', fase: 'agora', restaSeg: 40 } },
  'tempestade-perigo': { z: 220, rotX: 0.02, hud: true, amigos: true, m: bicho('cacar', 236, 0.5, 0.12, 6.5), surpresa: { tipo: 'tempestade', fase: 'agora', restaSeg: 40 } },
  ceu: { z: 50, dx: 2, rotX: 0.24 },
  'ceu-fundo': { z: 450, dx: -8, rotX: 0.32, olhar: nucleo },
  giro: { ...naMata(bicho('cacar', 230, -4, 1.45, 6.5)), gira: 0.012 },
  'corre-parado': { ...naMata(bicho('cacar', 230, -4, 1.45, 6.5)), gira: 1e-6 },
  tronco: { z: 220, rotX: 0.05, olhar: { x: T(220) + 9, z: 224 } },
  cristal: { z: 450, dx: -8, rotX: -0.02, itens: [['cristal', 1.4, 0.3], ['cristal', 12, 3], ['cristal', 25, -5]], alvo: 0, hud: true },
  'cristal-perto': { z: 450, dx: -8, rotX: -0.5, itens: [['cristal', 2, 0.2]] },
  'cristal-longe': { z: 450, dx: -8, rotX: -0.02, itens: [['cristal', 15, 2], ['cristal', 30, -4], ['cristal', 42, 6]] },
  objetos: { z: 220, rotX: -0.42, itens: [['sucata', 3, -1.4], ['cristal', 3.4, -0.4], ['sucata', 3, 0.6], ['capsula', 3.2, 1.6]] },
  'objetos-longe': { z: 220, rotX: -0.05, itens: [['sucata', 9, -2], ['capsula', 12, 1.5], ['sucata', 18, 2.5], ['capsula', 22, -1]] },
};

const amigo = (id, cor, z, dx) => ({
  id, nome: ['Rui', 'Lia', 'Téo', 'Bia'][cor], cor, aparencia: { corpo: cor, capacete: cor + 1, cor: cor * 2, detalhe: cor }, x: T(z, dx), z, rotY: 0.4, rotX: 0, postura: 'pe',
  camada: 'Mata', ritmo: 1, fator: 1, ar: 80, estado: 'ativo', restaSeg: 0, mochila: [], espacos: 6,
  municao: 6, iscas: 2, nucleo: false, noGuincho: false, alvo: null, progresso: 0,
});

// Com \`gira\`, a câmera gira a cada quadro e a máquina corre: mostra o rastro e o custo do movimento.
let gira = 0;
const desenhar = () => {
  if (gira) {
    camera.rotation.y += gira;
    visao.estado.maquina.x -= 0.11;
    entidades.atualizar(1 / 60, visao);
  }
  desenharQuadro();
};
let semArma = false;
const desenharQuadro = () => {
  if (semArma) scene.getObjectByName('arma').visible = false;
  return cena.desenhar ? cena.desenhar(1 / 60) : renderer.render(scene, camera);
};

const SIFOES_VIVOS = 14;
let entidades = null;
let visao = null;
let versao = 0;

// O fim, depois da Maré: a câmera voa como no jogo.
let deOnde = null;
const cairNele = (dt) => {
  const { estado, camera: vista } = visao;
  estado.colapsoRestaSeg = Math.max(0, (estado.colapsoRestaSeg ?? CONFIG.colapsoSeg) - dt);
  deOnde ??= { x: camera.position.x, y: camera.position.y, z: camera.position.z, rotX: camera.rotation.x, rotY: camera.rotation.y, fov: camera.fov };
  const v = voar(deOnde, AR.uBuraco.value, quantoEngoliu(estado), localStorage.getItem('horizonte.balanco') === '0');
  camera.position.set(v.x, v.y, v.z);
  AR.uVoo.value.set(v.x - deOnde.x, v.y - deOnde.y, v.z - deOnde.z);
  camera.rotation.set(v.rotX, v.rotY, v.rotZ);
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  Object.assign(vista, { x: v.x, y: v.y, z: v.z, rotX: v.rotX, rotY: v.rotY, rotZ: v.rotZ });
};

window.montar = (nome, min, comAmigos, caindoSeg = 0) => {
  const s = CENAS[nome];
  deOnde = null;
  semArma = Boolean(s.semArma);
  camera.fov = 70;
  const z = s.z;
  const x = s.x ?? T(z, s.dx ?? 0);
  const rotY = s.rotY ?? (s.olhar ? olharPara(x, z, s.olhar) : Math.PI);
  const olho = s.naNave ? 5.7 + (s.subiu ?? 0) : 1.65;
  camera.position.set(x, altura(z) + olho, s.naNave ? z + 0.7 : z);
  camera.rotation.set(s.rotX, rotY, 0);
  const camada = CONFIG.camadas.findLast(({ zMin }) => z >= zMin);
  const eu = { ...amigo('eu', 0, z, 0), x, rotY, rotX: s.rotX, camada: camada.nome, ritmo: camada.ritmo, naNave: Boolean(s.naNave) };
  Object.assign(eu, s.eu);
  if (s.acao) Object.assign(eu, { alvo: { tipo: 'embarcar', id: 'nave', texto: s.acao }, progresso: 0.3 });
  // Os itens ficam medidos da câmera: à frente e para a direita.
  const coisas = (s.itens ?? []).map(([tipo, frente, lado], i) => ({ id: 'i' + i, tipo, x: x - lado, z: z + frente }));
  if (s.alvo !== undefined) {
    const item = coisas[s.alvo];
    eu.alvo = { tipo: 'coletar', id: item.id, texto: 'Coletar ' + item.tipo };
    eu.progresso = 0.4;
  }
  const outros = s.amigos
    ? [{ ...amigo('b', 1, z + 3, -1.1), rotY: 2.2 }, { ...amigo('c', 2, z + 4, 0.9), rotY: 0.5 }, { ...amigo('d', 3, z + 9, -0.5), rotY: 1.4 }]
    : comAmigos ? [amigo('b', 1, z + 8, -2), amigo('c', 2, z + 12, 2), amigo('d', 3, z + 16, -1)] : [];
  if (s.naNave) for (const o of outros) o.naNave = true;
  if (s.dosAmigos) for (const o of outros) Object.assign(o, s.dosAmigos);
  const m = s.m ?? { x: 0, z: 0, rotY: 0, estado: 'vagar', v: 0 };
  const longe = m.z === 0 ? CONFIG.vale.zMax : Math.hypot(m.x - x, m.z - z);
  const naFrente = (i, quantos, perto, passo) => ({
    x: x + (((i * 5) % quantos) / (quantos - 1) - 0.5) * (perto + i * passo) * 1.1, z: z + perto + i * passo, rotY: i * 1.7,
  });
  const corpos = s.bichos ? Array.from({ length: CONFIG.corposMax }, (_, i) => (
    { id: 'c' + versao + '-' + i, tipo: i % 4 === 3 ? 'maquina' : 'sifao', em: -99, ...naFrente(i, CONFIG.corposMax, 5, 1) })) : [];
  const sifoes = s.bichos ? Array.from({ length: SIFOES_VIVOS }, (_, i) => (
    { id: 's' + i, estado: s.solto ? 'ferido' : i === 1 ? 'sugar' : 'vagar', solto: s.solto, ergue: (s.solto ?? 0) * (2 + i % 3), cheio: 0.5, alvo: 'eu', ...naFrente(i, SIFOES_VIVOS, 6, 2) }))
    : (s.fila ?? []).map((d, i) => ({ id: 's' + i, estado: 'vagar', x: x + (i % 2 ? 1 : -1) * d * 0.12 * (1 + i % 3), z: z + d, rotY: 0.6 + i }));
  const voando = [...(s.batedores ?? []), ...(s.bichos ? [[26, 6, 9, 0.4, 'avisar'], [40, -12, 13, 2, 'rondar']] : [])]
    .map(([frente, lado, acima, rumo, estado, parado], i) => ({ parado, id: 'v' + i, x: x - lado, y: camera.position.y + acima, z: z + frente, rotY: rumo, estado, quem: 'eu' }));
  const morrem = s.morto === undefined ? [] : voando;
  visao = {
    meuId: 'eu', eu, eventos: [], distMaquina: longe,
    naveSubiu: s.subiu ?? 0, mirando: Boolean(s.mirando),
    camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z, rotY, rotX: s.rotX },
    mundo: {
      versao: ++versao, recargasDaNave: 2, corpos,
      municoes: s.bichos ? Array.from({ length: Math.max(...CONFIG.municoes.pontos) }, (_, i) => ({ id: 'm' + versao + '-' + i, ...naFrente(i, 17, 4, 2) })) : [],
      itens: coisas.filter(({ tipo }) => tipo !== 'capsula'), capsulas: coisas.filter(({ tipo }) => tipo === 'capsula'),
    },
    estado: {
      seq: 0, tSeg: 0, planetaMin: min, ritmo: s.ritmo ?? camada.ritmo, motorRestaSeg: s.motor ?? null, jogadores: [eu, ...outros], iscas: [],
      maquina: { x: m.x, z: m.z, rotY: m.rotY, estado: m.estado, solto: s.solto, ergue: (s.solto ?? 0) * 2.5 }, sifoes, batedores: voando,
      guincho: { pos: 0, operador: null, passageiros: [] },
      nucleo: { x: nucleo.x, z: nucleo.z, ativo: false, portador: null },
      surpresa: s.surpresa ?? (s.ninhoEm ? { tipo: 'ninho', fase: 'agora', restaSeg: null, x: x - s.ninhoEm[1], z: z + s.ninhoEm[0], sifoes: [] } : null),
      marcas: (s.marcas ?? []).map(([quem, frente, lado, tipo, acima]) => ({ quem, tipo, alvo: tipo, x: x - lado, y: altura(z + frente) + acima, z: z + frente, restaSeg: 6 })),
    },
  };
  entidades?.destruir();
  entidades = criarEntidades({ scene });
  AR.uTempestade.value = 0;
  const alvos = (seg) => (s.alvosEm ?? []).map(([frente, lado, resta], i) => ({ id: 'd' + i, x: x - lado, z: z + frente, restaSeg: resta + seg }));
  if (s.ninhoEm) entidades.atualizar(7, visao); // já crescido
  // A luz chega aos poucos e a máquina precisa andar para pôr os pés: adianta 3 s.
  for (let i = 90; i >= 0; i--) {
    const volta = (m.v * i) / 60;
    visao.estado.maquina.x = m.x + Math.sin(m.rotY) * volta;
    visao.estado.maquina.z = m.z + Math.cos(m.rotY) * volta;
    // Quem ronda chega voando: parado no ar, estaria encarando alguém.
    visao.estado.batedores = visao.estado.batedores.map((b, k) => (b.estado === 'rondar' && !b.parado
      ? { ...b, x: voando[k].x + Math.sin(b.rotY) * 0.06 * i, z: voando[k].z + Math.cos(b.rotY) * 0.06 * i } : b));
    const [oQue, haSeg] = s.evento ?? [];
    const alvo = oQue === 'tiro' || oQue === 'caiu' ? { x, z } : visao.estado.maquina;
    visao.eventos = oQue && i === Math.round(haSeg * 60)
      ? [{ nome: oQue, autor: 'eu', x: alvo.x, z: alvo.z, dados: { rotY, rotX: s.rotX, motivo: 'maquina' } }] : [];
    if (s.alvosEm) {
      visao.estado.surpresa = { tipo: 'destrocos', fase: 'agora', restaSeg: 9, alvos: alvos(i / 60).filter(({ restaSeg }) => restaSeg <= 3.5) };
      for (const [frente, lado, seg] of s.bateram) if (i === Math.round(seg * 60)) visao.eventos.push({ nome: 'destrocoCaiu', x: x - lado, z: z + frente, dados: { id: 'b' + frente } });
    }
    cena.atualizar(1 / 30, visao);
    entidades.atualizar(1 / 60, visao);
    if (morrem.length && i === Math.round(s.morto * 60)) {
      visao.estado.batedores = [];
      visao.mundo.corpos = morrem.map((b) => ({ ...b, tipo: 'batedor', em: 0, caiDe: 8 }));
      visao.eventos = morrem.map((b) => ({ nome: 'monstroMorreu', autor: 'eu', x: b.x, z: b.z, dados: { tipo: 'batedor', id: b.id } }));
    }
  }
  document.querySelector('#hud').hidden = !s.hud;
  camera.zoom = s.arma ? 2.1 : 1;
  camera.setViewOffset(innerWidth, innerHeight, s.arma ? innerWidth * 0.22 : 0, s.arma ? innerHeight * 0.24 : 0, innerWidth, innerHeight);
  if (!s.arma) camera.clearViewOffset();
  camera.updateProjectionMatrix();
  hud.atualizar(0.016, visao);
  cena.cortar?.();
  for (let t = 0; t < caindoSeg; t += 1 / 30) {
    cairNele(1 / 30);
    cena.atualizar(1 / 30, visao);
    entidades.atualizar(1 / 30, visao);
  }
  gira = s.gira ?? 0;
  if (gira) camera.rotation.y -= gira * 40;
  for (let i = 0; i < (cena.desenhar ? 40 : 1); i++) desenhar(); // o antisserrilhado junta vários quadros
};

/** Chamadas com sombra; triângulos só da câmera, sem o passe de sombra. */
window.contar = () => {
  const { info } = renderer;
  info.autoReset = false;
  const contando = (sombra) => {
    renderer.shadowMap.autoUpdate = sombra;
    info.reset();
    desenhar();
    return { ...info.render };
  };
  const chamadas = contando(true).calls;
  const triangulos = contando(false).triangles;
  renderer.shadowMap.autoUpdate = info.autoReset = true;
  return { chamadas, triangulos };
};

const meio = (lista, parte) => lista.toSorted((a, b) => a - b)[Math.min(lista.length - 1, Math.floor(lista.length * parte))];

/**
 * Tempo entre quadros do navegador, com o mesmo ritmo do jogo, e o custo de cada um: CPU é o trabalho de
 * JavaScript; "total" espera a placa terminar, lendo um ponto da tela.
 */
window.medir = (seg, vezes = 1) => new Promise((pronto) => {
  const gl = renderer.getContext();
  const ponto = new Uint8Array(4);
  const cpu = [];
  const total = [];
  const placa = [];
  const relogio = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const perguntas = [];
  const entre = [];
  let antes = null;
  const naHora = criarRitmo(60);
  const fim = performance.now() + seg * 1000;
  let aquecer = vezes > 1 ? 20 : 70;
  const quadro = (agora) => {
    if (agora >= fim) {
      pronto({
        quadros: entre.length, entreMeio: meio(entre, 0.5), entreP95: meio(entre, 0.95),
        cpuMedia: cpu.reduce((a, b) => a + b, 0) / cpu.length, totalMeio: meio(total, 0.5), totalP95: meio(total, 0.95),
        placaMeio: meio(placa, 0.5) ?? null, placaP95: meio(placa, 0.95) ?? null,
      });
      return;
    }
    requestAnimationFrame(quadro);
    if (!naHora(agora)) return;
    const a = performance.now();
    cena.atualizar(1 / 60, visao);
    entidades.atualizar(1 / 60, visao);
    const pergunta = relogio && gl.createQuery();
    if (pergunta) gl.beginQuery(relogio.TIME_ELAPSED_EXT, pergunta);
    for (let i = 0; i < vezes; i++) desenhar();
    if (pergunta) {
      gl.endQuery(relogio.TIME_ELAPSED_EXT);
      perguntas.push(pergunta);
    }
    const b = performance.now();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, ponto);
    const c = performance.now();
    while (perguntas.length && gl.getQueryParameter(perguntas[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = perguntas.shift();
      if (aquecer <= 0 && !gl.getParameter(relogio.GPU_DISJOINT_EXT)) placa.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / vezes);
      gl.deleteQuery(q);
    }
    if (aquecer-- > 0) { antes = agora; return; }
    cpu.push(b - a);
    total.push(c - a);
    entre.push(agora - antes);
    antes = agora;
  };
  requestAnimationFrame(quadro);
});

/** Grava a cena enquanto o tempo do planeta corre de \`de\` até \`ate\`. @returns {Promise<string>} data URL */
window.filmar = (seg, de, ate, caindoSeg = 0) => new Promise((pronto) => {
  const tipo = ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=vp9'].find((t) => MediaRecorder.isTypeSupported(t));
  const gravador = new MediaRecorder(renderer.domElement.captureStream(30), { mimeType: tipo, videoBitsPerSecond: 9e6 });
  const partes = [];
  gravador.ondataavailable = ({ data }) => partes.push(data);
  gravador.onstop = () => {
    const leitor = new FileReader();
    leitor.onload = () => pronto(leitor.result);
    leitor.readAsDataURL(new Blob(partes, { type: tipo.split(';')[0] }));
  };
  const naHora = criarRitmo(30);
  const comeco = performance.now();
  const quadro = (agora) => {
    const t = Math.max(0, agora - comeco) / 1000 / seg;
    if (t >= 1 + caindoSeg / seg) { gravador.stop(); return; }
    requestAnimationFrame(quadro);
    if (!naHora(agora)) return;
    visao.estado.planetaMin = Math.min(ate, de + (ate - de) * t);
    if (t > 1) cairNele(1 / 30);
    cena.atualizar(1 / 30, visao);
    entidades.atualizar(1 / 30, visao);
    desenhar();
  };
  gravador.start();
  requestAnimationFrame(quadro);
});

window.qualidade = (nivel, opcoes) => cena.qualidade(nivel, opcoes);
window.tecnicas = (quais) => cena.tecnicas?.(quais);
window.placa = () => {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'desconhecida';
};
window.pronto = true;
`;

const HTML = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/fotos.css">
<style>body{margin:0;overflow:hidden;background:#000}#cena{position:fixed;inset:0}#hud{position:fixed;inset:0}</style>
<div id="cena"></div><div id="hud"></div><script type="module" src="/fotos.js"></script>`;

/** @returns {number|null} °C, ou null sem placa da NVIDIA */
export function temperaturaDaPlaca() {
  try {
    return Number(execFileSync('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader,nounits']).toString());
  } catch {
    return null;
  }
}

async function compilar() {
  const ENTRADA = 'virtual:fotos';
  const saida = await build({
    configFile: false, root: RAIZ, logLevel: 'error',
    plugins: [{
      name: 'pagina-de-fotos',
      resolveId: (id) => {
        if (id === ENTRADA) return `\0${ENTRADA}`;
        return /^\/(client|shared)\//.test(id) ? join(RAIZ, id) : null;
      },
      load: (id) => (id === `\0${ENTRADA}` ? PAGINA : null),
    }],
    build: { write: false, rollupOptions: { input: ENTRADA, output: { entryFileNames: 'fotos.js', assetFileNames: ({ names }) => (names[0]?.endsWith('.css') ? 'fotos.css' : '[name].[ext]') } } },
  });
  const arquivos = new Map((Array.isArray(saida) ? saida[0] : saida).output.map((o) => [`/${o.fileName}`, o.code ?? o.source]));
  arquivos.set('/', HTML);
  return arquivos;
}

function servir(arquivos) {
  const tipos = { js: 'text/javascript', css: 'text/css', webp: 'image/webp' };
  const servidor = createServer((req, res) => {
    const corpo = arquivos.get(req.url);
    res.writeHead(corpo === undefined ? 404 : 200, { 'content-type': `${tipos[req.url.split('.').pop()] ?? 'text/html'}; charset=utf-8` });
    res.end(corpo);
  });
  return new Promise((pronto) => servidor.listen(PORTA, '127.0.0.1', () => pronto(servidor)));
}

/** Uma aba do Chrome sem janela, comandada pelo protocolo de depuração. */
async function abrirChrome() {
  const perfil = await mkdtemp(join(tmpdir(), 'horizonte-fotos-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--use-angle=d3d11', '--no-first-run', '--mute-audio', '--hide-scrollbars', '--window-size=1920,1080',
    `--remote-debugging-port=${PORTA_DO_CHROME}`, `--user-data-dir=${perfil}`, 'about:blank',
  ]);
  const saiu = new Promise((pronto) => chrome.once('exit', pronto));
  let alvo = null;
  for (let i = 0; i < 60 && !alvo; i++) {
    await espera(200);
    alvo = await fetch(`http://127.0.0.1:${PORTA_DO_CHROME}/json`).then((r) => r.json())
      .then((abas) => abas.find(({ type }) => type === 'page')).catch(() => null);
  }
  if (!alvo) {
    chrome.kill();
    throw new Error('O Chrome não abriu');
  }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl, { maxPayload: 2 ** 28 });
  await new Promise((pronto) => ws.once('open', pronto));
  const esperando = new Map();
  const avisos = new Set();
  let id = 0;
  ws.on('message', (dados) => {
    const { id: qual, result, error, method, params } = JSON.parse(dados);
    if (qual) {
      const { pronto, falhou } = esperando.get(qual);
      esperando.delete(qual);
      if (error) falhou(new Error(error.message));
      else pronto(result);
    } else if (method === 'Runtime.exceptionThrown') avisos.add(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    else if (method === 'Runtime.consoleAPICalled' && params.type !== 'log') avisos.add(params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1500));
  });
  const comando = (method, params = {}) => new Promise((pronto, falhou) => {
    esperando.set(++id, { pronto, falhou });
    ws.send(JSON.stringify({ id, method, params }));
  });
  async function rodar(expression) {
    const { result, exceptionDetails } = await comando('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  await comando('Runtime.enable');
  await comando('Page.enable');
  await comando('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  return {
    comando, rodar, avisos,
    async fechar() {
      ws.close();
      chrome.kill();
      await saiu;
      await espera(500);
      await rm(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
    },
  };
}

async function fotografar(pasta, cenas, { medir, nivel, tecnicas, filme, semBalanco }) {
  await mkdir(pasta, { recursive: true });
  const servidor = await servir(await compilar());
  const chrome = await abrirChrome();
  const medidas = [];
  const sufixo = nivel === 'alta' ? '' : `-${nivel}`;
  let maxima = 0;
  const conferirCalor = () => {
    const graus = temperaturaDaPlaca();
    if (graus === null) return;
    maxima = Math.max(maxima, graus);
    if (graus > TEMPERATURA_MAXIMA) throw new Error(`Parei: a placa chegou a ${graus} °C`);
  };
  try {
    await chrome.comando('Page.navigate', { url: `http://127.0.0.1:${PORTA}/` });
    for (let i = 0; i < 100 && !(await chrome.rodar('window.pronto === true')); i++) await espera(200);
    console.log('placa:', await chrome.rodar('placa()'));
    await chrome.rodar(`qualidade('${nivel}')`);
    if (semBalanco) await chrome.rodar("localStorage.setItem('horizonte.balanco', '0')");
    for (const pedido of cenas) {
      conferirCalor();
      const [nome, quando = String(CONFIG.mareMin / 2)] = pedido.split('@');
      const [min, caindo = 0] = quando.split('+');
      const arquivo = `${nome}-min${min.padStart(2, '0')}${caindo ? `-queda${caindo}` : ''}${sufixo}`;
      await chrome.rodar(`montar('${nome}', ${Number(min)}, false, ${Number(caindo)})`);
      const { data } = await chrome.comando('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(pasta, `${arquivo}.png`), Buffer.from(data, 'base64'));
      if (filme) {
        const url = await chrome.rodar(`filmar(15, ${Number(min)}, ${CONFIG.mareMin}, ${CONFIG.colapsoSeg + 0.3})`);
        await writeFile(join(pasta, `${arquivo}.${url.startsWith('data:video/mp4') ? 'mp4' : 'webm'}`), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
        await espera(PAUSA_MS);
      }
      if (medir) {
        await chrome.rodar(`montar('${nome}', ${Number(min)}, true, ${Number(caindo)})`);
        const medida = { cena: arquivo, ...await chrome.rodar('contar()'), ...await chrome.rodar(`medir(${MEDIR_SEG})`) };
        medidas.push(medida);
        conferirCalor();
        await espera(PAUSA_MS);
      }
      if (tecnicas) {
        // Com pouco trabalho a placa baixa o ritmo, e o custo de uma técnica some no erro. Seis desenhos por
        // quadro a mantêm no ritmo cheio; o tempo já sai dividido por seis.
        // Cada técnica desligada sozinha, com o resto ligado. A primeira linha é tudo ligado.
        const QUAIS = ['tudo ligado', 'sombra', 'oclusao, contato, reflexos', 'contato', 'reflexos', 'volume', 'serrilhado', 'desfoque', 'bloom'];
        for (const qual of QUAIS) {
          conferirCalor();
          await chrome.rodar(`qualidade('alta', { desfoque: true }); tecnicas({ ${qual === 'tudo ligado' ? '' : qual.split(', ').map((q) => `${q}: ${q === 'sombra' ? 0 : false}`)} })`);
          medidas.push({ cena: `${arquivo} sem ${qual}`.replace('sem tudo', 'com tudo'), ...await chrome.rodar('contar()'), ...await chrome.rodar('medir(1.6, 6)') });
          await espera(1500);
        }
        await chrome.rodar("qualidade('alta')");
      }
      console.log('pronta:', arquivo);
    }
  } finally {
    await chrome.fechar();
    servidor.close();
    if (medidas.length > 0) {
      const curto = (n) => Math.round(n * 10) / 10;
      console.table(medidas.map(({ cena, chamadas, triangulos, ...t }) => ({
        cena, chamadas, 'triângulos (mil)': Math.round(triangulos / 1000), quadros: t.quadros,
        'entre quadros (ms)': curto(t.entreMeio), 'p95 (ms)': curto(t.entreP95), 'CPU média (ms)': curto(t.cpuMedia),
        'só a placa (ms)': curto(t.placaMeio), 'só a placa p95 (ms)': curto(t.placaP95), 'CPU + placa (ms)': curto(t.totalMeio), 'CPU + placa p95 (ms)': curto(t.totalP95),
      })));
      await writeFile(join(pasta, `medidas${sufixo}.json`), `${JSON.stringify(medidas, null, 2)}\n`);
    }
    console.log('console da página:', chrome.avisos.size ? [...chrome.avisos].join('\n') : 'limpo');
    console.log('placa, máxima lida:', maxima || 'sem leitura', '°C');
  }
}

/** Um teste de cada vez neste computador: outras sessões leem e criam o mesmo arquivo. */
const TRAVA = process.env.TRAVA_DE_TESTE;
async function comTrava(acao) {
  if (!TRAVA) return acao();
  for (let i = 0; existsSync(TRAVA); i++) {
    if (i === 0) console.log('esperando outro teste terminar');
    if (i > 100) throw new Error(`Outro teste segura ${TRAVA}`);
    await espera(5000);
  }
  writeFileSync(TRAVA, `${process.env.NOME_DO_TESTE ?? 'fotos.js'}\n`, { flag: 'wx' });
  try {
    return await acao();
  } finally {
    unlinkSync(TRAVA);
  }
}

const argumentos = process.argv.slice(2);
if (import.meta.filename === process.argv[1]) {
  const [pasta, cenas] = argumentos.filter((a) => !a.startsWith('--'));
  if (!pasta) {
    console.log('Uso: node ferramentas/fotos.js <pasta> [cenas] [--medir] [--tecnicas] [--filme] [--sem-balanco] [--baixa | --media]');
    process.exit(1);
  }
  await comTrava(() => fotografar(pasta, cenas?.split(',') ?? PADRAO, {
    medir: argumentos.includes('--medir'), tecnicas: argumentos.includes('--tecnicas'),
    filme: argumentos.includes('--filme'), semBalanco: argumentos.includes('--sem-balanco'),
    nivel: ['baixa', 'media'].find((n) => argumentos.includes(`--${n}`)) ?? 'alta',
  }));
}
