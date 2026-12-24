// O batedor: a sirene que voa. Não ouve nem ataca. Ronda alto e enxerga à frente; ao ver alguém, para no ar e
// chama os outros até perder a pessoa de vista. Sem rede, sem relógio do sistema e sem Math.random.
import { cobertoPor } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { OBSTACULOS, altura, resolverColisao } from '../shared/terreno.js';
import { desviar } from './rumo.js';

const { batedor: B, nave: NAVE, vale: VALE } = CONFIG;

const CHEGOU = 3;
const DESISTE_DO_PONTO_SEG = 25;
const OLHOS = { pe: 1.6, correndo: 1.6, agachado: 1 };

const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const arredondar = (n) => Math.round(n * 100) / 100;
const normalizar = (angulo) => Math.atan2(Math.sin(angulo), Math.cos(angulo));

const POR_Z = [...OBSTACULOS].sort((a, b) => a.z - b.z);

/** O primeiro da fila com esse z ou mais. */
function aPartirDe(z) {
  let [de, ate] = [0, POR_Z.length];
  while (de < ate) {
    const meio = (de + ate) >> 1;
    if (POR_Z[meio].z < z) de = meio + 1;
    else ate = meio;
  }
  return de;
}

/** Pura. Nada entre os dois pontos {x, y, z}: nem tronco, nem pedra, nem parede. */
export function linhaLivre(de, ate) {
  const [dx, dy, dz] = [ate.x - de.x, ate.y - de.y, ate.z - de.z];
  const plano = dx * dx + dz * dz || 1e-9;
  const [zMin, zMax] = [Math.min(de.z, ate.z) - 3, Math.max(de.z, ate.z) + 3];
  for (let i = aPartirDe(zMin); i < POR_Z.length && POR_Z[i].z <= zMax; i++) {
    const o = POR_Z[i];
    const t = Math.min(1, Math.max(0, ((o.x - de.x) * dx + (o.z - de.z) * dz) / plano));
    if (Math.hypot(de.x + dx * t - o.x, de.z + dz * t - o.z) < o.raio && de.y + dy * t < (o.topo ?? Infinity)) return false;
  }
  return true;
}

/** Debaixo de um teto ninguém é visto de cima, nem na beira dele. */
export const escondido = ({ x, z }) => cobertoPor(x, z) !== null;

