import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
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
