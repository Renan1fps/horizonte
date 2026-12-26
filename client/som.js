// O som é o radar do jogo. Decide o que toca e quando; os timbres ficam em sintese/.
import { forcaDaAtracao } from '../shared/atracao.js';
import { CONFIG } from '../shared/config.js';
import { validarArma } from '../shared/economia.js';
import { altura } from '../shared/terreno.js';
import * as timbres from './sintese/timbres.js';
import { DISPAROS, calcularDisparo } from './sintese/disparo.js';
import { criarMusica } from './sintese/musica.js';
import { criarVozes } from './sintese/vozes.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const { ruido: RUIDO, maquina: MAQUINA, nave: NAVE, guincho: GUINCHO } = CONFIG;
const CHAVE_DO_VOLUME = 'horizonte.volume';
const VOLUME_PADRAO = 0.8;
const INSETOS_SOMEM_SEG = 1.5;
const INSETOS_VOLTAM_SEG = 4;
const AR_BAIXO = 20;
const RONCO_COMECA = 0.05; // de atração: perto da metade do tempo
const ALCANCE_DA_MAQUINA = 60; // até onde se ouve cada passo dela
const ALCANCE_DA_SIRENE = 160; // quem é caçado sabe de onde ela vem, e os amigos também
const ALCANCE_DO_ALERTA = 260; // maior que o do tiro: quem fez o barulho sempre fica sabendo
const ALCANCE_DO_SIFAO = 28; // o fole avisa antes de a tromba chegar
const ALCANCE_DO_ALARME = 150; // o do batedor
const ALCANCE_DAS_ASAS = 34; // um pouco mais do que ele enxerga: dá para saber que há um por perto
const ASA_CADA_SEG = 1.05;
const ALCANCE_DO_DESTROCO = 160;
const PESO_DO_ABAFADO = { lancadora: 0.8, matraca: 0.2, agulha: 1 };
const ALCANCE_DO_COMBATE = 240; // acertos e a morte da máquina
const VERSOES = 2; // de cada tiro, para dois seguidos não soarem iguais
// Cada uma em Opus e, para o navegador que não o abrir, em WAV, cinco vezes maior.
const GRAVACOES = {
  lancadora: [
    [new URL('./audio/lancadora-1.ogg', import.meta.url), new URL('./audio/lancadora-1.wav', import.meta.url)],
    [new URL('./audio/lancadora-2.ogg', import.meta.url), new URL('./audio/lancadora-2.wav', import.meta.url)],
  ],
  matraca: [
    [new URL('./audio/matraca-1.ogg', import.meta.url), new URL('./audio/matraca-1.wav', import.meta.url)],
    [new URL('./audio/matraca-2.ogg', import.meta.url), new URL('./audio/matraca-2.wav', import.meta.url)],
  ],
  agulha: [
    [new URL('./audio/agulha-1.ogg', import.meta.url), new URL('./audio/agulha-1.wav', import.meta.url)],
    [new URL('./audio/agulha-2.ogg', import.meta.url), new URL('./audio/agulha-2.wav', import.meta.url)],
  ],
};
const VOLUME_DO_TIRO = { lancadora: 1.5, matraca: 1.15, agulha: 1.9 };
const VOO = { calaSeg: 0.35, cala: 0.05 }; // a tela já está preta quando o tempo acaba: o som some um instante antes
const VOLUME_DO_MEU_PASSO = { agachado: 0.45, pe: 0.65, correndo: 0.42 }; // correr já nasce mais forte no timbre
const OFEGO = { depoisDeSeg: 1.2, passos: 4, cansaSeg: 7 }; // quem corre expira a cada 4 passos, cada vez mais forte
const FOLEGO_CADA_SEG = 1.9;
const SUGADA_CADA_SEG = 0.85;
const ALCANCE_DO_CUIDADO = 15; // cápsula, recarga e socorro: só para quem está junto, pois ela não os ouve
const alcanceDoPasso = (postura, quantos) =>
  ({ agachado: RUIDO.agachado, pe: RUIDO.andando[quantos - 1], correndo: RUIDO.correndo })[postura];

const AMBIENTE = {
  Crista: { hz: 420, agudo: 0.11, grave: 0.05, insetos: 0.011, tom: 1 },
  Mata: { hz: 270, agudo: 0.08, grave: 0.06, insetos: 0.017, tom: 0.94 },
  Fundo: { hz: 160, agudo: 0.08, grave: 0.14, insetos: 0.009, tom: 0.7 },
};

