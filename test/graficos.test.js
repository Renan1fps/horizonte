import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NIVEIS, lerGraficos, nivelParaPlaca } from '../client/graficos.js';
import { halton } from '../client/pos.js';
import { INCLINACAO_MAXIMA, mapaDeRelevo, texturasDeRocha } from '../client/shaders/texturas.js';

test('cada placa começa num nível que ela aguenta', () => {
  const nome = (placa) => `ANGLE (Fabricante, ${placa} Direct3D11 vs_5_0 ps_5_0, D3D11)`;
  for (const placa of ['NVIDIA GeForce RTX 4060 Ti', 'NVIDIA GeForce GTX 1660', 'AMD Radeon RX 6600']) {
    assert.equal(nivelParaPlaca(nome(placa)), 'alta', placa);
  }
  for (const placa of ['Intel(R) UHD Graphics 620', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics', 'Microsoft Basic Render Driver']) {
    assert.equal(nivelParaPlaca(nome(placa)), 'baixa', placa);
  }
  assert.equal(nivelParaPlaca(nome('NVIDIA GeForce GTX 960')), 'media');
  assert.equal(nivelParaPlaca(''), 'media');
});

test('a escolha guardada vale mais que a placa, e lixo guardado não quebra', () => {
  const guardado = new Map();
  globalThis.localStorage = { getItem: (c) => guardado.get(c) ?? null, setItem: (c, v) => guardado.set(c, v) };
  try {
    assert.deepEqual(lerGraficos('RTX 4060'), { nivel: 'alta', desfoque: true });
    guardado.set('horizonte.graficos', '{"nivel":"baixa","desfoque":false}');
    assert.deepEqual(lerGraficos('RTX 4060'), { nivel: 'baixa', desfoque: false });
    for (const lixo of ['{', 'null', '{"nivel":"toString"}', '{"nivel":3,"desfoque":"sim"}']) {
      guardado.set('horizonte.graficos', lixo);
      assert.deepEqual(lerGraficos('RTX 4060'), { nivel: 'alta', desfoque: true }, lixo);
    }
  } finally {
    delete globalThis.localStorage;
  }
});

test('cada nível pesa menos que o seguinte', () => {
  const { baixa, media, alta } = NIVEIS;
  for (const chave of ['escala', 'sombra', 'capim', 'particulas', 'simples', 'bichoLeve']) {
    assert.ok(baixa[chave] <= media[chave] && media[chave] <= alta[chave], chave);
  }
});

test('o tremor do antisserrilhado se espalha em volta do centro do pixel', () => {
  const pontos = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]);
  assert.equal(new Set(pontos.map(String)).size, 8);
  for (const eixo of [0, 1]) {
    const media = pontos.reduce((soma, p) => soma + p[eixo], 0) / 8;
    assert.ok(Math.abs(media - 0.5) < 0.08, `média ${media}`);
  }
});

test('mapa de relevo: plano fica plano, rampa inclina e buraco escurece', () => {
  const lado = 32;
  const plano = mapaDeRelevo(new Float32Array(lado * lado), lado, { forca: 10, rugosidade: () => 0.5, fresta: 2 });
  assert.deepEqual([...plano.image.data.slice(0, 4)].map((v) => Math.round(v / 2)), [64, 64, 64, 128]);
  const buraco = new Float32Array(lado * lado).fill(1);
  buraco[16 * lado + 16] = 0;
  const { data } = mapaDeRelevo(buraco, lado, { forca: 10, rugosidade: () => 0.5, fresta: 2 }).image;
  assert.ok(data[(16 * lado + 16) * 4 + 3] < 120, 'a fresta recebe menos luz');
  assert.ok(data[(16 * lado + 15) * 4] !== 128, 'a beira inclina');
  assert.ok(INCLINACAO_MAXIMA > 0);
});

test('a rocha é repetível: todos veem a mesma', () => {
  const [a, b] = [texturasDeRocha(64), texturasDeRocha(64)];
  assert.deepEqual(a.cor.image.data, b.cor.image.data);
  assert.deepEqual(a.relevo.image.data, b.relevo.image.data);
});
