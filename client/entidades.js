// Tudo o que se mexe ou se pega. Lê só a Visao; os modelos ficam em modelos/.
import { CONFIG } from '../shared/config.js';
import { validarArma } from '../shared/economia.js';
import { altura } from '../shared/terreno.js';
import { criarAmigos } from './modelos/amigo.js';
import { criarArmaNaMao } from './modelos/arma.js';
import { criarArremesso } from './modelos/arremesso.js';
import { criarBatedor, geometriaDoBatedor } from './modelos/batedor.js';
import { criarCabanas } from './modelos/cabanas.js';
import { criarEfeitos } from './modelos/efeitos.js';
import { criarGuincho, criarNave, criarNucleo } from './modelos/lugares.js';
import { criarMaquinaVisivel, geometriaDaMaquina } from './modelos/maquina.js';
import { criarMarcas } from './modelos/marcas.js';
import { criarMunicoes } from './modelos/municao.js';
import { criarObjetos } from './modelos/objetos.js';
import { geometriaDoSifao, criarSifaoVisivel, presaDe } from './modelos/sifao.js';
import { criarSurpresas } from './modelos/surpresas.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const ALTURA_DO_TIRO = 1.45;
const MEIO_DA_MAQUINA = 1.75;
const AINDA_E_ELA = 8; // m entre a máquina que se via e o corpo: é a mesma, que cai ali
const FUMEGA_SEG = 25; // depois de morta
const CAIR_LEVA_SEG = 2; // o batedor, lá de cima
const VIDA_BAIXA = 0.5;
const LUNETA_APARECE_SEG = 0.16;
const DE_LONGE = 0.45; // dos lados de cada peça

