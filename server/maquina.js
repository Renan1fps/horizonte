// A caçadora: cega, guiada pelo som. Sem rede, sem relógio do sistema e sem Math.random.
// rotY segue a convenção de partida.js: 0 olha para -Z, π olha para +Z.
import { CONFIG } from '../shared/config.js';
import { camadaEm, multiplicadorDaFome } from '../shared/tempo.js';
import { resolverColisao } from '../shared/terreno.js';
import { desviar, porOndeIr } from './rumo.js';

/** @typedef {import('../shared/contratos.js').Ruido} Ruido */
/** @typedef {import('../shared/contratos.js').JogadorEstado} JogadorEstado */

const { maquina: M, arma: ARMA, nave: NAVE, vale: VALE, camadas: CAMADAS, respiro: RESPIRO } = CONFIG;

const VAGAR_ANTES_DE_ESCUTAR_SEG = 15;
const SOM_COLADO = 10; // um som só, a até isto, já vira caçada
const DISTANCIA_DE_VIGIA = 15;
const DISTANCIA_NO_INICIO = 60;
const DISTANCIA_ENTRE_PONTOS = 30;
const CHANCE_DA_CAMADA_DO_SOM = 0.5;
const ESTICA = 2; // m a mais
const GIRO = Math.PI; // rad/s
const CHEGOU = 0.5;
const PRESA_PELA_ISCA_SEG = 1.5 * CONFIG.isca.pulsoSeg; // entre um pulso e outro, nada mais a distrai
// Quem corre já saiu do ponto do último passo quando ela chega. O embalo cobre esse meio segundo.
const EMBALO = M.cacar * CONFIG.ruido.intervaloPassoSeg;
const RAIO_DA_NAVE = NAVE.raio + M.raioCorpo; // o corpo inteiro fica fora
const PRESA = { andou: 0.3, seg: 1.6, desvioSeg: 1, desistirApos: 4, rodeio: 1.5, rodeioSeg: 4.5 };
const VELOCIDADE = { vagar: M.vagar, investigar: M.investigar, cacar: M.cacar, vigiar: M.investigar };

const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const arredondar = (n) => Math.round(n * 1000) / 1000;
const normalizar = (angulo) => Math.atan2(Math.sin(angulo), Math.cos(angulo));

/** O ponto mais perto do pedido em que o corpo cabe: fora de troncos, da nave e das bordas. */
function ondeCabe(x, z) {
  const dx = x - NAVE.x;
  const dz = z - NAVE.z;
  const d = Math.hypot(dx, dz);
  let ponto = { x, z };
  if (d < RAIO_DA_NAVE) {
    ponto = d === 0
      ? { x, z: NAVE.z + RAIO_DA_NAVE }
      : { x: NAVE.x + (dx / d) * RAIO_DA_NAVE, z: NAVE.z + (dz / d) * RAIO_DA_NAVE };
  }
  return resolverColisao(ponto.x, ponto.z, M.raioCorpo);
}

/** O corpo e a cabeça fora dos troncos. Se a cabeça bate, o corpo todo cede. */
function acomodar(x, z, rotY) {
  let p = ondeCabe(x, z);
  for (let i = 0; i < 3; i++) {
    const cabeca = { x: p.x - Math.sin(rotY) * M.cabeca.aFrente, z: p.z - Math.cos(rotY) * M.cabeca.aFrente };
    const livre = resolverColisao(cabeca.x, cabeca.z, M.cabeca.raio);
    if (distancia(livre, cabeca) < 1e-3) break;
    p = ondeCabe(p.x + livre.x - cabeca.x, p.z + livre.z - cabeca.z);
  }
  return p;
}

