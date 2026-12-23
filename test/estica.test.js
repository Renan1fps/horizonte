import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Scene, Vector3, Vector4 } from 'three';
import { criarMaquinaVisivel } from '../client/modelos/maquina.js';
import { cederNaMao, esticarCorpo } from '../client/modelos/estica.js';
import { AR } from '../client/shaders/atmosfera.js';
import { geometriaDosDestrocos } from '../client/modelos/destrocos.js';
import { CONFIG } from '../shared/config.js';
import { altura, centroDaTrilha } from '../shared/terreno.js';

const comUniformes = (desfaz, engole, acao) => {
  AR.uDesfaz.value = desfaz;
  AR.uEngole.value = engole;
  try {
    acao();
  } finally {
    AR.uDesfaz.value = AR.uEngole.value = AR.uFirme.value = 0;
  }
};

test('longe do fim ninguém estica; na Maré, uma pessoa em pé ganha mais de um metro e os pés não saem do lugar', () => {
  const corpo = new Vector4(0, 100, 50, 0);
  const topo = () => esticarCorpo(new Vector3(0, 101.8, 50), corpo, null);
  comUniformes(0, 0, () => assert.ok(topo().distanceTo(new Vector3(0, 101.8, 50)) < 1e-9));
  comUniformes(1, 0, () => {
    assert.ok(topo().distanceTo(new Vector3(0, 101.8, 50)) > 1);
    assert.ok(esticarCorpo(new Vector3(0, 100, 50), corpo, null).distanceTo(new Vector3(0, 100, 50)) < 1e-9);
  });
});

test('a ponta da arma vai para o buraco e a coronha quase não; com a mira, só um terço', () => {
  const olho = new Quaternion();
  const ponta = new Vector3(0, 0.06, -0.65);
  const cedeu = (p) => cederNaMao(p, olho, 0, new Vector3()).length();
  comUniformes(1, 0, () => {
    const solta = cedeu(ponta);
    assert.ok(solta > 0.4 && cedeu(new Vector3(0, 0.06, 0.09)) < 0.05);
    AR.uFirme.value = 1;
    assert.ok(cedeu(ponta) < solta * 0.4);
  });
});

test('a máquina sem chão tira os pés dele, no servidor ou na queda', () => {
  for (const [m, engole] of [[{ solto: 1, ergue: 2.5 }, 0], [{}, 0.2]]) {
    comUniformes(1, engole, () => {
      const maquina = criarMaquinaVisivel({ scene: new Scene() });
      const onde = { x: 0, z: 150, rotY: 0, estado: 'atordoada', ...m };
      for (let i = 0; i < 90; i++) maquina.atualizar(1 / 60, onde);
      const noChao = maquina.pes.filter(({ tornozelo }) => tornozelo.y < altura(tornozelo.z) + (m.ergue ?? 0) * 0.5);
      assert.ok(m.ergue ? noChao.length === 0 : maquina.pes.some(({ tornozelo }) => tornozelo.y > altura(tornozelo.z) + 0.2));
      maquina.destruir();
    });
  }
});

test('os destroços deixam livres os 6 m em volta do Núcleo e a trilha até ele', () => {
  const { nucleo } = CONFIG;
  const p = geometriaDosDestrocos().attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (y < 0.35 || y > 2.2) continue; // cabos no chão, e o que passa por cima da cabeça
    assert.ok(Math.hypot(x, z) > 6, `a ${Math.hypot(x, z).toFixed(1)} m do Núcleo`);
    if (z < 0) assert.ok(Math.abs(nucleo.x + x - centroDaTrilha(nucleo.z + z)) > CONFIG.vale.trilhaLivre, `na trilha, z ${z.toFixed(1)}`);
  }
});