/**
 * Quanto se ouve dos insetos, de 0 a 1, depois de `dt` segundos. Com a máquina a menos de 40 m eles
 * somem em 1,5 s; longe dela, voltam em 4 s.
 */
export function nivelDosInsetos(nivel, distMaquina, dt) {
  return distMaquina < MAQUINA.raioSilencio
    ? Math.max(0, nivel - dt / INSETOS_SOMEM_SEG)
    : Math.min(1, nivel + dt / INSETOS_VOLTAM_SEG);
}

export const forcaDoMotor = (restaSeg) => Math.min(1, Math.max(0, 1 - restaSeg / NAVE.motorSeg));

/** Quanto se ouve do planeta sendo puxado, de 0 a 1. Com a máquina perto ele recua, para ela ser ouvida. */
export function nivelDoRonco(planetaMin, distMaquina) {
  const atracao = forcaDaAtracao(planetaMin);
  if (atracao <= RONCO_COMECA) return 0;
  const perto = Math.min(1, Math.max(0, 1 - distMaquina / MAQUINA.raioSilencio));
  return ((atracao - RONCO_COMECA) / (1 - RONCO_COMECA)) * (1 - 0.6 * perto);
}

function lerVolume(memoria) {
  try {
    const salvo = memoria?.getItem(CHAVE_DO_VOLUME);
    const v = salvo === null || salvo === undefined ? NaN : Number(salvo);
    return v >= 0 && v <= 1 ? v : VOLUME_PADRAO;
  } catch {
    return VOLUME_PADRAO; // navegador que bloqueia o armazenamento
  }
}

/**
 * O navegador só libera o som num gesto. Qualquer clique ou tecla serve, em qualquer tela: quem
 * recarrega no meio da partida volta sem passar pelos botões.
 * @param {EventTarget} alvo @param {() => void} iniciar
 */
export function iniciarNoGesto(alvo, iniciar) {
  for (const tipo of ['pointerdown', 'keydown']) alvo.addEventListener(tipo, () => iniciar(), true);
}

