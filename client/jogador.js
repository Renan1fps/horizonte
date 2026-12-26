// Câmera, movimento, teclado e mouse da própria pessoa. O movimento é imediato; o servidor só corrige.
// rotY 0 olha para -Z (a nave) e π para +Z (o Fundo), como a câmera do Three.js.
import { CONFIG } from '../shared/config.js';
import { armaCom } from '../shared/economia.js';
import { velocidadeDaPuxada } from '../shared/puxada.js';
import { noAr, noChao, passoDoSalto, pisar, podePular, saltar } from '../shared/pulo.js';
import { altura, resolverColisao } from '../shared/terreno.js';
import { OLHO_NA_NAVE } from './modelos/lugares.js';
import { AR } from './shaders/atmosfera.js';
import { quantoEngoliu, voar } from './voo.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const { velocidade: VELOCIDADE, nave: NAVE } = CONFIG;

export const RAIO = 0.4;
const ACELERACAO_SEG = 0.05; // constante de tempo: 95% da velocidade em 0,15 s
const DT_MAXIMO = 0.1;

const OLHOS = { pe: 1.65, correndo: 1.65, agachado: 1.05, caido: 0.45 };
const INCLINACAO_CAIDO = 0.5;
const SUAVIDADE_DOS_OLHOS = 10; // por segundo
const BALANCO = { pe: 0.03, correndo: 0.055, agachado: 0.015 };
const PEDIDO_DE_PULO_SEG = 0.15;
const RECUO_VOLTA = 5; // por segundo: em 0,2 s, o olhar já desceu dois terços do que o tiro subiu
const DOBRA_AO_CAIR = 0.14; // os joelhos cedem ao tocar o chão

const ENVIO_SEG = 1 / CONFIG.tickHz;
const CORRECAO_SEG = 0.1;
const CORRECAO_DIRETA = 3;

const OLHAR_MAXIMO = 1.5;
const SALTO_DO_MOUSE = 500; // o navegador às vezes manda um salto falso ao capturar
const SENSIBILIDADE = { chave: 'horizonte.sensibilidade', padrao: 1, min: 0.2, max: 4, rad: 0.0022 };
const CHAVE_DO_BALANCO = 'horizonte.balanco';
const ESPECTADOR = { distancia: 3.2, altura: 2.1 };

// A queda vista por quem cai: vira para a máquina, leva o golpe e tomba, ainda olhando para ela.
/** Botão direito: a vista fecha até a `vista` da arma, e o mouse fica mais lento na mesma medida. */
const ABERTURA = { normal: 70, porSeg: 13 };

const QUEDA = { vira: 0.25, golpe: 0.4, tomba: 0.55, fim: 1.9, olhar: 0.2, olharCaido: 0.3, inclina: 0.85 };

const suave01 = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const limitar = (v, min, max) => Math.min(Math.max(v, min), max);

/**
 * Um passo do movimento, puro: serve ao jogo e ao teste.
 * @typedef {{x:number, z:number, vx:number, vz:number,
 *   postura:'pe'|'agachado'|'correndo'}} Movimento
 * @param {Movimento} m
 * @param {{frente:number, lado:number, correr:boolean, agachar:boolean, rotY:number,
 *   semAr:boolean, nucleo:boolean, armaGuardada?:boolean, mirando?:boolean}} entrada  frente e lado de -1 a 1
 * @param {number} dt
 * @param {number} [pes]  altura dos pés no mundo, para andar por cima das pedras baixas
 * @returns {Movimento}
 */
export function mover(m, entrada, dt, pes) {
  const { frente, lado, rotY, semAr, nucleo } = entrada;
  const tamanho = Math.hypot(frente, lado);
  const parado = tamanho === 0;

  const correndo = entrada.correr && !parado && !semAr && !nucleo && !entrada.mirando;
  const postura = correndo ? 'correndo' : entrada.agachar ? 'agachado' : 'pe';
  const leve = entrada.armaGuardada ? CONFIG.arma.guardadaMult : 1;
  let velocidade = { pe: VELOCIDADE.andar * leve, correndo: VELOCIDADE.correr * leve, agachado: VELOCIDADE.agachar }[postura];
  if (nucleo) velocidade = Math.min(velocidade, VELOCIDADE.nucleo);
  if (entrada.mirando) velocidade = Math.min(velocidade, VELOCIDADE.andar * CONFIG.arma.mirandoMult);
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

  const { x, z } = resolverColisao(m.x + vx * dt, m.z + vz * dt, RAIO, pes);
  return { x, z, vx, vz, postura };
}

