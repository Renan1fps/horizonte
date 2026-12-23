// ESQUELETO: o cenário é da T08. Devolve uma cena vazia.
import { PerspectiveCamera, Scene } from 'three';
import { criarCeu } from './ceu.js';

/** @param {{renderer: import('three').WebGLRenderer}} opcoes */
export function criarCena({ renderer }) {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const ceu = criarCeu({ scene });
  return {
    scene,
    camera,
    /** @param {import('../shared/contratos.js').Visao} visao */
    atualizar(dt, visao) {
      ceu.atualizar(dt, visao);
    },
    qualidade(nivel) {},
  };
}
