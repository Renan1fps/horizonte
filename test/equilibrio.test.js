// Amostra curta e fixa do que ferramentas/robos.js mede com 200 partidas por combinação.
// Robôs não dizem se o jogo é divertido: só se dá para vencer e se uma estratégia domina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../shared/config.js';
import * as terreno from '../shared/terreno.js';
import { criarPartida } from '../server/partida.js';
import { jogar, resumir } from '../ferramentas/robos.js';

const varias = (estrategia, quantos, sementes, modulos = { criarPartida, terreno }) =>
  Array.from({ length: sementes }, (_, i) => jogar(modulos, { estrategia, quantos, semente: i + 1 }));

test('a mesma semente dá a mesma partida', () => {
  const uma = () => jogar({ criarPartida, terreno }, { estrategia: 'Guincho', quantos: 4, semente: 5 });
  assert.deepEqual(uma(), uma());
});

test('pass list 26, em amostra: de 1 a 4 jogadores, buscar o Núcleo dá para vencer, mas não sempre', () => {
  for (const [estrategia, quantos] of [['Juntos', 4], ['Guincho', 4], ['Juntos', 3], ['Juntos', 2], ['Juntos', 1]]) {
    const partidas = varias(estrategia, quantos, 24);
    const [linha] = resumir(partidas);
    assert.ok(partidas.every((p) => p.motivo !== 'sem-fim'), 'toda partida termina');
    // Folga larga de propósito: 24 partidas ainda variam muito. A meta de 35 a 70% vale para 200.
    assert.ok(linha['extração %'] >= 20 && linha['extração %'] <= 85, `${estrategia} com ${quantos}: ${linha['extração %']}%`);
  }
});

test('ficar na Mata é seguro e vale bem menos que o Núcleo', () => {
  const [mata] = resumir(varias('Mata', 4, 12));
  const [juntos] = resumir(varias('Juntos', 4, 12));
  assert.ok(mata['extração %'] >= 60);
  assert.ok(mata['pontos/partida'] < juntos['pontos/partida']);
});

test('pass list 28: passo, estado e envio dentro do limite com 4 robôs', (t) => {
  const tempos = [];
  let maiorEstado = 0;
  let bytes = 0;
  const medida = (opcoes) => {
    const partida = criarPartida(opcoes);
    return {
      ...partida,
      passo(dt) {
        const antes = performance.now();
        partida.passo(dt);
        tempos.push(performance.now() - antes);
        const tamanho = JSON.stringify({ tipo: 'estado', ...partida.estado() }).length;
        maiorEstado = Math.max(maiorEstado, tamanho);
        bytes += tamanho;
      },
      drenarEventos() {
        const eventos = partida.drenarEventos();
        for (const e of eventos) bytes += JSON.stringify({ tipo: 'evento', ...e }).length;
        return eventos;
      },
    };
  };
  varias('Guincho', 4, 4, { criarPartida: medida, terreno });
  tempos.sort((a, b) => a - b);
  const media = tempos.reduce((a, b) => a + b, 0) / tempos.length;
  const p99 = tempos[Math.floor(tempos.length * 0.99)];
  const kbPorSeg = (bytes / tempos.length) * CONFIG.tickHz / 1024;
  t.diagnostic(`passo ${media.toFixed(3)} ms em média, ${p99.toFixed(3)} ms no p99; `
    + `estado até ${maiorEstado} bytes; ${kbPorSeg.toFixed(1)} KB/s por cliente`);
  assert.ok(media <= 2);
  assert.ok(p99 <= 5);
  assert.ok(maiorEstado <= 3.5 * 1024);
  assert.ok(kbPorSeg <= 70);
});