/** @param {{scene: import('three').Scene}} opcoes */
export function criarEntidades({ scene }) {
  const amigos = criarAmigos({ scene });
  const daMaquina = { perto: geometriaDaMaquina(), longe: geometriaDaMaquina(DE_LONGE) };
  const doSifao = { perto: geometriaDoSifao(), longe: geometriaDoSifao(DE_LONGE), vulto: geometriaDoSifao(DE_LONGE, { vulto: true }) };
  const doBatedor = { perto: geometriaDoBatedor(), longe: geometriaDoBatedor(DE_LONGE), vulto: geometriaDoBatedor(DE_LONGE, { vulto: true }) };
  let maquina = criarMaquinaVisivel({ scene, geometrias: daMaquina });
  let maquinaVista = null; // onde ela estava no último quadro em que vivia
  const sifoes = new Map(); // id -> modelo, vivo
  const batedores = new Map(); // id -> modelo, vivo
  // O primeiro já espera escondido: cena.js prepara o material dele antes de a partida começar.
  let deReserva = criarBatedor({ scene, geometrias: doBatedor });
  deReserva.esconder();
  const novoBatedor = () => {
    const modelo = deReserva ?? criarBatedor({ scene, geometrias: doBatedor });
    deReserva = null;
    return modelo;
  };
  const corpos = new Map(); // id -> { modelo, corpo }
  const objetos = criarObjetos({ scene });
  const municoes = criarMunicoes({ scene });
  const cabanas = criarCabanas({ scene });
  const marcas = criarMarcas({ scene });
  const surpresas = criarSurpresas({ scene });
  const nave = criarNave({ scene });
  const guincho = criarGuincho({ scene });
  const nucleo = criarNucleo({ scene });
  const efeitos = criarEfeitos({ scene });
  const arma = criarArmaNaMao({ scene });
  const arremesso = criarArremesso({ scene });
  let faiscaSeg = 0;
  let fumacaSeg = 0;
  let sucoSeg = 0;
  let relogio = 0;
  let lunetaSeg = 0;

  const noChao = (e, acima) => ({ x: e.x, y: altura(e.z) + acima, z: e.z });
  const leve = (e) => CONFIG.armas[e.dados?.arma]?.automatica === true; // uma de várias balas
  const alcanceDo = (e) => CONFIG.armas[validarArma(e.dados?.arma)].alcance;
  const reagir = {
    tiro(e, { meuId, camera }) {
      if (e.autor !== meuId) {
        amigos.atirar(e.autor);
        efeitos.tiro({ ...noChao(e, ALTURA_DO_TIRO), ...e.dados, leve: leve(e) }, alcanceDo(e));
        return;
      }
      // O meu sai do cano que estou vendo e vai até onde o olhar aponta.
      arma.atirar(leve(e), e.dados?.silenciado === true);
      const boca = arma.boca();
      const { rotY, rotX } = e.dados;
      const longe = alcanceDo(e);
      const dx = camera.x - Math.sin(rotY) * Math.cos(rotX) * longe - boca.x;
      const dy = camera.y + Math.sin(rotX) * longe - boca.y;
      const dz = camera.z - Math.cos(rotY) * Math.cos(rotX) * longe - boca.z;
      efeitos.tiro({ x: boca.x, y: boca.y, z: boca.z, rotY: Math.atan2(-dx, -dz), rotX: Math.atan2(dy, Math.hypot(dx, dz)), meu: true, leve: leve(e) }, longe);
    },
    acerto(e) {
      if (e.dados?.tipo === 'batedor') {
        const alvo = batedores.get(e.dados.id) ?? corpos.get(e.dados.id)?.modelo;
        alvo?.acertar();
        if (alvo) efeitos.acerto({ x: alvo.onde.x, y: alvo.onde.y, z: alvo.onde.z, leve: leve(e) });
        return;
      }
      const sifao = e.dados?.tipo === 'sifao';
      if (sifao) sifoes.get(e.dados.id)?.acertar();
      else maquina.acertar();
      efeitos.acerto({ ...noChao(e, (sifao ? CONFIG.sifao.centro : MEIO_DA_MAQUINA) + (e.dados?.ergue ?? 0)), leve: leve(e) });
    },
    caiu(e) {
      if (e.dados?.motivo === 'maquina') maquina.atacar(e);
    },
    maquinaOuviu: () => maquina.ouvir(),
    atordoada: (e) => efeitos.choque(noChao(e, 1), 40),
    monstroMorreu(e) {
      if (e.dados.tipo === 'sifao') efeitos.estouro(noChao(e, CONFIG.sifao.centro));
      else if (e.dados.tipo === 'batedor') {
        const { onde } = batedores.get(e.dados.id) ?? corpos.get(e.dados.id)?.modelo ?? {};
        if (onde) efeitos.choque({ x: onde.x, y: onde.y, z: onde.z }, 50);
      } else efeitos.choque(noChao(e, 1.4), 70);
    },
    destrocoCaiu(e) {
      surpresas.bater(e);
      efeitos.acerto(noChao(e, 0.4));
      for (let i = 0; i < 16; i++) efeitos.fumegar(noChao(e, 0.2 + (i % 4) * 0.5));
    },
    iscaLancada: (e) => arremesso.lancar(e),
    isca: (e) => efeitos.isca(noChao(e, 0)),
    aceno(e) {
      amigos.acenar(e.autor);
      efeitos.aceno(noChao(e, 2));
    },
  };

  /** Quem morreu cai onde está e vira corpo; quem entra depois já o encontra no chão. */
  function mostrarCorpos(dt, { estado, mundo, camera }) {
    for (const corpo of mundo.corpos ?? []) {
      if (corpos.has(corpo.id)) continue;
      let modelo;
      if (corpo.tipo === 'sifao') {
        modelo = sifoes.get(corpo.id) ?? criarSifaoVisivel({ scene, geometrias: doSifao });
        sifoes.delete(corpo.id);
      } else if (corpo.tipo === 'batedor') {
        const vivo = batedores.get(corpo.id);
        modelo = vivo ?? novoBatedor();
        batedores.delete(corpo.id);
        corpos.set(corpo.id, { modelo, corpo: { ...corpo, estado: 'morto', assentado: !vivo && estado.tSeg - corpo.em > CAIR_LEVA_SEG } });
        continue;
      } else if (maquinaVista && Math.hypot(maquinaVista.x - corpo.x, maquinaVista.z - corpo.z) < AINDA_E_ELA) {
        modelo = maquina;
        maquina = criarMaquinaVisivel({ scene, geometrias: daMaquina });
        maquinaVista = null;
      } else modelo = criarMaquinaVisivel({ scene, geometrias: daMaquina });
      corpos.set(corpo.id, { modelo, corpo });
    }
    for (const [id, { modelo, corpo }] of corpos) {
      if (!mundo.corpos?.some((c) => c.id === id)) {
        modelo.destruir();
        corpos.delete(id);
      } else if (corpo.tipo === 'batedor') {
        if (modelo.atualizar(dt, corpo, camera)) efeitos.choque(noChao(corpo, 0.3), 45);
      } else if (corpo.tipo === 'sifao') modelo.atualizar(dt, { ...corpo, estado: 'morto' }, null, camera);
      else modelo.atualizar(dt, { ...corpo, estado: 'morta' }, [], camera);
    }
  }

  function mostrarSifoes(dt, { estado, meuId, eu, camera }) {
    const vivos = estado.sifoes ?? [];
    for (const [id, modelo] of sifoes) {
      if (vivos.some((s) => s.id === id)) continue;
      modelo.destruir();
      sifoes.delete(id);
    }
    sucoSeg -= dt;
    for (const s of vivos) {
      if (corpos.has(s.id)) continue; // o corpo chegou antes do último estado
      if (!sifoes.has(s.id)) sifoes.set(s.id, criarSifaoVisivel({ scene, geometrias: doSifao }));
      const modelo = sifoes.get(s.id);
      const presa = s.estado === 'sugar' || s.estado === 'seguir'
        ? presaDe(s, estado.jogadores.map((j) => (j.id === meuId ? { ...j, x: eu.x, z: eu.z } : j)), CONFIG.sifao.faro.correndo) : null;
      modelo.atualizar(dt, s, presa, camera);
      if (s.estado === 'sugar' && presa && sucoSeg <= 0) efeitos.sugar(presa, modelo.boca);
    }
    if (sucoSeg <= 0) sucoSeg = 0.016;
  }

  function mostrarBatedores(dt, { estado, camera }) {
    const vivos = estado.batedores ?? [];
    for (const [id, modelo] of batedores) {
      if (vivos.some((b) => b.id === id)) continue;
      modelo.destruir();
      batedores.delete(id);
    }
    for (const b of vivos) {
      if (corpos.has(b.id)) continue; // o corpo chegou antes do último estado
      if (!batedores.has(b.id)) batedores.set(b.id, novoBatedor());
      batedores.get(b.id).atualizar(dt, b, camera);
    }
  }

  function mostrarMaquina(dt, { estado, mundo, camera }) {
    const m = estado.maquina;
    // O corpo pode chegar um instante antes do estado, que é mostrado com atraso: ela não aparece duas vezes.
    const jaCaiu = mundo.corpos?.some((c) => c.tipo === 'maquina' && c.em > estado.tSeg - 0.05) ?? false;
    const viva = m.estado !== 'morta' && !jaCaiu;
    maquina.malha.visible = viva || maquinaVista !== null;
    if (viva) maquinaVista = { x: m.x, z: m.z };
    maquina.atualizar(dt, m, estado.jogadores, camera);
    if (m.estado === 'atordoada' && (faiscaSeg -= dt) <= 0) {
      faiscaSeg = 0.12 + Math.random() * 0.25;
      efeitos.choque(noChao(m, 0.9), 9);
    }
    // Quanto mais ferida, mais fumaça: é assim que se vê que falta pouco.
    if ((fumacaSeg -= dt) > 0) return;
    const vida = m.estado === 'morta' ? 1 : m.vida ?? 1;
    fumacaSeg = vida < VIDA_BAIXA ? 0.06 + vida * 0.3 : 0.14;
    if (vida < VIDA_BAIXA) efeitos.fumegar(noChao(m, 1.9));
    for (const c of mundo.corpos ?? []) {
      if (c.tipo !== 'sifao' && estado.tSeg - c.em < FUMEGA_SEG && estado.tSeg - c.em > (c.tipo === 'batedor' ? CAIR_LEVA_SEG : 0)) efeitos.fumegar(noChao(c, 0.7));
    }
  }

  /** Trocando o pente, ela desce como quando as mãos estão ocupadas. Atrás da luneta, some. */
  function mostrarArma(dt, visao) {
    const { eu, mirando } = visao;
    arma.atualizar(dt, eu.recarregaSeg == null ? visao : { ...visao, eu: { ...eu, alvo: eu.alvo ?? {}, progresso: 1 } });
    lunetaSeg = mirando && CONFIG.armas[validarArma(eu.arma)].luneta ? lunetaSeg + dt : 0;
    if (lunetaSeg > LUNETA_APARECE_SEG) arma.grupo.visible = false;
  }

  return {
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      relogio += dt;
      const { estado, eventos, camera } = visao;
      mostrarArma(dt, visao);
      arremesso.atualizar(dt, visao);
      amigos.atualizar(dt, visao, camera);
      mostrarCorpos(dt, visao);
      mostrarMaquina(dt, visao);
      mostrarSifoes(dt, visao);
      mostrarBatedores(dt, visao);
      objetos.atualizar(visao);
      municoes.atualizar(visao);
      marcas.atualizar(dt, visao);
      surpresas.atualizar(dt, visao);
      guincho.atualizar(estado.guincho.pos, relogio);
      nucleo.atualizar(visao, relogio);
      for (const e of eventos) reagir[e.nome]?.(e, visao);
      if (nave.atualizar(dt, visao, relogio)) efeitos.motor(dt, nave.bocais(), altura(CONFIG.nave.z));
      efeitos.atualizar(dt);
    },
    /** Extra: tira tudo da cena e libera a memória, para começar outra expedição. */
    destruir() {
      for (const parte of [amigos, maquina, objetos, municoes, marcas, surpresas, cabanas, nave, guincho, nucleo, efeitos, arma, arremesso,
        ...sifoes.values(), ...batedores.values(), ...(deReserva ? [deReserva] : []), ...[...corpos.values()].map(({ modelo }) => modelo)]) parte.destruir();
      for (const g of [...Object.values(daMaquina), ...Object.values(doSifao), ...Object.values(doBatedor)]) g.dispose();
    },
  };
}
