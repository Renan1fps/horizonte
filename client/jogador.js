// Câmera, movimento, teclado e mouse da própria pessoa. O movimento é imediato; o servidor só corrige.
// rotY 0 olha para -Z (a nave) e π para +Z (o Fundo), como a câmera do Three.js.
import { CONFIG } from '../shared/config.js';
import { altura, resolverColisao } from '../shared/terreno.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const { velocidade: VELOCIDADE } = CONFIG;

export const RAIO = 0.4;
const ACELERACAO_SEG = 0.05; // constante de tempo: 95% da velocidade em 0,15 s
const FOLEGO_PARA_VOLTAR_A_CORRER = 1; // o mesmo de server/partida.js
const DT_MAXIMO = 0.1;

const OLHOS = { pe: 1.65, correndo: 1.65, agachado: 1.05, caido: 0.45 };
const INCLINACAO_CAIDO = 0.5;
const SUAVIDADE_DOS_OLHOS = 10; // por segundo
const BALANCO = { pe: 0.03, correndo: 0.055, agachado: 0.015 };
const METROS_POR_PASSADA = 1.6;

const ENVIO_SEG = 1 / CONFIG.tickHz;
const CORRECAO_SEG = 0.1;
const CORRECAO_DIRETA = 3;

const OLHAR_MAXIMO = 1.5;
const SALTO_DO_MOUSE = 500; // o navegador às vezes manda um salto falso ao capturar
const SENSIBILIDADE = { chave: 'horizonte.sensibilidade', padrao: 1, min: 0.2, max: 4, rad: 0.0022 };
const CHAVE_DO_BALANCO = 'horizonte.balanco';
const ESPECTADOR = { distancia: 3.2, altura: 2.1 };

const limitar = (v, min, max) => Math.min(Math.max(v, min), max);

/**
 * Um passo do movimento, puro: serve ao jogo e ao teste.
 * @typedef {{x:number, z:number, vx:number, vz:number, folego:number, cansado:boolean,
 *   postura:'pe'|'agachado'|'correndo'}} Movimento
 * @param {Movimento} m
 * @param {{frente:number, lado:number, correr:boolean, agachar:boolean, rotY:number,
 *   semAr:boolean, nucleo:boolean}} entrada  frente e lado de -1 a 1
 * @param {number} dt
 * @returns {Movimento}
 */
export function mover(m, entrada, dt) {
  const { frente, lado, rotY, semAr, nucleo } = entrada;
  const tamanho = Math.hypot(frente, lado);
  const parado = tamanho === 0;

  const correndo = entrada.correr && !parado && !semAr && !nucleo && !m.cansado;
  const postura = correndo ? 'correndo' : entrada.agachar ? 'agachado' : 'pe';
  let velocidade = { pe: VELOCIDADE.andar, correndo: VELOCIDADE.correr, agachado: VELOCIDADE.agachar }[postura];
  if (nucleo) velocidade = Math.min(velocidade, VELOCIDADE.nucleo);
  if (semAr) velocidade = VELOCIDADE.semAr;

  // Normalizar deixa a diagonal na mesma velocidade.
  const seno = Math.sin(rotY);
  const cosseno = Math.cos(rotY);
  const fator = parado ? 0 : velocidade / tamanho;
  const alvoX = (-seno * frente + cosseno * lado) * fator;
  const alvoZ = (-cosseno * frente - seno * lado) * fator;
  const mistura = 1 - Math.exp(-dt / ACELERACAO_SEG);
  let vx = m.vx + (alvoX - m.vx) * mistura;
  let vz = m.vz + (alvoZ - m.vz) * mistura;
  if (parado && Math.hypot(vx, vz) < 0.01) vx = vz = 0;

  const { x, z } = resolverColisao(m.x + vx * dt, m.z + vz * dt, RAIO);
  const folego = correndo
    ? Math.max(0, m.folego - dt)
    : Math.min(CONFIG.folegoSeg, m.folego + (CONFIG.folegoSeg / CONFIG.folegoRecuperaSeg) * dt);
  const cansado = folego === 0 || (m.cansado && folego < FOLEGO_PARA_VOLTAR_A_CORRER);
  return { x, z, vx, vz, folego, cansado, postura };
}

