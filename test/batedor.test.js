import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { altura } from '../shared/terreno.js';
import { criarBatedor, geometriaDoBatedor } from '../client/modelos/batedor.js';

const triangulos = (g) => g.attributes.position.count / 3;

test('o batedor é leve, e mais leve ainda de longe', () => {
  const [perto, longe, vulto] = [geometriaDoBatedor(), geometriaDoBatedor(0.45), geometriaDoBatedor(0.45, { vulto: true })];
  for (const g of [perto, longe, vulto]) for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite));
  assert.ok(triangulos(perto) < 16000, String(triangulos(perto)));
  assert.ok(triangulos(longe) < 4000, String(triangulos(longe)));
  assert.ok(triangulos(vulto) < 1300, String(triangulos(vulto)));
});

test('ele voa, vira e avisa sem quebrar a pose, e sai da cena inteiro', () => {
  const scene = new Scene();
  const b = criarBatedor({ scene });
  for (let i = 0; i < 300; i++) {
    b.atualizar(1 / 60, { x: i * 0.05, y: 20, z: 60, rotY: i * 0.03, estado: i < 150 ? 'rondar' : 'avisar' }, { x: 0, y: 2, z: 50 });
    for (const osso of b.malha.skeleton.bones) assert.ok([...osso.position.toArray(), ...osso.quaternion.toArray()].every(Number.isFinite));
  }
  b.destruir();
  assert.equal(scene.children.length, 0);
});

test('morto, despenca de onde estava, bate uma vez no chão e fica quieto', () => {
  const scene = new Scene();
  const b = criarBatedor({ scene });
  const chao = altura(60);
  b.atualizar(1 / 60, { x: 3, y: chao + 11, z: 60, rotY: 0, estado: 'avisar' }, null);
  const alturas = [];
  let batidas = 0;
  for (let i = 0; i < 360; i++) {
    if (b.atualizar(1 / 60, { x: 3, z: 60, rotY: 0, estado: 'morto', caiDe: 11 }, null)) batidas++;
    alturas.push(b.onde.y - chao);
    for (const osso of b.malha.skeleton.bones) assert.ok(osso.quaternion.toArray().every(Number.isFinite));
  }
  assert.ok(alturas[0] > 10.5 && alturas.every((y, i) => i === 0 || y <= alturas[i - 1] + 0.01));
  assert.ok(alturas[70] > 0.3 && alturas[119] < 0.35, alturas[119]);
  assert.equal(batidas, 1);
  assert.equal(b.malha.userData.anda, false);
  b.destruir();
});

test('quem chega depois já o encontra no chão', () => {
  const b = criarBatedor({ scene: new Scene() });
  assert.equal(b.atualizar(1 / 60, { x: 3, z: 60, rotY: 0, estado: 'morto', caiDe: 11, assentado: true }, null), false);
  assert.ok(b.onde.y - altura(60) < 0.3);
  b.destruir();
});

test('rondando ele não encara; parou no ar, a corneta já desce', () => {
  const b = criarBatedor({ scene: new Scene() });
  const passar = (quadros, anda, de) => {
    for (let i = 1; i <= quadros; i++) b.atualizar(1 / 60, { x: 0, y: altura(60) + 11, z: de - (i * anda) / 60, rotY: 0, estado: 'rondar' }, null);
    return de - (quadros * anda) / 60;
  };
  const luz = () => b.malha.parent.children.find((o) => o !== b.malha && o.material?.uniforms?.uForca).material.uniforms.uForca.value;
  let z = passar(180, 0.55, 60); // o mais devagar que o servidor o faz voar
  const rondando = luz();
  z = passar(50, 0, z);
  assert.ok(luz() > rondando * 1.3, `${rondando} -> ${luz()}`);
  b.destruir();
});
