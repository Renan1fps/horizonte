import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { CABANAS, MEDIDAS, cobertoPor, doLado } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { camadaEm } from '../shared/tempo.js';
import {
  CASCO, PLANTIO, TRONCOS, altura, centroDaTrilha, espalhar, gerador, resolverColisao,
} from '../shared/terreno.js';

const { vale, nave, nucleo, guincho } = CONFIG;
const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function conferirLivre(p, raio) {
  for (const t of TRONCOS) assert.ok(distancia(p, t) >= t.raio + raio, JSON.stringify({ p, t }));
  assert.ok(Math.abs(p.x) <= vale.meiaLargura - raio && p.z >= 0 && p.z <= vale.zMax);
}

test('altura bate em cada ponto do perfil, no meio e fora do vale', () => {
  for (const [z, y] of vale.perfil) assert.ok(Math.abs(altura(z) - y) <= 1e-9, `z ${z}`);
  for (let i = 1; i < vale.perfil.length; i++) {
    const [z0, y0] = vale.perfil[i - 1];
    const [z1, y1] = vale.perfil[i];
    assert.ok(Math.abs(altura((z0 + z1) / 2) - (y0 + y1) / 2) <= 1e-9);
  }
  for (let z = nave.z - 2 * nave.raio; z <= nave.z + 2 * nave.raio; z++) assert.equal(altura(z), 105, 'a nave fica no plano');
  assert.equal(altura(-10), 105);
  assert.equal(altura(900), 5);
});

test('camada correta em cada ponto do perfil e em cada fronteira', () => {
  assert.deepEqual(vale.perfil.map(([z]) => camadaEm(z)),
    ['Crista', 'Crista', 'Crista', 'Crista', 'Mata', 'Mata', 'Fundo', 'Fundo']);
  CONFIG.camadas.forEach(({ nome, zMin }, i) => {
    assert.equal(camadaEm(zMin), nome);
    if (i > 0) assert.equal(camadaEm(zMin - 0.001), CONFIG.camadas[i - 1].nome);
  });
});

test('a trilha é livre do início ao fim', () => {
  for (let z = 0; z <= vale.zMax; z += 0.25) {
    const x = centroDaTrilha(z);
    assert.ok(Math.abs(x) <= 8);
    // Depois do Núcleo, a nave caída fecha o caminho.
    if (z < 550) assert.deepEqual(resolverColisao(x, z, 0.4), { x, z });
    for (const t of TRONCOS) {
      assert.ok(distancia({ x, z }, t) >= vale.trilhaLivre + t.raio - 0.01, `z ${z}`);
    }
  }
  assert.ok(Math.abs(centroDaTrilha(nave.z)) < 1e-9);
  assert.ok(Math.abs(centroDaTrilha(nucleo.z)) < 1e-9);
});

test('nenhum tronco fica no caminho da cabine do guincho, e os outros continuam onde estavam', () => {
  const CABINE = 1.46; // m, a aba do telhado
  for (let z = guincho.zCima; z <= guincho.zBaixo; z += 0.25) {
    for (const t of TRONCOS) assert.ok(distancia(t, { x: guincho.x, z }) >= t.raio + CABINE, `tronco em ${t.x}, ${t.z}`);
  }
  assert.equal(PLANTIO.length - TRONCOS.length, 9);
  assert.ok(TRONCOS.every((t) => PLANTIO.includes(t)));
});

test('os troncos deixam livres a nave, o Núcleo e o guincho, e se concentram na Mata', () => {
  const livres = [nave, nucleo, { x: guincho.x, z: guincho.zCima }, { x: guincho.x, z: guincho.zBaixo }];
  for (const t of TRONCOS) {
    for (const l of livres) assert.ok(distancia(t, l) >= 6 + t.raio);
    assert.ok(t.raio >= vale.troncos.raioMin && t.raio <= vale.troncos.raioMax);
  }
  assert.equal(PLANTIO.length, vale.troncos.quantidade);
  const por = Object.groupBy(TRONCOS, (t) => camadaEm(t.z));
  assert.ok(por.Mata.length / 255 > por.Crista.length / 110);
  assert.ok(por.Crista.length / 110 > por.Fundo.length / 195);
});

test('10.000 pontos aleatórios saem livres da colisão, para pessoa e para máquina', () => {
  const aleatorio = gerador(123);
  for (let i = 0; i < 10000; i++) {
    const x = (aleatorio() * 2 - 1) * 40;
    const z = aleatorio() * 600 - 20;
    for (const raio of [0.4, CONFIG.maquina.raioCorpo]) {
      const p = resolverColisao(x, z, raio);
      conferirLivre(p, raio);
      assert.deepEqual(resolverColisao(p.x, p.z, raio), p, 'resolver de novo não move');
    }
  }
});

