// Tudo o que se mexe ou se pega. Lê só a Visao; os modelos ficam em modelos/.
import { CONFIG } from '../shared/config.js';
import { altura } from '../shared/terreno.js';
import { criarAmigos } from './modelos/amigo.js';
import { criarArmaNaMao } from './modelos/arma.js';
import { criarEfeitos } from './modelos/efeitos.js';
import { criarGuincho, criarNave, criarNucleo } from './modelos/lugares.js';
import { criarMaquinaVisivel } from './modelos/maquina.js';
import { criarObjetos } from './modelos/objetos.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const ALTURA_DO_TIRO = 1.45;
const MEIO_DA_MAQUINA = 1.75;

/** @param {{scene: import('three').Scene}} opcoes */
export function criarEntidades({ scene }) {
  const amigos = criarAmigos({ scene });
  const maquina = criarMaquinaVisivel({ scene });
  const objetos = criarObjetos({ scene });
  const nave = criarNave({ scene });
  const guincho = criarGuincho({ scene });
  const nucleo = criarNucleo({ scene });
  const efeitos = criarEfeitos({ scene });
  const arma = criarArmaNaMao({ scene });
  let faiscaSeg = 0;
  let relogio = 0;

  const noChao = (e, acima) => ({ x: e.x, y: altura(e.z) + acima, z: e.z });
  const reagir = {
    tiro(e, { meuId, camera }) {
      if (e.autor !== meuId) {
        amigos.atirar(e.autor);
        efeitos.tiro({ ...noChao(e, ALTURA_DO_TIRO), ...e.dados }, CONFIG.arma.alcance);
        return;
      }
      // O meu sai do cano que estou vendo e vai até onde o olhar aponta.
      arma.atirar();
      const boca = arma.boca();
      const { rotY, rotX } = e.dados;
      const longe = CONFIG.arma.alcance;
      const dx = camera.x - Math.sin(rotY) * Math.cos(rotX) * longe - boca.x;
      const dy = camera.y + Math.sin(rotX) * longe - boca.y;
      const dz = camera.z - Math.cos(rotY) * Math.cos(rotX) * longe - boca.z;
      efeitos.tiro({ x: boca.x, y: boca.y, z: boca.z, rotY: Math.atan2(-dx, -dz), rotX: Math.atan2(dy, Math.hypot(dx, dz)), meu: true }, longe);
    },
    acerto(e) {
      maquina.acertar();
      efeitos.acerto(noChao(e, MEIO_DA_MAQUINA));
    },
    caiu(e) {
      if (e.dados?.motivo === 'maquina') maquina.atacar(e);
    },
    maquinaOuviu: () => maquina.ouvir(),
    atordoada: (e) => efeitos.choque(noChao(e, 1), 40),
    isca: (e) => efeitos.isca(noChao(e, 0)),
    aceno(e) {
      amigos.acenar(e.autor);
      efeitos.aceno(noChao(e, 2));
    },
  };

  return {
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      relogio += dt;
      const { estado, eventos, camera } = visao;
      arma.atualizar(dt, visao);
      amigos.atualizar(dt, visao, camera);
      maquina.atualizar(dt, estado.maquina, estado.jogadores);
      if (estado.maquina.estado === 'atordoada' && (faiscaSeg -= dt) <= 0) {
        faiscaSeg = 0.12 + Math.random() * 0.25;
        efeitos.choque(noChao(estado.maquina, 0.9), 9);
      }
      objetos.atualizar(visao);
      guincho.atualizar(estado.guincho.pos, relogio);
      nucleo.atualizar(visao, relogio);
      for (const e of eventos) reagir[e.nome]?.(e, visao);
      if (nave.atualizar(dt, visao, relogio)) efeitos.motor(dt, nave.bocais(), altura(CONFIG.nave.z));
      efeitos.atualizar(dt);
    },
    /** Extra: tira tudo da cena e libera a memória, para começar outra expedição. */
    destruir() {
      for (const parte of [amigos, maquina, objetos, nave, guincho, nucleo, efeitos, arma]) parte.destruir();
    },
  };
}
