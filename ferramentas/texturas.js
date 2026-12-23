// Prepara as fotos de textura para o jogo. Uso: node ferramentas/texturas.js <pasta com os originais>
//
// Os originais são os JPG de 1K listados em CREDITOS.md. Cada superfície vira dois arquivos em client/imagens:
//   <nome>-cor.webp     a cor
//   <nome>-relevo.webp  quatro quadros lado a lado, em cinza: inclinação em x, em y, luz das frestas e altura
// O relevo vai em cinza porque o WebP perde metade da nitidez da cor, e um mapa de normais é quase só cor.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INCLINACAO_MAXIMA } from '../client/shaders/texturas.js';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SAIDA = fileURLToPath(new URL('../client/imagens/', import.meta.url));
const SUPERFICIES = [
  { nome: 'casca', de: 'bark_brown_02', lado: 1024, relevo: 768, cor: 0.66, detalhe: 0.5 },
  { nome: 'folhas', de: 'leaves_forest_ground', lado: 1024, relevo: 768, cor: 0.62, detalhe: 0.45 },
  { nome: 'terra', de: 'forrest_ground_01', lado: 768, relevo: 512, cor: 0.62, detalhe: 0.45 },
];

const PAGINA = `<!doctype html><meta charset="utf-8"><body><script type="module">
const enviar = (dados) => fetch('/', { method: 'POST', body: JSON.stringify(dados) });
addEventListener('unhandledrejection', (e) => enviar({ erro: String(e.reason) }));
const abrir = async (nome, lado) => {
  const img = new Image();
  img.src = '/' + nome + '.jpg';
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = lado;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, lado, lado);
  return ctx;
};
const pontos = (ctx) => ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
const saida = {};
for (const s of ${JSON.stringify(SUPERFICIES)}) {
  saida[s.nome + '-cor'] = (await abrir(s.de + '_diff', s.lado)).canvas.toDataURL('image/webp', s.cor);
  const [normal, ao, alto] = await Promise.all(['_nor_gl', '_ao', '_disp'].map(async (m) => pontos(await abrir(s.de + m, s.relevo))));
  const tira = document.createElement('canvas');
  tira.width = s.relevo * 4;
  tira.height = s.relevo;
  const ctx = tira.getContext('2d');
  const quadro = ctx.createImageData(tira.width, tira.height);
  let [menor, maior] = [255, 0];
  for (let i = 0; i < alto.length; i += 4) { menor = Math.min(menor, alto[i]); maior = Math.max(maior, alto[i]); }
  for (let y = 0; y < s.relevo; y++) for (let x = 0; x < s.relevo; x++) {
    const i = (y * s.relevo + x) * 4;
    const [nx, ny, nz] = [0, 1, 2].map((c) => normal[i + c] / 127.5 - 1);
    const inclina = (v) => 255 * (Math.max(-1, Math.min(1, v / Math.max(nz, 0.05) / ${INCLINACAO_MAXIMA})) * 0.5 + 0.5);
    [inclina(-nx), inclina(ny), ao[i], 255 * (alto[i] - menor) / (maior - menor)].forEach((v, k) => {
      const j = (y * tira.width + x + k * s.relevo) * 4;
      quadro.data.set([v, v, v, 255], j);
    });
  }
  ctx.putImageData(quadro, 0, 0);
  saida[s.nome + '-relevo'] = tira.toDataURL('image/webp', s.detalhe);
}
// As nove folhas soltas, já recortadas, numa grade de 3 por 3.
{
  const LADO = 576;
  const cor = await abrir('LeafSet024_Color', LADO);
  const opaco = pontos(await abrir('LeafSet024_Opacity', LADO));
  const quadro = cor.getImageData(0, 0, LADO, LADO);
  for (let i = 0; i < opaco.length; i += 4) quadro.data[i + 3] = opaco[i];
  cor.putImageData(quadro, 0, 0);
  saida.ramo = cor.canvas.toDataURL('image/webp', 0.8);
}
await enviar(saida);
</script>`;

const originais = process.argv[2];
if (!originais) {
  console.error('Uso: node ferramentas/texturas.js <pasta com os originais>');
  process.exit(1);
}
const perfil = await mkdtemp(join(tmpdir(), 'horizonte-texturas-'));
let chegou;
const chegada = new Promise((pronto) => { chegou = pronto; });
// A página lê os originais daqui e devolve os prontos por POST.
const servidor = createServer(async (req, res) => {
  if (req.method === 'POST') {
    const partes = [];
    for await (const parte of req) partes.push(parte);
    res.end();
    chegou(JSON.parse(Buffer.concat(partes).toString()));
  } else if (req.url === '/') res.writeHead(200, { 'content-type': 'text/html' }).end(PAGINA);
  else readFile(join(originais, basename(req.url))).then((b) => res.end(b), () => res.writeHead(404).end());
});
await new Promise((pronto) => servidor.listen(0, '127.0.0.1', pronto));
const chrome = spawn(CHROME, ['--headless', '--disable-gpu', `--user-data-dir=${perfil}`, `http://127.0.0.1:${servidor.address().port}/`], { stdio: 'ignore' });
try {
  const saida = await Promise.race([chegada, new Promise((_, falhou) => setTimeout(falhou, 60000, new Error('A página não respondeu')))]);
  if (saida.erro) throw new Error(saida.erro);
  let total = 0;
  for (const [nome, dados] of Object.entries(saida)) {
    const bytes = Buffer.from(dados.split(',')[1], 'base64');
    await writeFile(join(SAIDA, `${nome}.webp`), bytes);
    total += bytes.length;
    console.log(`${nome}.webp`, Math.round(bytes.length / 1024), 'kB');
  }
  console.log('total', Math.round(total / 1024), 'kB');
} finally {
  const saiu = new Promise((pronto) => chrome.once('exit', pronto));
  chrome.kill();
  await saiu;
  servidor.close();
  servidor.closeAllConnections();
  await rm(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
process.exit();
