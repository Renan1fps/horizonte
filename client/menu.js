// O fundo do menu: uma pessoa na beira do mirante, com o vale e o buraco negro à frente. Para personalizar, a
// câmera dá a volta e a vê de perto. É a própria cena do jogo, parada num minuto do planeta.
import { CONFIG } from '../shared/config.js';
import { altura, centroDaTrilha } from '../shared/terreno.js';
import { lerAparencia } from './aparencia.js';
import { criarAmigos } from './modelos/amigo.js';
import { criarNave } from './modelos/lugares.js';
import { aproximar, giroCurto } from './modelos/pecas.js';

/** @typedef {'titulo'|'boneco'} Vista */

const MINUTO = CONFIG.mareMin * 0.6; // o buraco negro já grande, e o vale ainda inteiro
const LUGAR = { x: centroDaTrilha(50) - 0.4, z: 50.6 };
// volta: de que lado a câmera está, 0 atrás e π na frente. lado: quanto ela olha para a esquerda, para a pessoa
// ficar à direita das letras.
const VISTAS = {
  titulo: { volta: -0.16, longe: 4.6, acima: 1.75, rotX: -0.015, lado: 0.33, fov: 50 },
  boneco: { volta: Math.PI + 0.12, longe: 3.7, acima: 1.25, rotX: -0.06, lado: 0.3, fov: 42 },
};
const VIRA = 3.2; // por segundo: a volta da câmera leva perto de 1 s
const GIRO_SOZINHO = 0.45; // rad/s
const ESPERA_SEG = 4; // depois de a pessoa girar o boneco com o mouse
const QUADRO_DO_TITULO = 1 / 32; // s: metade dos quadros basta para uma cena quase parada

/** @param {{cena: ReturnType<typeof import('./cena.js').criarCena>}} opcoes */
export function criarMenu({ cena }) {
  const { scene, camera } = cena;
  const chao = cena.alturaVisual(LUGAR.x, LUGAR.z);
  const agora = { ...VISTAS.titulo };
  let vista = null;
  let partes = null; // o que só existe com o menu aberto
  let tempo = 0;
  let acumulado = 0;
  let mexeuEm = -Infinity;
  const boneco = {
    id: 'boneco', nome: '', cor: 0, ...LUGAR, rotY: Math.PI, rotX: 0, postura: 'pe', camada: 'Crista', estado: 'ativo',
    salto: chao - altura(LUGAR.z) - 0.03, armaGuardada: true, aparencia: lerAparencia(),
  };
  const visao = {
    meuId: 'menu', eu: { id: 'menu', ...LUGAR, camada: 'Crista', fator: 1 }, eventos: [],
    estado: {
      planetaMin: MINUTO, motorRestaSeg: null, jogadores: [boneco], sifoes: [], iscas: [],
      nucleo: { x: 0, z: 0, ativo: false, portador: null },
    },
  };

  function mirar() {
    const x = LUGAR.x + Math.sin(agora.volta) * agora.longe;
    const z = LUGAR.z - Math.cos(agora.volta) * agora.longe;
    // Uma tela estreita mostra menos dos lados: o boneco vem para o meio.
    const cabe = Math.min(1, Math.max(0, (camera.aspect - 0.9) / 0.8));
    camera.position.set(x, chao + agora.acima + Math.sin(tempo * 0.5) * 0.012, z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(
      agora.rotX + Math.sin(tempo * 0.37) * 0.002,
      Math.PI - agora.volta + agora.lado * cabe + Math.sin(tempo * 0.23) * 0.004, 0,
    );
    camera.fov = agora.fov;
    camera.updateProjectionMatrix();
  }

  return {
    boneco,
    /** Mostra uma vista, ou apaga tudo com null. @param {Vista|null} nova */
    mostrar(nova) {
      if (nova === vista) return;
      const estava = vista;
      vista = nova;
      if (!nova) {
        partes.amigos.destruir();
        partes.nave.destruir();
        partes = null;
        return;
      }
      partes ??= { amigos: criarAmigos({ scene, comNomes: false }), nave: criarNave({ scene }) };
      mexeuEm = tempo; // começa de frente, e só depois gira
      if (estava) return; // a câmera vai de uma vista à outra
      Object.assign(agora, VISTAS[nova]);
      boneco.rotY = Math.PI;
      // A luz e o ar chegam aos poucos ao lugar: adianta 3 s.
      for (let i = 0; i < 30; i++) this.andar(0.1);
    },
    /** @param {import('./aparencia.js').Aparencia} aparencia @param {number} [cor]  a da vaga na sala */
    vestir(aparencia, cor = boneco.cor) {
      Object.assign(boneco, { aparencia, cor });
      partes?.amigos.vestir(boneco);
    },
    /** @param {number} rad */
    girar(rad) {
      boneco.rotY += rad;
      mexeuEm = tempo;
    },
    andar(dt) {
      tempo += dt;
      for (const k of Object.keys(agora)) agora[k] = aproximar(agora[k], VISTAS[vista][k], VIRA, dt);
      if (vista === 'titulo') boneco.rotY += giroCurto(Math.PI - boneco.rotY) * (1 - Math.exp(-VIRA * dt));
      else if (tempo - mexeuEm > ESPERA_SEG) boneco.rotY += GIRO_SOZINHO * dt;
      boneco.rotX = Math.sin(tempo * 0.6) * 0.05 + (vista === 'titulo' ? 0.1 : 0);
      mirar();
      cena.atualizar(dt, visao);
      partes.nave.atualizar(dt, visao, tempo);
      partes.amigos.atualizar(dt, visao, camera.position);
    },
    /** Um quadro. Não faz nada com o menu fechado. @param {number} dt */
    quadro(dt) {
      if (!vista) return;
      acumulado += dt;
      if (vista === 'titulo' && acumulado < QUADRO_DO_TITULO) return;
      this.andar(acumulado);
      cena.desenhar(acumulado);
      acumulado = 0;
    },
  };
}