/** @param {{criarContexto?: () => AudioContext, memoria?: Storage}} [trocas] só em teste */
export function criarSom({
  criarContexto = () => new AudioContext(),
  memoria = globalThis.localStorage,
} = {}) {
  let ctx = null;
  let geral = null;
  let mundo = null; // tudo o que é do jogo passa por aqui, para o silêncio do fim
  let voando = false;
  let destrocoSeg = 0;
  let vozes = null;
  let volume = lerVolume(memoria);
  let musica = null;
  let querMusica = false;

  let continuos = {}; // nome -> voz que toca enquanto a situação dura
  let insetos = 1;
  let camada = null;
  let maquina = null; // onde ela estava no quadro anterior
  let andouDesdeOPasso = 0;
  let cacandoSeg = 0;
  let proximaRespiracao = 0;
  let correndoSeg = 0;
  let passosCorrendo = 0;
  let pulsos = new Map(); // isca -> segundo do último pulso
  let ajustes = new WeakMap();

  /** Leva um parâmetro até o valor sem estalo, e só quando ele muda de fato. */
  function levar(param, valor, em = 0.1) {
    const antes = ajustes.get(param);
    if (antes !== undefined && Math.abs(antes - valor) <= Math.abs(valor) * 0.01) return;
    ajustes.set(param, valor);
    param.setTargetAtTime(valor, ctx.currentTime, em);
  }

  const disparos = new Map(); // arma -> versões do tiro dela
  const asas = new Map(); // id do batedor -> segundos até a próxima batida
  const pedacos = new Set(); // os que já assobiam
  const folegos = new Map(); // id do sifão -> segundos até o próximo sopro

  const noChao = ({ x, z }, acima = 0.2) => ({ x, y: altura(z) + acima, z });

  /** Som com posição. Fora do alcance, nem ocupa voz. */
  function tocarEm(lugar, alcance, som, camera, opcoes = {}) {
    if (Math.hypot(lugar.x - camera.x, lugar.z - camera.z) >= alcance) return;
    vozes.tocar(som.montar, { dura: som.dura, lugar: noChao(lugar), alcance, ...opcoes });
  }

  const tocarAqui = (som, opcoes) => vozes.tocar(som.montar, { dura: som.dura, ...opcoes });

  /** Liga ou solta um som contínuo conforme a situação. Devolve a voz, se ela estiver tocando. */
  function manter(nome, ligado, montar, opcoes) {
    if (ligado && !continuos[nome]) continuos[nome] = vozes.tocar(montar, { prioridade: 9, ...opcoes?.() });
    else if (!ligado && continuos[nome]) {
      const { partes } = continuos[nome];
      partes?.parar?.(ctx.currentTime);
      continuos[nome].soltar(partes?.solta ?? 0.4);
      delete continuos[nome];
    }
    return continuos[nome];
  }

  function ouvir({ x, y, z, rotY, rotX }) {
    const { listener } = ctx;
    const frente = [-Math.sin(rotY) * Math.cos(rotX), Math.sin(rotX), -Math.cos(rotY) * Math.cos(rotX)];
    if (!listener.positionX) { // Firefox
      listener.setPosition(x, y, z);
      listener.setOrientation(...frente, 0, 1, 0);
      return;
    }
    listener.positionX.value = x;
    listener.positionY.value = y;
    listener.positionZ.value = z;
    [listener.forwardX.value, listener.forwardY.value, listener.forwardZ.value] = frente;
  }

  function tocarAmbiente(dt, { eu, distMaquina }) {
    const a = AMBIENTE[eu.camada];
    const vento = manter('vento', true, timbres.vento);
    const rajada = 0.75 + 0.25 * Math.sin(ctx.currentTime * 0.19) * Math.sin(ctx.currentTime * 0.11 + 1);
    levar(vento.partes.hz, a.hz * rajada, 1.5);
    levar(vento.partes.agudo, a.agudo * rajada, 1.5);
    levar(vento.partes.grave, a.grave, 0.8);

    insetos = nivelDosInsetos(insetos, distMaquina, dt);
    const canto = manter('insetos', true, timbres.insetos);
    // O silêncio é a informação: aqui o valor vai a zero de verdade, sem o corte de 1%.
    levar(canto.partes.nivel, a.insetos * insetos, 0.04);
    for (const [hz, tom] of canto.partes.hz) levar(hz, tom * a.tom, 0.5);

    if (camada !== null && camada !== eu.camada) {
      tocarAqui(timbres.mudancaDeCamada(eu.camada), { volume: 0.5, prioridade: 5 });
    }
    camada = eu.camada;
  }

  function tocarMaquina(dt, { estado, camera }) {
    const m = estado.maquina;
    const andou = maquina ? Math.hypot(m.x - maquina.x, m.z - maquina.z) : 0;
    maquina = { x: m.x, z: m.z };
    const rapidez = dt > 0 && andou < 4 ? andou / dt : 0;
    if (rapidez > 0.1) andouDesdeOPasso += andou;
    // O mesmo comprimento de passada do modelo, para o pé e o som baterem juntos.
    if (andouDesdeOPasso >= Math.min(1.9, 0.7 + rapidez * 0.2)) {
      andouDesdeOPasso = 0;
      tocarEm(m, ALCANCE_DA_MAQUINA, timbres.passoDaMaquina(rapidez), camera, { prioridade: 4 });
    }

    const lugar = () => ({ lugar: noChao(m, 1.7), alcance: ALCANCE_DA_MAQUINA });
    manter('chiado', m.estado === 'escutar', timbres.chiado, lugar)?.mover(noChao(m, 2.5));
    const caca = manter('sirene', m.estado === 'cacar', timbres.sirene, () => ({ lugar: noChao(m, 1.7), alcance: ALCANCE_DA_SIRENE, volume: 0.7 }));
    cacandoSeg = caca ? cacandoSeg + dt : 0;
    if (caca) {
      caca.mover(noChao(m, 1.7));
      const sobe = 1 + Math.min(1, cacandoSeg / MAQUINA.cacarSeg) * 0.18; // quanto mais perto do fim, mais aguda
      for (const [hz, tom] of caca.partes.tons) levar(hz, tom * sobe, 0.3);
    }
  }

  function tocarSifoes(dt, { estado, meuId, eu, camera }) {
    for (const s of estado.sifoes ?? []) {
      const falta = (folegos.get(s.id) ?? Math.random() * FOLEGO_CADA_SEG) - dt;
      const suga = s.estado === 'sugar';
      folegos.set(s.id, falta > 0 && !(suga && falta > SUGADA_CADA_SEG) ? falta : suga ? SUGADA_CADA_SEG : FOLEGO_CADA_SEG);
      if (falta > 0) continue;
      const emMim = suga && eu.id === meuId && Math.hypot(s.x - eu.x, s.z - eu.z) < CONFIG.sifao.soltaA;
      tocarEm(s, ALCANCE_DO_SIFAO, suga ? timbres.sugada() : timbres.folego(), camera, { prioridade: emMim ? 6 : 2, volume: suga ? 0.9 : 0.7 });
    }
  }

  function tocarBatedores(dt, { estado, camera }) {
    const vivos = estado.batedores ?? [];
    for (const [id] of asas) {
      if (vivos.some((b) => b.id === id)) continue;
      asas.delete(id);
      manter(`alarme ${id}`, false);
    }
    for (const b of vivos) {
      const lugar = { x: b.x, y: b.y, z: b.z };
      manter(`alarme ${b.id}`, b.estado === 'avisar', timbres.alarme, () => ({ lugar, alcance: ALCANCE_DO_ALARME, volume: 0.6 }))?.mover(lugar);
      const falta = (asas.get(b.id) ?? Math.random() * ASA_CADA_SEG) - dt;
      asas.set(b.id, falta > 0 ? falta : ASA_CADA_SEG);
      if (falta <= 0) tocarEm(b, ALCANCE_DAS_ASAS, timbres.batidaDeAsa(), camera, { lugar, prioridade: 2, volume: 0.8 });
    }
  }

  function tocarSurpresa({ estado: { surpresa }, camera }) {
    manter('tempestade', surpresa?.tipo === 'tempestade' && surpresa.fase === 'agora', timbres.tempestade, () => ({ volume: 0.5 }));
    const caem = surpresa?.alvos ?? [];
    for (const id of pedacos) if (!caem.some((a) => a.id === id)) pedacos.delete(id);
    for (const a of caem) {
      if (pedacos.has(a.id) || a.restaSeg > 1.6) continue;
      pedacos.add(a.id);
      tocarEm(a, ALCANCE_DO_DESTROCO, timbres.pedacoCaindo(Math.max(0.2, a.restaSeg)), camera, { prioridade: 6 });
    }
  }

  function tocarLugares({ estado, camera, distMaquina }) {
    const { pos } = estado.guincho;
    const cabine = { x: GUINCHO.x, z: GUINCHO.zCima + (GUINCHO.zBaixo - GUINCHO.zCima) * pos };
    manter('guincho', pos > 0 && pos < 1, timbres.guincho,
      () => ({ lugar: noChao(cabine, 3), alcance: RUIDO.guincho, volume: 1.3 }))?.mover(noChao(cabine, 3));

    const motor = manter('motor', estado.motorRestaSeg !== null, timbres.motor,
      () => ({ lugar: noChao(NAVE, 3), alcance: RUIDO.motor }));
    if (motor) {
      const forca = forcaDoMotor(estado.motorRestaSeg);
      levar(motor.partes.nivel, 0.12 + forca * 0.75);
      levar(motor.partes.brilho, 110 + forca * 620);
      for (const [hz, tom] of motor.partes.tons) levar(hz, tom * (1 + forca * 1.1));
    }

    // No voo, o ronco dá lugar ao grave que cresce.
    const resta = estado.colapsoRestaSeg ?? CONFIG.colapsoSeg;
    const puxa = nivelDoRonco(estado.planetaMin, distMaquina) * Math.max(0, (resta / CONFIG.colapsoSeg - 0.4) / 0.6);
    const ronco = manter('ronco', puxa > 0, timbres.ronco);
    if (ronco) {
      levar(ronco.partes.nivel, puxa * 0.42, 0.8);
      levar(ronco.partes.brilho, 55 + puxa * 75, 0.8);
      for (const [hz, tom] of ronco.partes.tons) levar(hz, tom * (1 + puxa * 0.35), 0.8);
    }

    const agora = new Map();
    for (const i of estado.iscas) {
      const pulso = Math.ceil(i.restaSeg / CONFIG.isca.pulsoSeg);
      agora.set(i.id, pulso);
      if (pulso > 0 && pulsos.get(i.id) !== pulso) tocarEm(i, RUIDO.isca, timbres.isca(), camera, { prioridade: 3 });
    }
    pulsos = agora;
  }

  /** A Maré chegou: o grave e o vento crescem até o fim, e aí tudo cala de uma vez. */
  function voar(dt, { estado, camera }) {
    const resta = estado.colapsoRestaSeg ?? null;
    if (resta !== null) voando = true;
    if (!voando) return;
    const calado = resta === null || resta <= VOO.calaSeg;
    levar(mundo.gain, calado ? 0 : 1, VOO.cala);
    if (calado) return;
    const foi = Math.min(1, Math.max(0, 1 - resta / CONFIG.colapsoSeg));
    const { partes } = manter('voo', true, timbres.voo);
    const treme = 1 + 0.18 * Math.sin(ctx.currentTime * 7) * Math.sin(ctx.currentTime * 2.3);
    levar(partes.nivel, 0.12 + 0.4 * foi, 0.2);
    levar(partes.brilho, 60 + 240 * foi * foi, 0.2);
    for (const [hz, tom] of partes.tons) levar(hz, tom * (1 + foi * 0.9), 0.2);
    levar(partes.vento, (0.03 + 0.3 * foi) * treme, 0.12);
    levar(partes.hz, (260 + 1100 * foi * foi) * treme, 0.12);
    levar(partes.assobio, 0.35 * foi * foi * treme, 0.12);
    levar(partes.agudo, 500 + 1300 * foi, 0.2);

    destrocoSeg -= dt;
    if (destrocoSeg > 0) return;
    destrocoSeg = (1.1 - 0.85 * foi) * (0.6 + Math.random() * 0.8);
    const lado = Math.random() * Math.PI * 2;
    vozes.tocar(timbres.destroco(foi).montar, {
      dura: 1.1, alcance: 40, prioridade: 4, volume: 0.25 + 0.3 * foi,
      lugar: { x: camera.x + Math.cos(lado) * 9, y: camera.y + Math.random() * 5, z: camera.z + Math.sin(lado) * 9 },
    });
  }

  function respirar(dt, { eu }) {
    if (eu.estado !== 'ativo' || eu.ar >= AR_BAIXO) {
      proximaRespiracao = 0;
      return;
    }
    proximaRespiracao -= dt;
    if (proximaRespiracao > 0) return;
    const falta = 1 - eu.ar / AR_BAIXO;
    proximaRespiracao = 3.4 - falta * 1.8;
    tocarAqui(timbres.respiracao(falta), { volume: 0.45, prioridade: 5 });
  }

  /** Os meus passos saem no quadro em que o pé toca o chão, e não quando o servidor responde. */
  function pisar(dt, { eu, passos = [] }) {
    for (const postura of passos) {
      tocarAqui(timbres.passo(eu.camada, postura), { volume: VOLUME_DO_MEU_PASSO[postura] ?? 0.65, prioridade: 2 });
      if (postura !== 'correndo') passosCorrendo = 0;
      else if (++passosCorrendo % OFEGO.passos === 0 && correndoSeg > OFEGO.depoisDeSeg && eu.ar >= AR_BAIXO) {
        tocarAqui(timbres.ofego(Math.min(1, correndoSeg / OFEGO.cansaSeg)), { volume: 0.5, prioridade: 2 });
      }
    }
    correndoSeg = eu.postura === 'correndo' ? correndoSeg + dt : Math.max(0, correndoSeg - dt * 2);
  }

  /** Alto e sem direção em quem viveu aquilo; baixo e vindo do lugar para os outros. */
  function tocarCuidado(som, e, quem, { meuId, camera }) {
    if (quem === meuId) tocarAqui(som, { volume: 0.7, prioridade: 5 });
    else tocarEm(e, ALCANCE_DO_CUIDADO, som, camera, { volume: 0.8, prioridade: 3 });
  }

  /** Uma das versões prontas. Sem nenhuma, calcula na hora. */
  function disparoDe(arma) {
    if (!disparos.has(arma)) disparos.set(arma, Array.from({ length: VERSOES }, () => calcularDisparo(arma, ctx.sampleRate)));
    const lista = disparos.get(arma);
    return lista[Math.floor(Math.random() * lista.length)];
  }

  async function abrir(endereco) {
    const resposta = await fetch(endereco);
    if (!resposta.ok) throw new Error(`${resposta.status}`);
    return ctx.decodeAudioData(await resposta.arrayBuffer());
  }

  /** Abre as gravações logo, longe do primeiro tiro. A arma cujas gravações falharem fica com o som calculado. */
  function prepararDisparos() {
    for (const [arma, enderecos] of Object.entries(GRAVACOES)) {
      Promise.all(enderecos.map(([opus, wav]) => abrir(opus).catch(() => abrir(wav)))).then((lista) => disparos.set(arma, lista), () => disparoDe(arma));
    }
  }

  const reagir = {
    capsula: (e, visao) => tocarCuidado(timbres.capsula(), e, e.autor, visao),
    recarga: (e, visao) => tocarCuidado(timbres.recarga(), e, e.autor, visao),
    socorrido: (e, visao) => tocarCuidado(timbres.socorro(), e, e.dados?.quem, visao),
    passo(e, { meuId, eu, estado, camera }) {
      const postura = e.dados?.postura ?? 'pe';
      if (e.autor === meuId) {
        // Os outros já tocaram em pisar(); a batida do pulo só o servidor conhece.
        if (e.dados?.pulo) tocarAqui(timbres.passo(eu.camada, postura), { volume: 1, prioridade: 2 });
        return;
      }
      const quem = estado.jogadores.find(({ id }) => id === e.autor);
      tocarEm(e, alcanceDoPasso(postura, estado.jogadores.length), timbres.passo(quem?.camada ?? eu.camada, postura), camera);
    },
    tiro(e, { meuId, camera }) {
      const arma = validarArma(e.dados?.arma);
      const { dura } = DISPAROS[arma];
      if (e.dados?.silenciado) {
        const abafado = timbres.tiroAbafado(PESO_DO_ABAFADO[arma]);
        if (e.autor === meuId) tocarAqui(abafado, { volume: 0.8, prioridade: 7 });
        else tocarEm(e, CONFIG.armas[arma].ruido * CONFIG.pecas.silenciador.ruidoMult, abafado, camera, { prioridade: 5 });
        return;
      }
      if (e.autor === meuId) {
        tocarAqui(timbres.tiro(disparoDe(arma), { dura }), { volume: VOLUME_DO_TIRO[arma], prioridade: 7 });
        tocarAqui(timbres.ferrolho(arma), { volume: 0.6, prioridade: 3 });
        return;
      }
      const d = Math.hypot(e.x - camera.x, e.z - camera.z);
      const som = timbres.tiro(disparoDe(arma), { dura, longe: d });
      tocarEm(e, CONFIG.armas[arma].ruido, som, camera, { volume: VOLUME_DO_TIRO[arma], prioridade: 6 });
    },
    recarregou(e, visao) {
      tocarCuidado(timbres.recarregar(CONFIG.armas[validarArma(e.dados?.arma)].recarregarSeg), e, e.autor, visao);
    },
    caiu(e, { meuId, camera }) {
      if (e.dados?.motivo !== 'maquina') return;
      if (e.autor === meuId) tocarAqui(timbres.golpeDaMaquina(), { prioridade: 8 });
      else tocarEm(e, ALCANCE_DA_MAQUINA, timbres.golpeDaMaquina(), camera, { prioridade: 7 });
    },
    monstroMorreu(e, { camera }) {
      if (e.dados.tipo !== 'maquina') tocarEm(e, ALCANCE_DA_MAQUINA, timbres.estouro(), camera, { prioridade: 5 });
      else tocarEm(e, ALCANCE_DO_COMBATE, timbres.morteDaMaquina(), camera, { prioridade: 8 });
    },
    iscaLancada(e, { meuId, camera }) {
      if (e.autor === meuId) tocarAqui(timbres.lancamento(), { volume: 0.6, prioridade: 3 });
      else tocarEm(e, ALCANCE_DO_CUIDADO, timbres.lancamento(), camera);
    },
    acerto: (e, { camera }) => tocarEm(e, ALCANCE_DO_COMBATE, timbres.acerto(), camera, { prioridade: 3 }),
    surpresaAviso: () => tocarAqui(timbres.avisoDeSurpresa(), { prioridade: 7, volume: 0.7 }),
    destrocoCaiu: (e, { camera }) => tocarEm(e, ALCANCE_DO_DESTROCO, timbres.pedacoBateu(), camera, { prioridade: 7 }),
    marcou: () => tocarAqui(timbres.marca(), { prioridade: 6, volume: 0.45 }),
    missaoPronta: () => tocarAqui(timbres.marca(), { prioridade: 6, volume: 0.7 }),
    largouItem: (e, { camera }) => tocarEm(e, RUIDO.coletar, timbres.coleta(), camera, { prioridade: 2 }),
    coleta: (e, { camera }) => tocarEm(e, RUIDO.coletar, timbres.coleta(), camera, { prioridade: 2 }),
    municao: (e, { camera }) => tocarEm(e, RUIDO.coletar, timbres.balas(), camera, { prioridade: 2, volume: 2.5 }),
    maquinaOuviu: (e, { camera }) => tocarEm(e, ALCANCE_DO_ALERTA, timbres.alerta(), camera, { prioridade: 8 }),
    atordoada: (e, { camera }) =>
      tocarEm(e, ALCANCE_DA_MAQUINA, timbres.quedaDaMaquina(), camera, { prioridade: 7 }),
    decolou: (e, { camera }) => tocarEm(NAVE, RUIDO.motor, timbres.decolagem(), camera, { prioridade: 8 }),
  };

  return {
    /** Chame dentro de um clique: antes disso o navegador não deixa tocar. */
    iniciar() {
      if (!ctx) {
        ctx = criarContexto();
        geral = ctx.createGain();
        geral.gain.value = volume;
        const limitador = ctx.createDynamicsCompressor();
        limitador.threshold.value = -8;
        limitador.knee.value = 4;
        limitador.ratio.value = 20;
        limitador.attack.value = 0.002;
        limitador.release.value = 0.18;
        geral.connect(limitador);
        limitador.connect(ctx.destination);
        mundo = ctx.createGain();
        mundo.connect(geral);
        vozes = criarVozes(ctx, mundo);
        musica = criarMusica(ctx, geral); // fora de `mundo`: silenciar() e o voo não mexem nela
        if (querMusica) musica.tocar();
        prepararDisparos();
      }
      return ctx.resume?.();
    },
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      if (!ctx) return;
      vozes.limpar();
      ouvir(visao.camera);
      tocarAmbiente(dt, visao);
      tocarMaquina(dt, visao);
      tocarSifoes(dt, visao);
      tocarBatedores(dt, visao);
      tocarSurpresa(visao);
      tocarLugares(visao);
      respirar(dt, visao);
      pisar(dt, visao);
      voar(dt, visao);
      for (const e of visao.eventos) reagir[e.nome]?.(e, visao);
    },
    /**
     * A música do menu e da base. Pode ser chamada a qualquer hora e quantas vezes for: antes de iniciar(), o
     * pedido fica guardado. Entra e sai devagar, e segue o volume geral.
     * @param {boolean} ligada
     */
    musica(ligada) {
      querMusica = ligada;
      if (ligada) musica?.tocar();
      else musica?.parar();
    },
    /** Muda o volume geral, de 0 a 1, e guarda. Sem valor, só responde qual é. */
    volume(v) {
      if (v === undefined) return volume;
      volume = Math.min(1, Math.max(0, v));
      if (ctx) geral.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
      try {
        memoria?.setItem(CHAVE_DO_VOLUME, String(volume));
      } catch { /* sem armazenamento, vale só para esta página */ }
      return volume;
    },
    /** Extra: cala tudo quando a expedição acaba. O próximo atualizar() recomeça do zero. */
    silenciar() {
      vozes?.fecharTudo();
      continuos = {};
      ajustes = new WeakMap();
      if (voando) mundo?.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
      voando = false;
      destrocoSeg = 0;
      pulsos = new Map();
      folegos.clear();
      asas.clear();
      pedacos.clear();
      insetos = 1;
      camada = null;
      maquina = null;
      andouDesdeOPasso = 0;
      proximaRespiracao = 0;
      correndoSeg = passosCorrendo = 0;
    },
    /** Extra, para teste e depuração. */
    quantasVozes: () => vozes?.quantas() ?? 0,
  };
}