test('o centro exato de um tronco também tem saída', () => {
  for (const t of TRONCOS) conferirLivre(resolverColisao(t.x, t.z, 0.4), 0.4);
});

test('dois processos geram os mesmos troncos', () => {
  const codigo = "import('./shared/terreno.js').then((m) => process.stdout.write(JSON.stringify(m.TRONCOS)))";
  const rodar = () => execFileSync(process.execPath, ['-e', codigo], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8',
  });
  const primeiro = rodar();
  assert.equal(primeiro, rodar());
  assert.equal(primeiro, JSON.stringify(TRONCOS));
});

test('espalhar dá pontos livres, separados e repetíveis', () => {
  for (const { quantidade, zMin, zMax } of [CONFIG.itens.sucata, CONFIG.itens.cristal]) {
    const pontos = espalhar(99, quantidade, zMin, zMax);
    assert.equal(pontos.length, quantidade);
    pontos.forEach((p, i) => {
      conferirLivre(p, 0.4);
      assert.ok(p.z >= zMin && p.z <= zMax);
      for (const outro of pontos.slice(0, i)) assert.ok(distancia(p, outro) >= 3);
    });
    assert.deepEqual(espalhar(99, quantidade, zMin, zMax), pontos);
  }
});

test('gerador fica em [0,1) e repete com a mesma semente', () => {
  const [a, b] = [gerador(7), gerador(7)];
  for (let i = 0; i < 1000; i++) {
    const n = a();
    assert.ok(n >= 0 && n < 1);
    assert.equal(n, b());
  }
});

test('o casco da nave caída barra gente e bicho, sem tapar o Núcleo', () => {
  for (const raio of [0.4, CONFIG.sifao.folga, CONFIG.maquina.raioCorpo]) {
    for (let angulo = 0; angulo < Math.PI * 2; angulo += 0.1) {
      // Vem de fora e insiste em passar pelo meio.
      let p = resolverColisao(0.7 + Math.sin(angulo) * 12, 554 + Math.cos(angulo) * 12, raio);
      for (let passo = 0; passo < 150; passo++) {
        const falta = Math.hypot(0.7 - p.x, 554 - p.z);
        p = resolverColisao(p.x + ((0.7 - p.x) / falta) * 0.2, p.z + ((554 - p.z) / falta) * 0.2, raio);
        for (const c of CASCO) assert.ok(distancia(p, c) >= c.raio + raio - 0.02, `${p.x}, ${p.z}, raio ${raio}`);
      }
    }
  }
  assert.ok(distancia(resolverColisao(nucleo.x, nucleo.z, 0.4), nucleo) < 0.01);
  assert.ok(!TRONCOS.some((t) => CASCO.includes(t)));
});

test('cabanas: fora da trilha e perto dela, sem tronco dentro, e a máquina também entra', () => {
  assert.ok(CABANAS.filter(({ z }) => z >= 365).length >= 1);
  for (const c of CABANAS) {
    const porta = doLado(c, 0, MEDIDAS.fundo / 2);
    const ate = Math.min(...Array.from({ length: 60 }, (_, i) => Math.hypot(porta.x - centroDaTrilha(c.z - 15 + i / 2), porta.z - (c.z - 15 + i / 2))));
    assert.ok(ate > 3 && ate < 10, `${c.id} a ${ate.toFixed(1)} m da trilha`);
    assert.ok(TRONCOS.every((t) => !cobertoPor(t.x, t.z, t.raio)), 'tronco dentro');
    // Do meio até 4 m à frente, ninguém é empurrado: nem gente, nem o bicho grande.
    for (const raio of [0.4, 1.2]) {
      for (let frente = 0; frente < MEDIDAS.fundo / 2 + 4; frente += 0.25) {
        const p = doLado(c, 0, frente);
        const livre = resolverColisao(p.x, p.z, raio);
        assert.ok(Math.hypot(livre.x - p.x, livre.z - p.z) < 1e-3, `${c.id} barra raio ${raio} a ${frente} m`);
      }
    }
    // Pela parede do fundo não se passa.
    let p = doLado(c, 0, -MEDIDAS.fundo / 2 - 1.5);
    for (let i = 0; i < 80; i++) {
      const passo = doLado({ ...p, rotY: c.rotY }, 0, 0.1);
      p = resolverColisao(passo.x, passo.z, 0.4);
    }
    assert.equal(cobertoPor(p.x, p.z), null, `${c.id} tem parede furada`);
    assert.equal(cobertoPor(c.x, c.z)?.id, c.id);
  }
});
