// O evento surpresa da partida: no máximo um, com aviso antes. Aqui só o relógio dele; o que muda no vale é da partida.
import { CONFIG } from '../shared/config.js';

const { surpresas: S } = CONFIG;
export const SURPRESAS = ['tempestade', 'destrocos', 'ninho'];
const arredondar = (n) => Math.round(n * 100) / 100;

/**
 * @param {{aleatorio: () => number, tipo?: string|null, emSeg?: number}} opcoes  tipo e emSeg: só em teste; nulo é nenhuma
 */
export function criarSurpresa({ aleatorio, tipo, emSeg }) {
  // Sorteia sempre o mesmo tanto, para a semente valer igual com ou sem troca.
  const [tem, qual, quando] = [aleatorio(), aleatorio(), aleatorio()];
  const escolhida = tipo !== undefined ? tipo : tem < S.chance ? SURPRESAS[Math.floor(qual * SURPRESAS.length)] : null;
  const comeca = emSeg ?? S.entre[0] + quando * (S.entre[1] - S.entre[0]);

  /** @type {'espera'|'aviso'|'agora'|'fim'} */
  let fase = escolhida ? 'espera' : 'fim';
  let restaSeg = 0;
  let lugar = null; // o centro do ninho
  let sifoes = [];
  let premio = []; // os ids do que ficou no ninho
  let alvos = []; // { id, x, z, restaSeg }
  let caidos = 0;
  let proximoEm = 0;

  /** Um ponto perto de alguém, mas não em cima. */
  function mirarPedaco(grupo) {
    const j = grupo[Math.floor(aleatorio() * grupo.length)];
    const [min, max] = S.destrocos.espalha;
    const giro = aleatorio() * Math.PI * 2;
    const longe = min + aleatorio() * (max - min);
    return { x: j.x + Math.sin(giro) * longe, z: j.z + Math.cos(giro) * longe };
  }

  return {
    tipo: escolhida,
    agora: (nome) => fase === 'agora' && escolhida === nome,

    /**
     * @param {number} dt
     * @param {{tSeg:number, pode:boolean, grupo:{x:number,z:number}[], vivos:Set<string>, noChao:Set<string>,
     *   acharNinho:() => {x:number,z:number}, porNoChao:(p:{x:number,z:number}) => {x:number,z:number}}} mundo
     * @returns {{avisou?:boolean, comecou?:boolean, acabou?:boolean, recolhido?:boolean, bateu:{id:string,x:number,z:number,ultimos:number}[], lugar:object|null}}
     */
    passo(dt, { tSeg, pode, grupo, vivos, noChao, acharNinho, porNoChao }) {
      const fez = { bateu: [], lugar };
      if (fase === 'fim') return fez;
      if (fase === 'espera') {
        if (tSeg < comeca) return fez;
        if (!pode) {
          fase = 'fim';
          return fez;
        }
        fase = 'aviso';
        restaSeg = S.avisoSeg;
        if (escolhida === 'ninho') fez.lugar = lugar = acharNinho();
        return { ...fez, avisou: true };
      }
      // Já avisado, o motor ligado o cancela; já começado, vai até o fim.
      if (fase === 'aviso') {
        restaSeg -= dt;
        if (!pode) {
          fase = 'fim';
          return { ...fez, acabou: true };
        }
        if (restaSeg > 1e-9) return fez;
        fase = 'agora';
        restaSeg = escolhida === 'ninho' ? null : S[escolhida].duraSeg;
        return { ...fez, comecou: true };
      }

      if (escolhida === 'ninho') {
        sifoes = sifoes.filter((id) => vivos.has(id));
        const recolhido = !premio.some((id) => noChao.has(id));
        if (sifoes.length > 0 && !recolhido) return fez;
        fase = 'fim';
        return { ...fez, acabou: true, recolhido };
      }
      restaSeg = Math.max(0, restaSeg - dt);
      if (escolhida === 'destrocos') {
        const { quantos, duraSeg, marcaSeg } = S.destrocos;
        proximoEm = Math.max(0, proximoEm - dt); // sem ninguém fora da nave, espera; não acumula
        if (caidos + alvos.length < quantos && proximoEm <= 1e-9 && grupo.length > 0) {
          proximoEm = (duraSeg - marcaSeg - 1) / quantos;
          alvos.push({ id: `d${caidos + alvos.length}`, ...porNoChao(mirarPedaco(grupo)), restaSeg: marcaSeg });
        }
        for (const a of alvos) a.restaSeg -= dt;
        for (const { id, x, z } of alvos.filter((a) => a.restaSeg <= 1e-9)) fez.bateu.push({ id, x, z, ultimos: quantos - ++caidos });
        alvos = alvos.filter((a) => a.restaSeg > 1e-9);
      }
      if (restaSeg <= 1e-9 && alvos.length === 0) {
        fase = 'fim';
        fez.acabou = true;
      }
      return fez;
    },

    /** Quem vive no ninho e o que há nele. Acaba quando morrem todos ou quando levam tudo. */
    habitar(ids, coisas) {
      sifoes = ids;
      premio = coisas;
    },

    /** @returns {import('../shared/contratos.js').Surpresa|null} */
    estado() {
      if (fase !== 'aviso' && fase !== 'agora') return null;
      return {
        tipo: escolhida,
        fase,
        restaSeg: restaSeg === null ? null : arredondar(Math.max(0, restaSeg)),
        ...(lugar && { x: arredondar(lugar.x), z: arredondar(lugar.z) }),
        ...(escolhida === 'ninho' && { sifoes }),
        ...(escolhida === 'destrocos' && {
          alvos: alvos.map(({ id, x, z, restaSeg: falta }) => ({ id, x: arredondar(x), z: arredondar(z), restaSeg: arredondar(falta) })),
        }),
      };
    },
  };
}