/** @returns {Movimento} */
export function movimentoEm(x, z) {
  return { x, z, vx: 0, vz: 0, postura: 'pe' };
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
  camera.fov = ABERTURA.normal; // quem saiu mirando da última expedição
  camera.updateProjectionMatrix?.();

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
  let passada = 0; // meia volta por pé
  let passos = []; // posturas dos pés que tocaram o chão desde a última leitura
  let forcaDoBalanco = 0;
  let gatilho = null; // com o botão esquerdo apertado, há quantos segundos
  let emFogo = false; // o servidor já sabe que a arma automática deve continuar
  let recuo = 0; // rad que os tiros levantaram o olhar e ainda não voltaram
  let ultimoTiro = -Infinity;
  let relogio = 0;
  let salto = noChao();
  let pediuPuloEm = -Infinity; // no ar, um instante antes de cair: pula ao tocar o chão
  let armaGuardada = false;
  let mirando = false;
  let iscaNaMao = false;
  let inventario = false;
  let naCabine = false;
  let aBordo = false;
  let queda = null; // { t, deY, paraY, deX }
  let assistindo = null;
  let colapso = false; // a Maré chegou: ninguém controla mais nada
  let voo = null; // { de, engoliu }: de onde a câmera saiu e quanto do fim já passou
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

  function mirar(sim) {
    if (mirando === sim) return;
    mirando = sim;
    enviar('mirar', { mirando });
  }

  /** A vista só fecha com a arma pronta: trocando o pente, o olho sai da mira. */
  const naMira = () => mirando && eu.recarregaSeg == null;

  function soltarGatilho() {
    gatilho = null;
    if (emFogo) enviar('gatilho', { apertado: false });
    emFogo = false;
  }

  const maosLivres = () => eu.estado === 'ativo' && !eu.nucleo && !eu.naNave && !colapso;

  /** Põe a isca na mão, com o arco à vista. A mesma tecla guarda de volta. */
  function pegarIsca() {
    if (!maosLivres()) return;
    iscaNaMao = !iscaNaMao && eu.iscas > 0;
    if (iscaNaMao) mirar(false);
  }

  function soltarTudo() {
    teclas.clear();
    soltarGatilho();
    mirar(false);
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

  function pular() {
    if (noAr(salto)) pediuPuloEm = relogio;
    if (!m || queda || noAr(salto) || !podePular(eu)) return;
    salto = saltar(salto.piso);
    agachado = false;
    enviar('pular');
  }

  let armaMontada = null; // { chave, dados }: só refeita se a arma ou as peças mudam
  function minhaArma() {
    const chave = `${eu?.arma}/${eu?.pecas}`;
    if (armaMontada?.chave !== chave) armaMontada = { chave, dados: armaCom(eu?.arma, eu?.pecas) };
    return armaMontada.dados;
  }

  function disparar() {
    if (eu.municao <= 0) enviar('recarregar');
    if (eu.municao <= 0 || eu.recarregaSeg != null || relogio - ultimoTiro < minhaArma().cadenciaSeg) return;
    ultimoTiro = relogio;
    enviar('atirar', { rotY, rotX });
  }

  /** Um clique é um tiro. Segurando a automática, o servidor atira até soltar ou esvaziar o pente. E cada tiro que sai levanta o olhar, que volta sozinho. */
  function passoDaArma(dt, eventos = []) {
    if (!maosLivres() || armaGuardada || iscaNaMao || eu.municao <= 0 || eu.recarregaSeg != null) soltarGatilho();
    else if (gatilho !== null && minhaArma().automatica && !emFogo) {
      gatilho += dt;
      if (gatilho >= minhaArma().seguraSeg) {
        emFogo = true;
        enviar('gatilho', { apertado: true });
      }
    }
    const { coice } = minhaArma();
    for (const e of eventos) {
      if (e.nome !== 'tiro' || e.autor !== eu.id || coice === 0) continue;
      const sobe = Math.min(coice * (mirando ? 0.6 : 1), OLHAR_MAXIMO - rotX);
      rotX += sobe;
      recuo += sobe;
      rotY += (Math.random() - 0.5) * coice;
    }
    const volta = recuo * (1 - Math.exp(-RECUO_VOLTA * dt));
    recuo -= volta;
    rotX -= volta;
  }

  function guardarArma(guardada) {
    if (eu.estado !== 'ativo' || eu.nucleo || eu.naNave || guardada === armaGuardada) return;
    armaGuardada = guardada;
    if (guardada) mirar(false);
    if (!guardada) ultimoTiro = Math.max(ultimoTiro, relogio + CONFIG.arma.sacarSeg - minhaArma().cadenciaSeg);
    enviar('guardarArma', { guardada });
  }

  /** Aberto, o mouse fica livre para clicar, e as teclas de andar continuam valendo. */
  function mostrarInventario(aberto) {
    if (aberto === inventario || (aberto && eu.estado !== 'ativo')) return;
    inventario = aberto;
    if (aberto) {
      interagir(false);
      mirar(false);
      iscaNaMao = false;
      if (capturado()) document.exitPointerLock();
    } else capturar();
  }

  /** Aponta para os amigos o que está na mira. Vale caído, na nave e com o Núcleo nos braços. */
  function marcar() {
    if (eu.estado === 'ativo' || eu.estado === 'caido') enviar('marcar', { rotY, rotX });
  }

  function capturar() {
    // Logo depois de um Esc, o navegador pode recusar a captura.
    Promise.resolve(elemento.requestPointerLock()).catch(() => {});
  }

  const aoApertar = {
    Space: pular,
    KeyF: () => guardarArma(!armaGuardada),
    KeyR: () => enviar('recarregar'),
    KeyV: () => enviar('usarCapsula'),
    KeyI: () => mostrarInventario(!inventario),
    KeyC: () => { agachado = !agachado; },
    KeyE: () => interagir(true),
    KeyG: () => enviar('largar'),
    KeyT: pegarIsca,
    KeyQ: () => enviar('acenar'),
    KeyX: marcar,
    KeyB: () => mudarBalanco(!balancoLigado),
    Minus: () => mudarSensibilidade(sensibilidade - 0.1),
    Equal: () => mudarSensibilidade(sensibilidade + 0.1),
  };

  function aoTeclar(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target?.matches?.('input, textarea')) return;
    if (e.code === 'Space') e.preventDefault(); // senão rola a página ou aperta um botão
    teclas.add(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') agachado = false;
    if (eu && !colapso) aoApertar[e.code]?.();
  }

  function aoSoltar(e) {
    teclas.delete(e.code);
    if (e.code === 'KeyE') interagir(false);
  }

  function aoClicar(e) {
    if (e.button === 1) e.preventDefault(); // senão o navegador liga a rolagem
    if (!capturado()) {
      inventario = false;
      capturar();
      return;
    }
    if (!eu || colapso) return;
    if (eu.estado === 'morto') {
      if (e.button === 0) trocarAmigo(1);
      if (e.button === 2) trocarAmigo(-1);
      return;
    }
    if (e.button === 1) {
      marcar();
      return;
    }
    if (!maosLivres()) return;
    if (e.button === 2) {
      iscaNaMao = false;
      guardarArma(false);
      mirar(true);
      return;
    }
    if (e.button === 0 && iscaNaMao) {
      iscaNaMao = false;
      enviar('lancarIsca', { rotY, rotX });
      return;
    }
    if (e.button === 0 && armaGuardada) {
      guardarArma(false);
      return;
    }
    if (e.button === 0) {
      gatilho = 0;
      disparar();
    }
  }

  function aoSoltarBotao(e) {
    if (e.button === 0) soltarGatilho();
    if (e.button === 2) mirar(false);
  }

  function aoMoverMouse(e) {
    if (!capturado() || queda || colapso) return;
    if (Math.abs(e.movementX) > SALTO_DO_MOUSE || Math.abs(e.movementY) > SALTO_DO_MOUSE) return;
    const fator = SENSIBILIDADE.rad * sensibilidade * (camera.fov / ABERTURA.normal);
    rotY = Math.atan2(Math.sin(rotY - e.movementX * fator), Math.cos(rotY - e.movementX * fator));
    rotX = limitar(rotX - e.movementY * fator, -OLHAR_MAXIMO, OLHAR_MAXIMO);
  }

  function aoMudarCaptura() {
    if (!capturado() && !inventario) soltarTudo();
  }

  const semMenu = (e) => e.preventDefault();
  const ouvintes = [
    [window, 'keydown', aoTeclar],
    [window, 'keyup', aoSoltar],
    [window, 'blur', soltarTudo],
    [document, 'pointerlockchange', aoMudarCaptura],
    [document, 'mousemove', aoMoverMouse],
    [elemento, 'mousedown', aoClicar],
    [window, 'mouseup', aoSoltarBotao],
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
      armaGuardada,
      mirando,
    };
  }

  function posicionarCamera(dt, x, z, postura, andou) {
    const suave = 1 - Math.exp(-dt * SUAVIDADE_DOS_OLHOS);
    olhos += (OLHOS[postura] - olhos) * suave;
    inclinacao += ((postura === 'caido' ? INCLINACAO_CAIDO : 0) - inclinacao) * suave;

    const velocidade = dt > 0 ? andou / dt : 0;
    const forca = balancoLigado && velocidade > 0.3 ? BALANCO[postura] ?? 0 : 0;
    forcaDoBalanco += (forca - forcaDoBalanco) * suave;
    const pes = Math.floor(passada / Math.PI);
    passada += (andou / (CONFIG.passadaM[postura] ?? CONFIG.passadaM.pe)) * Math.PI;
    if (Math.floor(passada / Math.PI) > pes) passos.push(postura);
    const sobe = Math.abs(Math.sin(passada)) * forcaDoBalanco;
    const lado = Math.cos(passada) * forcaDoBalanco * 0.6;

    camera.position.set(
      x + Math.cos(rotY) * lado,
      altura(z) + salto.y + olhos + sobe,
      z - Math.sin(rotY) * lado,
    );
    camera.rotation.set(rotX, rotY, inclinacao);
  }

  /** Em pé na cabine da nave, de frente para a porta aberta. Na decolagem, sobe com ela. */
  function verDaNave(dt, { estado, naveSubiu = 0 }) {
    if (!aBordo) {
      aBordo = true;
      rotY = Math.PI;
      rotX = -0.05;
      interagir(false);
    }
    const altoOlho = eu.estado === 'caido' ? 1.1 : OLHO_NA_NAVE.y - 3.5;
    olhos += (altoOlho - olhos) * (1 - Math.exp(-dt * SUAVIDADE_DOS_OLHOS));
    const ligado = estado.motorRestaSeg === null ? 0 : 1 - estado.motorRestaSeg / NAVE.motorSeg;
    const treme = balancoLigado ? 0.002 + ligado * 0.005 + (naveSubiu > 0 ? 0.014 * Math.exp(-naveSubiu / 60) : 0) : 0;
    camera.position.set(
      NAVE.x + Math.sin(relogio * 47) * treme,
      altura(NAVE.z) + 3.5 + olhos + naveSubiu + Math.sin(relogio * 61) * treme,
      NAVE.z + OLHO_NA_NAVE.z,
    );
    // Subindo, o olhar desce sozinho para o vale que fica.
    camera.rotation.set(limitar(rotX - 0.22 * suave01(naveSubiu / 60), -OLHAR_MAXIMO, OLHAR_MAXIMO), rotY, Math.sin(relogio * 53) * treme * 0.4);
  }

  function fecharVista(dt) {
    const alvo = naMira() ? minhaArma().vista : ABERTURA.normal;
    if (camera.fov === alvo) return;
    const fov = camera.fov + (alvo - camera.fov) * (1 - Math.exp(-dt * ABERTURA.porSeg));
    camera.fov = Math.abs(fov - alvo) < 0.05 ? alvo : fov;
    camera.updateProjectionMatrix?.();
  }

  function comecarQueda(maquina) {
    const paraY = Math.atan2(-(maquina.x - m.x), -(maquina.z - m.z));
    const falta = Math.atan2(Math.sin(paraY - rotY), Math.cos(paraY - rotY));
    queda = { t: 0, deY: rotY, paraY: rotY + falta, deX: rotX };
    interagir(false);
  }

  function cair(dt) {
    queda.t += dt;
    const { t } = queda;
    const virou = suave01(t / QUEDA.vira);
    const tomba = suave01((t - QUEDA.golpe) / QUEDA.tomba);
    rotY = queda.deY + (queda.paraY - queda.deY) * virou;
    rotX = queda.deX + (QUEDA.olhar - queda.deX) * virou + (QUEDA.olharCaido - QUEDA.olhar) * tomba;
    // O golpe empurra a cabeça para trás e treme; o chão bate uma vez mais.
    const pancada = (em, forca) => (t > em ? forca * Math.exp(-(t - em) * 7) : 0);
    const treme = pancada(QUEDA.golpe, 1) + pancada(QUEDA.golpe + QUEDA.tomba * 0.85, 0.45);
    olhos = OLHOS.pe + (OLHOS.caido - OLHOS.pe) * tomba;
    inclinacao = QUEDA.inclina * tomba + (t > QUEDA.golpe + QUEDA.tomba ? (INCLINACAO_CAIDO - QUEDA.inclina) * suave01((t - 1) / 0.9) : 0);
    const recua = 0.5 * tomba;
    camera.position.set(
      m.x + Math.sin(rotY) * recua + Math.sin(t * 71) * treme * 0.07,
      altura(m.z) + olhos + Math.sin(t * 93) * treme * 0.06,
      m.z + Math.cos(rotY) * recua,
    );
    camera.rotation.set(rotX + treme * 0.28 + Math.sin(t * 83) * treme * 0.04, rotY + Math.sin(t * 67) * treme * 0.06, inclinacao + treme * 0.2);
    if (t >= QUEDA.fim) queda = null;
  }

  /** Da Maré ao resumo, a câmera sai de onde estava e cai no buraco negro. */
  function serEngolido(dt, visao, chegouAgora) {
    interagir(false);
    m = { ...m, vx: 0, vz: 0, postura: 'pe' };
    if (!voo) {
      // Quem recarregou a página no meio do fim ainda não tem câmera.
      if (chegouAgora) {
        if (eu.naNave) verDaNave(dt, visao);
        else posicionarCamera(dt, m.x, m.z, 'pe', 0);
      }
      const { position: p, rotation: r } = camera;
      voo = { de: { x: p.x, y: p.y, z: p.z, rotX: r.x, rotY: r.y, fov: ABERTURA.normal }, engoliu: 0, vista: camera.fov - ABERTURA.normal };
    }
    // O relógio é o do servidor, mas nunca volta nem para se um estado atrasar.
    if (mirando) mirar(false); // atrás da luneta não se veria o próprio corpo esticar
    voo.engoliu = Math.min(1, Math.max(voo.engoliu + dt / CONFIG.colapsoSeg, quantoEngoliu(visao.estado)));
    const v = voar(voo.de, AR.uBuraco.value, voo.engoliu, !balancoLigado);
    camera.position.set(v.x, v.y, v.z);
    AR.uVoo.value.set(v.x - voo.de.x, v.y - voo.de.y, v.z - voo.de.z);
    camera.rotation.set(v.rotX, v.rotY, v.rotZ);
    voo.vista *= Math.exp(-dt * ABERTURA.porSeg); // quem mirava volta à vista aberta
    camera.fov = v.fov + voo.vista;
    camera.updateProjectionMatrix?.();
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

      const chegouAgora = !m;
      if (chegouAgora) {
        m = movimentoEm(noServidor.x, noServidor.z);
        rotY = noServidor.rotY;
        armaGuardada = noServidor.armaGuardada ?? false;
      }
      colapso = (visao.estado.colapsoRestaSeg ?? null) !== null;
      if (eu.estado !== 'ativo' || eu.naNave || colapso) inventario = false;
      if (!maosLivres()) mirar(false);
      if (!maosLivres() || eu.iscas === 0) iscaNaMao = false;
      passoDaArma(passo, visao.eventos);
      if (!colapso) fecharVista(passo);
      const noArAntes = noAr(salto);
      salto = eu.estado === 'ativo' && !eu.noGuincho && !eu.naNave && !queda
        ? passoDoSalto(salto, visao.estado.planetaMin ?? 0, passo) : noChao(eu.noGuincho || eu.naNave ? 0 : salto.piso);
      if (noArAntes && !noAr(salto)) {
        olhos -= DOBRA_AO_CAIR;
        if (relogio - pediuPuloEm < PEDIDO_DE_PULO_SEG) pular();
      }
      const golpe = visao.eventos?.find((e) => e.nome === 'caiu' && e.autor === visao.meuId && e.dados?.motivo === 'maquina');
      if (golpe) comecarQueda(visao.estado.maquina);
      if (colapso) {
        serEngolido(passo, visao, chegouAgora);
        return;
      }
      if (queda) {
        // Sozinho, a expedição acaba no mesmo instante; a cena vai até o fim mesmo assim.
        m = { ...m, vx: 0, vz: 0, postura: 'pe' };
        cair(passo);
        return;
      }
      if (eu.naNave || eu.estado === 'extraido') {
        verDaNave(passo, visao);
        return;
      }
      if (aBordo) {
        aBordo = false;
        olhos = OLHOS.pe;
        m = { ...m, ...resolverColisao(NAVE.x, NAVE.z + NAVE.raio - 0.5, RAIO), vx: 0, vz: 0 };
      }
      if (eu.estado !== 'ativo' && eu.estado !== 'caido') {
        if (eu.estado === 'morto') assistir(visao.estado);
        return;
      }

      const antes = m;
      let postura = 'caido';
      if (eu.noGuincho) {
        m = movimentoEm(noServidor.x, noServidor.z);
        postura = agachado ? 'agachado' : 'pe';
      } else if (eu.estado === 'caido') {
        m = { ...m, vx: 0, vz: 0, postura: 'pe' };
      } else {
        // Ao sair da cabine, a última posição do servidor é o ponto de partida.
        if (naCabine) m = { ...m, x: noServidor.x, z: noServidor.z };
        m = mover(m, lerEntrada(), passo, altura(m.z) + salto.y);
        postura = m.postura;
      }
      naCabine = eu.noGuincho;

      desvio.resta = Math.max(0, desvio.resta - passo);
      const esconder = desvio.resta / CORRECAO_SEG;
      const andou = eu.noGuincho || noAr(salto) ? 0 : Math.hypot(m.x - antes.x, m.z - antes.z);
      // O buraco negro arrasta depois do passo: não balança a câmera como quem anda.
      const puxada = eu.estado === 'ativo' && !eu.noGuincho ? velocidadeDaPuxada(visao.estado.planetaMin ?? 0, m) : 0;
      if (puxada > 0) m = { ...m, ...resolverColisao(m.x, m.z + puxada * passo, RAIO, altura(m.z) + salto.y) };
      const depois = pisar(salto, antes, m);
      // O degrau da pedra: o corpo sobe na hora, e o olhar vai atrás.
      if (depois.piso !== salto.piso && !noAr(depois) && !noAr(salto)) olhos -= altura(m.z) + depois.y - altura(antes.z) - salto.y;
      salto = depois;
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

    /** Botão direito e tecla `T`: o que está nas mãos, para a arma, o arco e a interface. */
    maos: () => ({ mirando: eu !== null && naMira(), iscaNaMao }),

    /** Os meus passos desde a última chamada, no instante em que a câmera baixa. */
    passos: () => passos.splice(0),

    /** Tecla `I`. */
    inventarioAberto: () => inventario,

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
