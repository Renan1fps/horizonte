// As balas espalhadas pelo chão: uma caixinha aberta de lona e latão. Todas numa chamada de desenho.
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { CONFIG } from '../../shared/config.js';
import { altura, gerador } from '../../shared/terreno.js';
import { ITEM } from '../shaders/atmosfera.js';
import { anel, caixa, cilindro, criarTinta, juntar, peca } from './pecas.js';

const MAIS = Math.max(...CONFIG.municoes.pontos);

function modelo() {
  const p = [];
  const por = (g, cor, em, resto) => p.push(peca(g, cor, { em, ...resto }));
  por(caixa(0.4, 0.17, 0.25, 0.02), '#5d6a4a', [0, 0.085, 0]);
  por(caixa(0.42, 0.03, 0.27, 0.01), '#3c4431', [0, 0.16, 0]);
  por(caixa(0.4, 0.03, 0.25, 0.012), '#5d6a4a', [0, 0.25, -0.17], { gira: [-1.15, 0, 0] }); // a tampa, aberta para trás
  por(caixa(0.405, 0.05, 0.255, 0.01), '#e8b04a', [0, 0.075, 0], { luz: 0.9 }); // a faixa que se vê de longe
  por(anel(0.06, 0.012, 14), '#33363a', [0.22, 0.1, 0], { gira: [0, Math.PI / 2, 0] });
  const sorteio = gerador(41);
  const bala = (x, y, z, gira) => {
    por(cilindro(0.017, 0.017, 0.09, 8), '#c9963c', [x, y, z], { gira });
  };
  for (let i = 0; i < 12; i++) bala(-0.15 + (i % 6) * 0.06, 0.19 + sorteio() * 0.015, i < 6 ? -0.045 : 0.045, [0.05, 0, 0.05]);
  for (let i = 0; i < 5; i++) {
    const a = 0.3 + sorteio() * 2.4;
    bala(Math.cos(a) * (0.27 + sorteio() * 0.14), 0.018, Math.sin(a) * (0.24 + sorteio() * 0.12), [Math.PI / 2, 0, sorteio() * 3]);
  }
  return juntar(p);
}

/** @param {{scene: import('three').Scene}} opcoes */
export function criarMunicoes({ scene }) {
  const geometria = modelo();
  const material = criarTinta('municao', { puxa: ITEM });
  const malha = new InstancedMesh(geometria, material, MAIS);
  malha.castShadow = malha.receiveShadow = true;
  malha.count = 0;
  malha.visible = false; // cena.js prepara o material mesmo assim
  scene.add(malha);
  let chave = '';
  const matriz = new Matrix4();
  const giro = new Quaternion();
  const EIXO = new Vector3(0, 1, 0);
  const UM = new Vector3(1, 1, 1);
  const lugar = new Vector3();
  const inclina = new Quaternion();
  const normal = new Vector3();

  return {
    atualizar({ mundo }) {
      const lista = mundo.municoes ?? [];
      const nova = lista.map(({ id }) => id).join();
      if (nova === chave) return;
      chave = nova;
      lista.slice(0, MAIS).forEach(({ x, z }, i) => {
        normal.set(0, 1, altura(z - 0.5) - altura(z + 0.5)).normalize();
        giro.setFromAxisAngle(EIXO, x * 5.1 + z * 2.7).premultiply(inclina.setFromUnitVectors(EIXO, normal));
        malha.setMatrixAt(i, matriz.compose(lugar.set(x, altura(z), z), giro, UM));
      });
      malha.count = Math.min(MAIS, lista.length);
      malha.visible = malha.count > 0;
      malha.instanceMatrix.needsUpdate = true;
      if (malha.visible) malha.computeBoundingSphere();
    },
    destruir() {
      scene.remove(malha);
      malha.dispose();
      geometria.dispose();
      material.dispose();
    },
  };
}
