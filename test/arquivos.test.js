import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { aceitaGzip, criarEntrega } from '../server/arquivos.js';

const CODIGO = 'const jogo = "vale";\n'.repeat(500);
const FOTO = Buffer.from([1, 2, 3, 4]);

async function subir(t) {
  const pasta = await mkdtemp(join(tmpdir(), 'horizonte-arquivos-'));
  await mkdir(join(pasta, 'assets'));
  await writeFile(join(pasta, 'index.html'), '<p>oi</p>');
  await writeFile(join(pasta, 'assets', 'a.js'), CODIGO);
  await writeFile(join(pasta, 'assets', 'a.webp'), FOTO);
  const http = createServer(criarEntrega(pasta));
  await new Promise((pronto) => http.listen(0, '127.0.0.1', pronto));
  t.after(async () => {
    await new Promise((fechado) => http.close(fechado));
    await rm(pasta, { recursive: true, force: true });
  });
  // fetch descomprime sozinho; aqui interessa o que passa na rede.
  return (path, headers = {}) => new Promise((pronto, falhou) => {
    request({ host: '127.0.0.1', port: http.address().port, path, headers, agent: false }, async (res) => {
      const partes = [];
      for await (const parte of res) partes.push(parte);
      pronto({ status: res.statusCode, cabecalhos: res.headers, corpo: Buffer.concat(partes) });
    }).on('error', falhou).end();
  });
}

test('o código vai comprimido e volta igual, inclusive na segunda vez', async (t) => {
  const pedir = await subir(t);
  for (let vez = 0; vez < 2; vez++) {
    const { cabecalhos, corpo } = await pedir('/assets/a.js', { 'accept-encoding': 'gzip, br' });
    assert.equal(cabecalhos['content-encoding'], 'gzip');
    assert.equal(cabecalhos.vary, 'Accept-Encoding');
    assert.equal(cabecalhos['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(cabecalhos['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(Number(cabecalhos['content-length']), corpo.length);
    assert.ok(corpo.length < CODIGO.length / 10);
    assert.equal(gunzipSync(corpo).toString(), CODIGO);
  }
});

test('quem não aceita gzip recebe o código inteiro', async (t) => {
  const pedir = await subir(t);
  await pedir('/assets/a.js', { 'accept-encoding': 'gzip' });
  for (const headers of [{}, { 'accept-encoding': 'gzip;q=0' }]) {
    const { cabecalhos, corpo } = await pedir('/assets/a.js', headers);
    assert.equal(cabecalhos['content-encoding'], undefined);
    assert.equal(cabecalhos.vary, 'Accept-Encoding');
    assert.equal(corpo.toString(), CODIGO);
  }
});

test('a foto não é comprimida de novo, a página é sempre conferida e o 404 não fica guardado', async (t) => {
  const pedir = await subir(t);
  const gzip = { 'accept-encoding': 'gzip' };
  const foto = await pedir('/assets/a.webp', gzip);
  assert.equal(foto.cabecalhos['content-encoding'], undefined);
  assert.equal(foto.cabecalhos['content-type'], 'image/webp');
  assert.deepEqual(foto.corpo, FOTO);
  assert.equal((await pedir('/', gzip)).cabecalhos['cache-control'], 'no-cache');
  const falta = await pedir('/assets/nada.js', gzip);
  assert.equal(falta.status, 404);
  assert.equal(falta.cabecalhos['cache-control'], undefined);
});

test('aceitaGzip lê o cabeçalho', () => {
  for (const sim of ['gzip', 'br, GZIP', 'gzip;q=0.5', 'deflate, gzip; q=1.0']) assert.equal(aceitaGzip(sim), true, sim);
  for (const nao of [undefined, '', 'br', 'gzip;q=0', 'gzip; q=0.000']) assert.equal(aceitaGzip(nao), false, String(nao));
});
