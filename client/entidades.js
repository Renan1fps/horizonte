// Tudo o que se mexe ou se pega. Lê só a Visao; os modelos ficam em modelos/.
import { CONFIG } from '../shared/config.js';
import { altura } from '../shared/terreno.js';
import { criarAmigos } from './modelos/amigo.js';
import { criarEfeitos } from './modelos/efeitos.js';
import { criarGuincho, criarNave, criarNucleo } from './modelos/lugares.js';
import { criarMaquinaVisivel } from './modelos/maquina.js';
import { criarObjetos } from './modelos/objetos.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const ALTURA_DO_TIRO = 1.45;
const MEIO_DA_MAQUINA = 1.7;

/** @param {{scene: import('three').Scene}} opcoes */
export function criarEntidades({ scene }) {
  const amigos = criarAmigos({ scene });
  const maquina = criarMaquinaVisivel({ scene });
  const objetos = criarObjetos({ scene });
  const nave = criarNave({ scene });
  const guincho = criarGuincho({ scene });
  const nucleo = criarNucleo({ scene });
  const efeitos = criarEfeitos({ scene });
  let relogio = 0;

  const noChao = (e, acima) => ({ x: e.x, y: altura(e.z) + acima, z: e.z });
  const reagir = {
    tiro: (e) => efeitos.tiro({ ...noChao(e, ALTURA_DO_TIRO), ...e.dados }, CONFIG.arma.alcance),
    acerto: (e) => efeitos.acerto(noChao(e, MEIO_DA_MAQUINA)),
    isca: (e) => efeitos.isca(noChao(e, 0)),
    aceno(e) {
      amigos.acenar(e.autor);
      efeitos.aceno(noChao(e, 2));
    },
    decolou: () => nave.decolar(),
  };

  return {
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      relogio += dt;
      const { estado, eventos, camera } = visao;
      amigos.atualizar(dt, visao, camera);
      maquina.atualizar(dt, estado.maquina);
      objetos.atualizar(visao);
      guincho.atualizar(estado.guincho.pos, relogio);
      nucleo.atualizar(visao, relogio);
      for (const e of eventos) reagir[e.nome]?.(e);
      if (nave.atualizar(dt, estado, relogio)) efeitos.motor(dt, nave.bocais(), altura(CONFIG.nave.z));
      efeitos.atualizar(dt);
    },
    /** Extra: tira tudo da cena e libera a memória, para começar outra expedição. */
    destruir() {
      for (const parte of [amigos, maquina, objetos, nave, guincho, nucleo, efeitos]) parte.destruir();
    },
  };
}
