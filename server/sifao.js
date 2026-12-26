// O sifão: pequeno, surdo e atraído por quem respira. Não derruba ninguém: chega perto e suga o ar.
// Sem rede, sem relógio do sistema e sem Math.random. rotY como em partida.js: 0 olha para -Z.
import { CONFIG } from '../shared/config.js';
import { resolverColisao } from '../shared/terreno.js';
import { desviar, porOndeIr } from './rumo.js';

const { sifao: S, nave: NAVE, vale: VALE } = CONFIG;

const GIRO = Math.PI * 1.4; // rad/s
const CHEGOU = 0.6;
const PRESO = { seg: 0.8, andou: 0.25, desvioSeg: 0.9 };
const LONGE_DA_NAVE = NAVE.raio + S.recuoDaNave;

const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const arredondar = (n) => Math.round(n * 100) / 100; // são até 14, 20 vezes por segundo
const normalizar = (angulo) => Math.atan2(Math.sin(angulo), Math.cos(angulo));

/** Até onde ele sente a respiração de alguém. Agachado se respira baixo; correndo, alto. */
export const alcanceDoFaro = (postura) => S.faro[postura] ?? S.faro.pe;

/** @param {{x:number, z:number, aleatorio: () => number}} opcoes */
export function criarSifao({ x: inicioX, z: inicioZ, aleatorio }) {
  const entre = (min, max) => min + (max - min) * aleatorio();
  let ninho = { x: inicioX, z: inicioZ };
  let casa = null; // { x, z, raio }: do ninho surpresa, de onde ele não se muda
  let { x, z } = ninho;
  let rotY = entre(-Math.PI, Math.PI);
  /** @type {import('../shared/contratos.js').EstadoSifao} */
  let estado = 'vagar';
  let noEstadoSeg = 0;
  let quem = null; // id de quem ele segue
  let sumiuSeg = 0;
  let sugou = 0; // % de ar nesta refeição
  let alvo = { x, z };
  let desde = { x, z, seg: 0 };
  let desvio = { seg: 0, sinal: 1 };
  let contorna = 1;
  let chamadoSeg = 0; // vai até onde a sirene do batedor mandou

  function mudar(novo) {
    if (novo !== estado) noEstadoSeg = 0;
    estado = novo;
  }

  function sortearPonto(centro, de, ate) {
    const angulo = entre(0, 2 * Math.PI);
    const longe = entre(de, ate);
    alvo = resolverColisao(
      centro.x + Math.sin(angulo) * longe,
      Math.min(VALE.zMax, Math.max(LONGE_DA_NAVE + NAVE.z, centro.z + Math.cos(angulo) * longe)),
      S.folga,
    );
  }

  /** Ronda em volta do ninho, que de vez em quando muda: ninguém decora onde ele fica. */
  function rondar() {
    if (casa) return sortearPonto(casa, 1, casa.raio);
    if (aleatorio() < S.mudaDeNinho) {
      sortearPonto({ x, z }, S.territorio, S.territorio * 2.5);
      // Não vai longe de onde nasceu: o vale inteiro continua com os seus.
      ninho = { x: alvo.x, z: Math.min(S.zMax, inicioZ + S.territorio * 1.5, Math.max(S.zMin, inicioZ - S.territorio * 1.5, alvo.z)) };
    }
    sortearPonto(ninho, 5, S.territorio);
  }

  function andar(dt, velocidade, ate = CHEGOU) {
    if (distancia(alvo, { x, z }) <= ate) return true;
    const via = porOndeIr({ x, z }, alvo);
    let rumo = Math.atan2(-(via.x - x), -(via.z - z));
    if (desvio.seg > 0) {
      desvio.seg -= dt;
      rumo += desvio.sinal * 1.3;
    } else {
      const longe = Math.min(S.olha, Math.max(0.4, distancia(via, { x, z }) - 0.6));
      ({ rumo, lado: contorna } = desviar({ x, z, rumo, longe, folga: S.folga, lado: contorna, alvo }));
    }
    const falta = normalizar(rumo - rotY);
    rotY = normalizar(rotY + Math.sign(falta) * Math.min(Math.abs(falta), GIRO * dt));
    const passo = velocidade * Math.max(0, Math.cos(normalizar(rumo - rotY))) * dt;
    ({ x, z } = resolverColisao(x - Math.sin(rotY) * passo, z - Math.cos(rotY) * passo, S.folga));
    desde.seg += dt;
    if (desde.seg >= PRESO.seg) {
      if (distancia(desde, { x, z }) < PRESO.andou) desvio = { seg: PRESO.desvioSeg, sinal: -desvio.sinal };
      desde = { x, z, seg: 0 };
    }
    return false;
  }

  /** O mais perto entre os que ele sente. Quem já é seguido é sentido um pouco mais longe. */
  function farejar(jogadores) {
    let melhor = null;
    let menor = Infinity;
    for (const j of jogadores) {
      if (j.estado !== 'ativo' || j.ar <= 0 || distancia(j, NAVE) < LONGE_DA_NAVE) continue;
      const d = distancia(j, { x, z });
      if (d <= alcanceDoFaro(j.postura) * (j.id === quem ? 1.3 : 1) && d < menor) {
        melhor = j;
        menor = d;
      }
    }
    return melhor;
  }

  function vagar() {
    quem = null;
    chamadoSeg = 0;
    mudar('vagar');
    rondar();
  }

  return {
    /** A sirene do batedor. Quem já segue alguém, suga ou está farto não liga. */
    chamar({ x: ondeX, z: ondeZ }) {
      if (quem || (estado !== 'vagar' && estado !== 'seguir')) return;
      chamadoSeg = S.chamadoSeg;
      alvo = resolverColisao(ondeX, ondeZ, S.folga);
    },

    /** Fica por ali: persegue quem chega perto, e volta quando o perde. Sem lugar, fica livre. @param {{x:number,z:number,raio:number}|null} lugar */
    morar(lugar) {
      casa = lugar;
      if (!lugar) return;
      inicioZ = lugar.z; // solto depois, é daqui que ele é
      ninho = { x: lugar.x, z: lugar.z };
      if (!quem && estado === 'vagar') rondar();
    },

    /** Um tiro que acertou e não matou: ele encolhe por um instante. */
    acertar() {
      sugou = 0;
      mudar('ferido');
      noEstadoSeg = 0;
    },

    /**
     * @param {number} dt
     * @param {{id:string,x:number,z:number,estado:string,postura:string,ar:number}[]} jogadores
     * @returns {{sugando:string|null, ar:number, comecou:boolean}} de quem tirou, e quantos % de ar
     */
    passo(dt, jogadores) {
      noEstadoSeg += dt;
      const nada = { sugando: null, ar: 0, comecou: false };
      if (estado === 'ferido') {
        if (noEstadoSeg >= S.feridoSeg) mudar(quem ? 'seguir' : 'vagar');
        return nada;
      }
      if (estado === 'saciado') {
        if (andar(dt, S.fugir)) casa ? rondar() : sortearPonto({ x, z }, 15, 30);
        if (noEstadoSeg >= S.saciadoSeg) vagar();
        return nada;
      }

      const presa = farejar(jogadores);
      if (!presa) {
        sumiuSeg += dt;
        if (quem && sumiuSeg < S.esqueceSeg) {
          mudar('seguir'); // vai até onde sentiu por último
          andar(dt, S.seguir);
        } else if (quem) vagar();
        else if (chamadoSeg > 0) {
          chamadoSeg -= dt;
          mudar('seguir');
          if (andar(dt, S.seguir) || chamadoSeg <= 0) vagar();
        } else if (andar(dt, casa && distancia(casa, { x, z }) > casa.raio * 1.5 ? S.seguir : S.vagar)) rondar();
        return nada;
      }
      sumiuSeg = 0;
      quem = presa.id;
      alvo = { x: presa.x, z: presa.z };
      const d = distancia(presa, { x, z });
      if (d > (estado === 'sugar' ? S.soltaA : S.sugaA)) {
        mudar('seguir');
        andar(dt, S.seguir);
        return nada;
      }
      const comecou = estado !== 'sugar';
      mudar('sugar');
      const falta = normalizar(Math.atan2(-(presa.x - x), -(presa.z - z)) - rotY);
      rotY = normalizar(rotY + Math.sign(falta) * Math.min(Math.abs(falta), GIRO * dt));
      const ar = Math.min(presa.ar, S.arPorSeg * dt);
      sugou += ar;
      if (sugou >= S.refeicao) {
        sugou = 0;
        quem = null;
        mudar('saciado');
        // Foge para longe de quem acabou de sugar.
        const longe = 25 / (d || 1);
        alvo = resolverColisao(x + (x - presa.x) * longe, z + (z - presa.z) * longe, S.raioCorpo);
      }
      return { sugando: presa.id, ar, comecou };
    },

    /** No fim, sem chão. `solto` de 0 a 1; `metros` neste passo. */
    arrastar(dt, solto, metros) {
      mudar('ferido');
      quem = null;
      rotY = normalizar(rotY + CONFIG.soltos.giro * 1.6 * solto * dt);
      ({ x, z } = resolverColisao(x, z + metros, S.folga));
    },

    estado: () => ({ x: arredondar(x), z: arredondar(z), rotY: arredondar(rotY), estado }),

    /** Só para depuração e testes. */
    posicionar(novoX, novoZ) {
      ({ x, z } = resolverColisao(novoX, novoZ, S.raioCorpo));
      ninho = { x, z };
      vagar();
    },
  };
}
