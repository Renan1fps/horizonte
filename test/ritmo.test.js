import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarRitmo } from '../client/ritmo.js';

test('em cada monitor, o ritmo é constante e nunca fica abaixo de 60', () => {
  for (const [hz, esperado] of [[60, 60], [59.94, 59.94], [75, 75], [120, 60], [144, 72], [165, 82.5], [240, 60]]) {
    const desenhar = criarRitmo(60);
    const quadros = [];
    for (let i = 0; i < hz * 4; i++) {
      const agora = (i * 1000) / hz + (i % 2) * 0.4; // o monitor não marca o tempo exato
      if (desenhar(agora) && i > hz * 2) quadros.push(agora);
    }
    const passos = quadros.slice(1).map((q, i) => q - quadros[i]);
    assert.ok(Math.max(...passos) - Math.min(...passos) < 1, `${hz} Hz tem solavanco`);
    const media = passos.reduce((a, b) => a + b) / passos.length;
    assert.ok(Math.abs(1000 / media - esperado) < 1, `${hz} Hz deu ${1000 / media}`);
  }
});