/** @param {{x:number, z:number, aleatorio: () => number, pertoDoGrupo?: number}} opcoes */
export function criarBatedor({ x: inicioX, z: inicioZ, aleatorio, pertoDoGrupo = B.pertoDoGrupo.at(-1) }) {
  const entre = (min, max) => min + (max - min) * aleatorio();
  let { x, z } = { x: inicioX, z: inicioZ };
  let y = altura(z) + B.voa;
  let rotY = entre(-Math.PI, Math.PI);
  /** @type {'rondar'|'avisar'} */
  let estado = 'rondar';
  let quem = null;
  let vendoSeg = 0; // quanto já viu de quem ainda não denunciou
  let semVerSeg = 0;
  let descansaSeg = 0;
  let chamaEm = 0;
  let avisandoSeg = 0;
  let alvo = { x, z };
  let noPontoSeg = Infinity; // sorteia um ponto já no primeiro passo
  let contorna = 1;

  /** Quase sempre perto do grupo, sem saber onde cada um está. */
  function sortearPonto(grupo, zMin) {
    const perto = grupo.length > 0 && aleatorio() < pertoDoGrupo ? grupo[Math.floor(aleatorio() * grupo.length)] : null;
    const pz = perto ? perto.z + entre(-B.ronda, B.ronda) : entre(zMin, B.zMax);
    alvo = resolverColisao(entre(-1, 1) * (VALE.meiaLargura - 8), Math.min(B.zMax, Math.max(zMin, pz)), B.folga);
    noPontoSeg = 0;
  }

  function virar(para, dt) {
    const falta = normalizar(para - rotY);
    rotY = normalizar(rotY + Math.sign(falta) * Math.min(Math.abs(falta), B.giro * dt));
  }

  /** Vê para a frente e para baixo. Quem ele já denunciou, acompanha com a cabeça, de um pouco mais longe. */
  function ve(j) {
    if (j.estado !== 'ativo' || escondido(j) || distancia(j, NAVE) < B.longeDaNave) return false;
    const d = distancia(j, { x, z });
    const seguindo = estado === 'avisar' && j.id === quem;
    if (d > (B.ve[j.postura] ?? B.ve.pe) * (seguindo ? 1.25 : 1)) return false;
    if (!seguindo && d > 1 && Math.abs(normalizar(Math.atan2(-(j.x - x), -(j.z - z)) - rotY)) > B.cone) return false;
    return linhaLivre({ x, y, z }, { x: j.x, y: altura(j.z) + (OLHOS[j.postura] ?? OLHOS.pe), z: j.z });
  }

  return {
    /**
     * @param {number} dt
     * @param {{id:string,x:number,z:number,estado:string,postura:string}[]} jogadores
     * @param {number} [zMin]  daqui para cima ele não ronda
     * @returns {{viu:string|null, perdeu:string|null, chama:{x:number,z:number}|null}}
     */
    passo(dt, jogadores, zMin = B.zMin) {
      const fez = { viu: null, perdeu: null, chama: null };
      descansaSeg = Math.max(0, descansaSeg - dt);

      if (estado === 'avisar') {
        const j = jogadores.find(({ id }) => id === quem);
        avisandoSeg += dt;
        if (avisandoSeg < B.folegoSeg && j && ve(j)) {
          semVerSeg = 0;
          virar(Math.atan2(-(j.x - x), -(j.z - z)), dt);
          chamaEm -= dt;
          if (chamaEm <= 1e-9) {
            chamaEm += B.chamaCadaSeg;
            fez.chama = { x: j.x, z: j.z };
          }
        } else {
          semVerSeg += dt;
          if (semVerSeg >= B.esqueceSeg || avisandoSeg >= B.folegoSeg) {
            fez.perdeu = quem;
            estado = 'rondar';
            quem = null;
            vendoSeg = 0;
            descansaSeg = B.descansaSeg;
            noPontoSeg = Infinity;
          }
        }
      } else {
        const visto = descansaSeg > 0 ? null : jogadores.filter(ve).sort((a, b) => distancia(a, { x, z }) - distancia(b, { x, z }))[0];
        vendoSeg = visto ? vendoSeg + dt : Math.max(0, vendoSeg - dt);
        if (visto && vendoSeg >= B.reparaSeg) {
          estado = 'avisar';
          quem = fez.viu = visto.id;
          semVerSeg = avisandoSeg = 0;
          chamaEm = B.chamaDepoisSeg;
        } else if (visto) {
          virar(Math.atan2(-(visto.x - x), -(visto.z - z)), dt); // desconfiou: para e encara
        } else {
          noPontoSeg += dt;
          if (noPontoSeg > DESISTE_DO_PONTO_SEG || distancia(alvo, { x, z }) < CHEGOU) {
            sortearPonto(jogadores.filter((j) => j.estado === 'ativo'), zMin);
          }
          const reto = Math.atan2(-(alvo.x - x), -(alvo.z - z));
          const { rumo, lado } = desviar({ x, z, rumo: reto, longe: Math.min(8, distancia(alvo, { x, z })), folga: B.folga, lado: contorna });
          contorna = lado;
          virar(rumo, dt);
          const anda = B.voo * Math.max(0.15, Math.cos(normalizar(rumo - rotY))) * dt;
          ({ x, z } = resolverColisao(x - Math.sin(rotY) * anda, z - Math.cos(rotY) * anda, B.folga));
        }
      }
      y += (altura(z) + B.voa - y) * (1 - Math.exp(-dt * 1.5));
      return fez;
    },

    /** No fim, sem ar que o segure: vai com os outros para o Fundo. */
    arrastar(dt, solto, metros) {
      estado = 'rondar';
      quem = null;
      rotY = normalizar(rotY + CONFIG.soltos.giro * 1.3 * solto * dt);
      ({ x, z } = resolverColisao(x, z + metros, B.folga));
      y += (altura(z) + B.voa + CONFIG.soltos.sifaoErgue * solto - y) * (1 - Math.exp(-dt * 1.5));
    },

    /** @returns {Omit<import('../shared/contratos.js').EstadoBatedor, 'id'>} */
    estado: () => ({ x: arredondar(x), y: arredondar(y), z: arredondar(z), rotY: arredondar(rotY), estado, ...(quem && { quem }) }),

    /** Só para depuração e testes. */
    posicionar(novoX, novoZ, novoRotY = rotY) {
      ({ x, z } = resolverColisao(novoX, novoZ, B.folga));
      y = altura(z) + B.voa;
      rotY = novoRotY;
      estado = 'rondar';
      quem = null;
      vendoSeg = descansaSeg = 0;
    },
  };
}