/** @param {{aleatorio: () => number}} opcoes */
export function criarMaquina({ aleatorio }) {
  const entre = (min, max) => min + (max - min) * aleatorio();
  const lado = () => (aleatorio() * 2 - 1) * (VALE.meiaLargura - M.raioCorpo);
  const sortearInicio = () => ondeCabe(lado(), entre(M.inicio.zMin, M.inicio.zMax));

  let agora = 0;
  let { x, z } = sortearInicio();
  let rotY = entre(-Math.PI, Math.PI);
  let estado = 'vagar';
  let noEstadoSeg = 0;
  let comecou = false;

  let alvo = { x, z };
  let camadaDoSom = null;
  /** @type {Ruido[]} */
  let recebidos = [];
  let ouvidosEm = []; // horas dos sons que contam para a caçada
  let acertosEm = [];
  let ultimoSomEm = 0;
  let distraidaAte = -Infinity; // pela isca
  let ouviu = null; // o som que ela resolveu seguir neste passo
  let grupo = []; // quem ela pode rondar
  let noEmbalo = false; // caçando, já passou do ponto do último som

  let desde = { x, z, seg: 0 }; // para perceber que está presa
  let desvio = { seg: 0, sinal: 1 };
  let contorna = 1; // por que lado ela vem contornando as árvores
  let vezesPresa = 0;
  let rodeio = { x, z, seg: 0 }; // anda, mas em volta do mesmo lugar

  function mudar(novo) {
    if (novo !== estado) noEstadoSeg = 0;
    estado = novo;
    desde = { x, z, seg: 0 };
    rodeio = { x, z, seg: 0 };
    desvio.seg = 0;
    vezesPresa = 0;
  }

  function sortearPonto() {
    const anterior = alvo;
    const daqui = agora < RESPIRO.seg ? RESPIRO.zMin : M.ronda.zMin;
    if (grupo.length > 0 && aleatorio() < M.ronda.chance) {
      const quem = grupo[Math.floor(aleatorio() * grupo.length)];
      const angulo = entre(0, 2 * Math.PI);
      const longe = entre(M.ronda.de, M.ronda.ate);
      const z = Math.min(VALE.zMax, Math.max(daqui, quem.z + Math.cos(angulo) * longe));
      const x = Math.max(-1, Math.min(1, (quem.x + Math.sin(angulo) * longe) / VALE.meiaLargura)) * (VALE.meiaLargura - M.raioCorpo);
      // Num vale estreito, o ponto pode cair em cima da pessoa: aí vale o sorteio de sempre.
      if (distancia({ x, z }, quem) >= M.ronda.de * 0.7) {
        alvo = ondeCabe(x, z);
        return;
      }
    }
    let zMin = agora < RESPIRO.seg ? RESPIRO.zMin : 0;
    let zMax = VALE.zMax;
    if (camadaDoSom !== null && aleatorio() < CHANCE_DA_CAMADA_DO_SOM) {
      const i = CAMADAS.findIndex(({ nome }) => nome === camadaDoSom);
      zMin = Math.min(Math.max(zMin, CAMADAS[i].zMin), (CAMADAS[i + 1]?.zMin ?? VALE.zMax) - 1);
      zMax = CAMADAS[i + 1]?.zMin ?? VALE.zMax;
    }
    do {
      alvo = ondeCabe(lado(), entre(zMin, zMax));
    } while (distancia(alvo, anterior) < DISTANCIA_ENTRE_PONTOS);
  }

  function vagar() {
    sortearPonto();
    mudar('vagar');
  }

  function escutar() {
    mudar('escutar');
    noEstadoSeg = 0;
  }

  function atordoar() {
    acertosEm = [];
    ouvidosEm = [];
    mudar('atordoada');
  }

  /** Julga juntos os sons recebidos desde o passo anterior. */
  function julgarSons(planetaMin) {
    let sons = recebidos;
    recebidos = [];
    if (estado === 'atordoada' || estado === 'vigiar') return;

    const fome = multiplicadorDaFome(planetaMin);
    // A isca prende a atenção: enquanto ela toca, nem passo nem tiro tiram a máquina do caminho.
    const iscas = sons.filter((som) => som.tipo === 'isca' && distancia(som, { x, z }) <= som.alcance * fome);
    if (iscas.length > 0) {
      sons = iscas;
      distraidaAte = agora + PRESA_PELA_ISCA_SEG;
    } else if (agora < distraidaAte) return;
    let melhor = null;
    let maiorSobra = -Infinity;
    for (const som of sons) {
      const sobra = som.alcance * fome - distancia(som, { x, z });
      if (sobra < 0) continue;
      // A sirene do batedor só diz onde olhar: sozinha não vira caçada, mas guia a que já começou.
      if (som.tipo !== 'sirene') ouvidosEm.push(agora);
      if (sobra > maiorSobra) {
        melhor = som;
        maiorSobra = sobra;
      }
    }
    ouvidosEm = ouvidosEm.filter((em) => agora - em <= M.janelaSonsSeg);
    if (!melhor) return;

    ultimoSomEm = agora;
    ouviu = melhor;
    camadaDoSom = camadaEm(melhor.z);
    alvo = ondeCabe(melhor.x, melhor.z);
    noEmbalo = false;
    if (distancia(alvo, { x, z }) <= CHEGOU) {
      escutar(); // já está o mais perto que dá: na borda da nave, por exemplo
    } else if (
      estado === 'cacar' || ouvidosEm.length >= M.sonsParaCacar || distancia(melhor, { x, z }) <= SOM_COLADO
    ) {
      if (estado !== 'cacar') mudar('cacar');
    } else if (estado !== 'investigar') {
      mudar('investigar');
    }
  }

  /** Vira e anda até o alvo. Devolve true ao chegar, ou se desistiu de contornar. */
  function andar(dt) {
    if (distancia(alvo, { x, z }) <= CHEGOU) return true;
    const via = porOndeIr({ x, z }, alvo);
    let rumo = Math.atan2(-(via.x - x), -(via.z - z));
    if (desvio.seg > 0) {
      desvio.seg -= dt;
      rumo += (desvio.sinal * Math.PI) / 2;
    } else {
      const longe = Math.min(M.olha, Math.max(0.5, distancia(via, { x, z }) - 1));
      ({ rumo, lado: contorna } = desviar({ x, z, rumo, longe, folga: M.folga, lado: contorna, alvo }));
    }
    const falta = normalizar(rumo - rotY);
    rotY = normalizar(rotY + Math.sign(falta) * Math.min(Math.abs(falta), GIRO * dt));

    // Só avança para onde olha, e devagar enquanto vira: assim não gira em volta do alvo.
    const alinhada = Math.max(0, Math.cos(normalizar(rumo - rotY)));
    const longe = estado === 'vagar' && grupo.length > 0 && grupo.every((j) => distancia(j, { x, z }) > M.ronda.longe);
    const passo = Math.min((longe ? M.ronda.pressa : VELOCIDADE[estado]) * alinhada * dt, distancia(alvo, { x, z }));
    ({ x, z } = acomodar(x - Math.sin(rotY) * passo, z - Math.cos(rotY) * passo, rotY));

    desde.seg += dt; // dá tempo de uma meia-volta inteira
    if (desde.seg >= PRESA.seg) {
      if (distancia(desde, { x, z }) < PRESA.andou) {
        vezesPresa++;
        desvio = { seg: PRESA.desvioSeg, sinal: vezesPresa % 2 === 1 ? desvio.sinal : -desvio.sinal };
      }
      desde = { x, z, seg: 0 };
    }
    rodeio.seg += dt;
    if (distancia(rodeio, { x, z }) > PRESA.rodeio) rodeio = { x, z, seg: 0 };
    if (rodeio.seg >= PRESA.rodeioSeg) {
      contorna = -contorna; // por aquele lado não deu
      return true;
    }
    return vezesPresa >= PRESA.desistirApos;
  }

  function atacar(jogadores) {
    if (estado !== 'investigar' && estado !== 'cacar') return [];
    let vitima = null;
    let menor = Infinity;
    for (const j of jogadores) {
      const d = distancia(j, { x, z });
      // Ela não sobe nas pedras, mas se estica até quem está em cima: lá também não é refúgio.
      if (j.estado === 'ativo' && d < menor && d <= M.raioAtaque + (j.noAlto ? ESTICA : 0)) {
        vitima = j;
        menor = d;
      }
    }
    if (!vitima) return [];
    const d = menor || 1;
    alvo = ondeCabe(
      vitima.x + ((x - vitima.x) / d) * DISTANCIA_DE_VIGIA,
      vitima.z + ((z - vitima.z) / d) * DISTANCIA_DE_VIGIA,
    );
    ouvidosEm = [];
    mudar('vigiar');
    return [vitima.id];
  }

  return {
    /** @param {Ruido} ruido */
    ouvir(ruido) {
      recebidos.push(ruido);
    },

    acertar() {
      if (estado === 'atordoada') return;
      acertosEm = acertosEm.filter((em) => agora - em <= ARMA.janelaSeg);
      acertosEm.push(agora);
      if (acertosEm.length >= ARMA.acertosParaAtordoar) atordoar();
    },

    /**
     * @param {number} dt
     * @param {{jogadores: Pick<JogadorEstado,'id'|'x'|'z'|'estado'>[], planetaMin:number}} mundo
     * @returns {{derrubados: string[], ouviu: Ruido|null}}
     */
    passo(dt, { jogadores, planetaMin }) {
      grupo = jogadores.filter((j) => j.estado === 'ativo');
      ouviu = null;
      if (!comecou) {
        comecou = true;
        for (let i = 0; i < 100 && jogadores.some((j) => distancia(j, { x, z }) < DISTANCIA_NO_INICIO); i++) {
          ({ x, z } = sortearInicio());
        }
        alvo = { x, z };
        vagar();
      }
      agora += dt;
      noEstadoSeg += dt;
      julgarSons(planetaMin);

      switch (estado) {
        case 'vagar':
          if (noEstadoSeg >= VAGAR_ANTES_DE_ESCUTAR_SEG) escutar();
          else if (andar(dt)) {
            if (rodeio.seg >= PRESA.rodeioSeg) desvio = { seg: 2, sinal: contorna };
            sortearPonto();
            vezesPresa = 0;
            rodeio = { x, z, seg: 0 };
          }
          break;
        case 'escutar':
          if (noEstadoSeg >= M.escutarSeg) vagar();
          break;
        case 'investigar':
          if (andar(dt)) escutar();
          break;
        case 'cacar':
          if (agora - ultimoSomEm >= M.cacarSeg) {
            escutar();
          } else if (andar(dt)) {
            if (noEmbalo) {
              escutar();
            } else {
              noEmbalo = true;
              alvo = ondeCabe(x - Math.sin(rotY) * EMBALO, z - Math.cos(rotY) * EMBALO);
            }
          }
          break;
        case 'vigiar':
          // Os 10 s contam a partir de quando ela para, longe do corpo.
          if (!andar(dt)) noEstadoSeg = 0;
          else if (noEstadoSeg >= M.vigiarSeg) vagar();
          break;
        case 'atordoada':
          if (noEstadoSeg >= ARMA.atordoarSeg) escutar();
          break;
      }
      return { derrubados: atacar(jogadores), ouviu };
    },

    /** No fim, sem chão: vai para onde o buraco negro a leva, girando. `solto` de 0 a 1; `metros` neste passo. */
    arrastar(dt, solto, metros) {
      recebidos = [];
      if (estado !== 'atordoada') atordoar();
      noEstadoSeg = 0;
      rotY = normalizar(rotY + CONFIG.soltos.giro * solto * dt);
      ({ x, z } = ondeCabe(x, z + metros));
    },

    /** @returns {import('../shared/contratos.js').Estado['maquina']} */
    estado() {
      return { x: arredondar(x), z: arredondar(z), rotY: arredondar(rotY), estado };
    },

    /** Só para depuração e testes: leva a máquina a um ponto e recomeça a vagar dali. */
    posicionar(novoX, novoZ) {
      comecou = true;
      ({ x, z } = ondeCabe(novoX, novoZ));
      alvo = { x, z };
      ouvidosEm = [];
      vagar();
    },
  };
}
