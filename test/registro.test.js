import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gravarRegistro } from '../server/registro.js';

const RESULTADO = {
  partidaId: '12345678-aaaa', motivo: 'decolagem', duracaoSeg: 700, planetaMin: 41, nucleoExtraido: false,
  jogadores: [
    { id: 'id-da-lia', nome: 'Lia', extraido: true, ganho: 4, extrasDevolvidos: 0, segPorCamada: { Crista: 1, Mata: 2, Fundo: 3 }, arGasto: 50 },
    { id: 'id-do-teo', nome: 'Téo', extraido: false, ganho: 0, extrasDevolvidos: 0, segPorCamada: { Crista: 1, Mata: 2, Fundo: 3 }, arGasto: 60 },
  ],
};
const RESUMO = { semente: 7, cores: [2, 0], itensExtraidos: [{ tipo: 'sucata', coletadoSeg: 9, jogador: 2 }] };

async function pastaTemporaria(t) {
  const pasta = await mkdtemp(join(tmpdir(), 'horizonte-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  return pasta;
}

test('grava resultado e resumo, com J1 a J4 no lugar de nomes e ids', async (t) => {
  const pasta = join(await pastaTemporaria(t), 'registros');
  const texto = await readFile(await gravarRegistro(RESULTADO, RESUMO, pasta), 'utf8');
  const registro = JSON.parse(texto);
  assert.equal(registro.motivo, 'decolagem');
  assert.equal(registro.planetaMin, 41);
  assert.deepEqual(registro.jogadores.map((j) => [j.jogador, j.ganho]), [['J3', 4], ['J1', 0]]);
  assert.deepEqual(registro.resumo, { semente: 7, itensExtraidos: RESUMO.itensExtraidos });
  for (const proibido of ['Lia', 'Téo', 'id-da-lia', 'id-do-teo', 'token']) assert.ok(!texto.includes(proibido));
});

test('duas partidas dão dois arquivos', async (t) => {
  const pasta = await pastaTemporaria(t);
  const a = await gravarRegistro(RESULTADO, RESUMO, pasta);
  const b = await gravarRegistro({ ...RESULTADO, partidaId: '87654321-bbbb' }, RESUMO, pasta);
  assert.notEqual(a, b);
});

test('sem poder gravar, rejeita a promessa em vez de lançar', async (t) => {
  const arquivo = join(await pastaTemporaria(t), 'ocupado');
  await writeFile(arquivo, '');
  await assert.rejects(gravarRegistro(RESULTADO, RESUMO, arquivo));
});