/** @returns {Movimento} */
export function movimentoEm(x, z) {
  return { x, z, vx: 0, vz: 0, folego: CONFIG.folegoSeg, cansado: false, postura: 'pe' };
}

function lerNumero(chave, padrao, min, max) {
  try {
    const n = Number.parseFloat(localStorage.getItem(chave));
    return Number.isFinite(n) ? limitar(n, min, max) : padrao;
  } catch {
    return padrao;
  }
}

function guardar(chave, valor) {
  try {
    localStorage.setItem(chave, String(valor));
  } catch {
    // Sem armazenamento, vale só até fechar a página.
  }
}

/**
 * Lê de `visao.estado` a posição do servidor, para começar, na cabine e como espectador; e de
 * `visao.eu` o ar, o Núcleo e o estado.
 * @param {{camera: import('three').PerspectiveCamera, elemento: HTMLElement,
 *   enviar: (tipo:string, dados?:object) => void}} opcoes
 */
export function criarJogador({ camera, elemento, enviar }) {
  camera.rotation.order = 'YXZ';

  /** @type {Movimento|null} */
  let m = null;
  let rotY = Math.PI;
  let rotX = 0;
  const teclas = new Set();
  let agachado = false;
  let interagindo = false;

  let sensibilidade = lerNumero(SENSIBILIDADE.chave, SENSIBILIDADE.padrao, SENSIBILIDADE.min, SENSIBILIDADE.max);
  let balancoLigado = lerNumero(CHAVE_DO_BALANCO, 1, 0, 1) === 1;

  let envioSeg = 0;
  let desvio = { x: 0, z: 0, resta: 0 }; // o que falta esconder da última correção
  let olhos = OLHOS.pe;
  let inclinacao = 0;
  let passada = 0;
  let forcaDoBalanco = 0;
  let ultimoTiro = -Infinity;
  let relogio = 0;
  let naCabine = false;
  let assistindo = null;
  /** @type {import('../shared/contratos.js').JogadorEstado|null} */
  let eu = null;
  /** @type {string[]} */
  let vivos = [];

  const capturado = () => document.pointerLockElement === elemento;

  function interagir(segurando) {
    if (interagindo === segurando) return;
    interagindo = segurando;
    enviar('interagir', { segurando });
  }

  function soltarTudo() {
    teclas.clear();
    interagir(false);
  }

  function mudarSensibilidade(valor) {
    sensibilidade = limitar(valor, SENSIBILIDADE.min, SENSIBILIDADE.max);
    guardar(SENSIBILIDADE.chave, sensibilidade.toFixed(2));
  }

  function mudarBalanco(ligado) {
    balancoLigado = ligado;
    guardar(CHAVE_DO_BALANCO, ligado ? 1 : 0);
  }

  function trocarAmigo(passo) {
    if (vivos.length === 0) return;
    const i = vivos.indexOf(assistindo);
    assistindo = vivos[(i + passo + vivos.length) % vivos.length];
  }

  const aoApertar = {
    KeyC: () => { agachado = !agachado; },
    KeyE: () => interagir(true),
    KeyG: () => enviar('largar'),
    KeyQ: () => enviar('acenar'),
    KeyB: () => mudarBalanco(!balancoLigado),
    Minus: () => mudarSensibilidade(sensibilidade - 0.1),
    Equal: () => mudarSensibilidade(sensibilidade + 0.1),
  };

  function aoTeclar(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target?.matches?.('input, textarea')) return;
    teclas.add(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') agachado = false;
    if (eu) aoApertar[e.code]?.();
  }

  function aoSoltar(e) {
    teclas.delete(e.code);
    if (e.code === 'KeyE') interagir(false);
  }

  function aoClicar(e) {
    if (!capturado()) {
      // Logo depois de um Esc, o navegador pode recusar a captura.
      Promise.resolve(elemento.requestPointerLock()).catch(() => {});
      return;
    }
    if (!eu) return;
    if (eu.estado === 'morto') {
      if (e.button === 0) trocarAmigo(1);
      if (e.button === 2) trocarAmigo(-1);
      return;
    }
    if (eu.estado !== 'ativo' || eu.nucleo) return;
    if (e.button === 0 && eu.municao > 0 && relogio - ultimoTiro >= CONFIG.arma.cadenciaSeg) {
      ultimoTiro = relogio;
      enviar('atirar', { rotY, rotX });
    }
    if (e.button === 2 && eu.iscas > 0) enviar('lancarIsca', { rotY, rotX });
  }

  function aoMoverMouse(e) {
    if (!capturado()) return;
    if (Math.abs(e.movementX) > SALTO_DO_MOUSE || Math.abs(e.movementY) > SALTO_DO_MOUSE) return;
    const fator = SENSIBILIDADE.rad * sensibilidade;
    rotY = Math.atan2(Math.sin(rotY - e.movementX * fator), Math.cos(rotY - e.movementX * fator));
    rotX = limitar(rotX - e.movementY * fator, -OLHAR_MAXIMO, OLHAR_MAXIMO);
  }

  function aoMudarCaptura() {
    if (!capturado()) soltarTudo();
  }

  const semMenu = (e) => e.preventDefault();
  const ouvintes = [
    [window, 'keydown', aoTeclar],
    [window, 'keyup', aoSoltar],
    [window, 'blur', soltarTudo],
    [document, 'pointerlockchange', aoMudarCaptura],
    [document, 'mousemove', aoMoverMouse],
    [elemento, 'mousedown', aoClicar],
    [elemento, 'contextmenu', semMenu],
  ];
  for (const [alvo, tipo, funcao] of ouvintes) alvo.addEventListener(tipo, funcao);

  function lerEntrada() {
    const eixo = (mais, menos) => Number(teclas.has(mais)) - Number(teclas.has(menos));
    return {
      frente: eixo('KeyW', 'KeyS'),
      lado: eixo('KeyD', 'KeyA'),
      correr: teclas.has('ShiftLeft') || teclas.has('ShiftRight'),
      agachar: agachado,
      rotY,
      semAr: eu.ar <= 0,
      nucleo: eu.nucleo,
    };
  }

  function posicionarCamera(dt, x, z, postura, andou) {
    const suave = 1 - Math.exp(-dt * SUAVIDADE_DOS_OLHOS);
    olhos += (OLHOS[postura] - olhos) * suave;
    inclinacao += ((postura === 'caido' ? INCLINACAO_CAIDO : 0) - inclinacao) * suave;

    const velocidade = dt > 0 ? andou / dt : 0;
    const forca = balancoLigado && velocidade > 0.3 ? BALANCO[postura] ?? 0 : 0;
    forcaDoBalanco += (forca - forcaDoBalanco) * suave;
    passada += (andou / METROS_POR_PASSADA) * Math.PI;
    const sobe = Math.abs(Math.sin(passada)) * forcaDoBalanco;
    const lado = Math.cos(passada) * forcaDoBalanco * 0.6;

    camera.position.set(
      x + Math.cos(rotY) * lado,
      altura(z) + olhos + sobe,
      z - Math.sin(rotY) * lado,
    );
    camera.rotation.set(rotX, rotY, inclinacao);
  }

  function assistir(estado) {
    if (!vivos.includes(assistindo)) assistindo = vivos[0] ?? null;
    const amigo = estado.jogadores.find(({ id }) => id === assistindo);
    if (!amigo) {
      camera.rotation.set(rotX, rotY, 0);
      return;
    }
    // Atrás do amigo, girando com o mouse e sem atravessar troncos.
    const atras = resolverColisao(
      amigo.x + Math.sin(rotY) * ESPECTADOR.distancia,
      amigo.z + Math.cos(rotY) * ESPECTADOR.distancia,
      0.3,
    );
    camera.position.set(atras.x, Math.max(altura(amigo.z), altura(atras.z)) + ESPECTADOR.altura, atras.z);
    camera.rotation.set(limitar(rotX, -1, 0.6), rotY, 0);
  }

  return {
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      const passo = Math.min(dt, DT_MAXIMO);
      relogio += dt;
      eu = visao.eu;
      const noServidor = visao.estado.jogadores.find(({ id }) => id === visao.meuId);
      vivos = visao.estado.jogadores
        .filter(({ id, estado }) => id !== visao.meuId && (estado === 'ativo' || estado === 'caido'))
        .map(({ id }) => id);

      if (!m) {
        m = movimentoEm(noServidor.x, noServidor.z);
        rotY = noServidor.rotY;
      }
      if (eu.estado !== 'ativo' && eu.estado !== 'caido') {
        if (eu.estado === 'morto') assistir(visao.estado);
        return;
      }

      const antes = m;
      let postura = 'caido';
      if (eu.noGuincho) {
        m = { ...movimentoEm(noServidor.x, noServidor.z), folego: m.folego, cansado: m.cansado };
        postura = agachado ? 'agachado' : 'pe';
      } else if (eu.estado === 'caido') {
        m = { ...m, vx: 0, vz: 0, postura: 'pe' };
      } else {
        // Ao sair da cabine, a última posição do servidor é o ponto de partida.
        if (naCabine) m = { ...m, x: noServidor.x, z: noServidor.z };
        m = mover(m, lerEntrada(), passo);
        postura = m.postura;
      }
      naCabine = eu.noGuincho;

      desvio.resta = Math.max(0, desvio.resta - passo);
      const esconder = desvio.resta / CORRECAO_SEG;
      const andou = eu.noGuincho ? 0 : Math.hypot(m.x - antes.x, m.z - antes.z);
      posicionarCamera(passo, m.x + desvio.x * esconder, m.z + desvio.z * esconder, postura, andou);

      envioSeg += dt;
      if (envioSeg >= ENVIO_SEG) {
        envioSeg = Math.min(envioSeg - ENVIO_SEG, ENVIO_SEG);
        enviar('mover', { x: m.x, z: m.z, rotY, rotX, postura: m.postura });
      }
    },

    /** O servidor recusou a posição: vale a dele, e a câmera chega lá em 100 ms. */
    corrigir(x, z) {
      if (!m) return;
      const dx = m.x - x;
      const dz = m.z - z;
      const direto = Math.hypot(dx, dz) > CORRECAO_DIRETA;
      desvio = { x: dx, z: dz, resta: direto ? 0 : CORRECAO_SEG };
      m = { ...m, x, z, vx: 0, vz: 0 };
    },

    /** @returns {{x:number, z:number}} a posição local; antes do primeiro quadro, a origem */
    posicao() {
      return m ? { x: m.x, z: m.z } : { x: 0, z: 0 };
    },

    /** Teclas `-` e `=`. Sem argumento, só lê. 1 é o padrão. */
    sensibilidade(valor) {
      if (valor !== undefined) mudarSensibilidade(valor);
      return sensibilidade;
    },

    /** Tecla `B`. Sem argumento, só lê. */
    balanco(ligado) {
      if (ligado !== undefined) mudarBalanco(ligado);
      return balancoLigado;
    },

    destruir() {
      soltarTudo();
      for (const [alvo, tipo, funcao] of ouvintes) alvo.removeEventListener(tipo, funcao);
      if (capturado()) document.exitPointerLock();
    },
  };
}
