// Comprime em Opus os tiros de client/audio (WAV) e confere o resultado.
//
//   node ferramentas/comprimir-tiros.js [kbps]
//
// Usa o codificador do Chrome já instalado, numa janela invisível: não precisa de ffmpeg.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PASTA = fileURLToPath(new URL('../client/audio/', import.meta.url));
const PORTA = 47392;
const kbps = Number(process.argv[2] ?? 96);

/** Rodam dentro da página. */
const NA_PAGINA = /* js */ `
const abrir = async (nome) => (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(nome)).arrayBuffer())).getChannelData(0);
const emTexto = (bytes) => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
async function comprimir(nome, bitrate) {
  const dados = await abrir(nome);
  const pacotes = [];
  let cabeca;
  const codificador = new AudioEncoder({
    output(p, meta) {
      cabeca ??= meta?.decoderConfig?.description;
      const b = new Uint8Array(p.byteLength); p.copyTo(b); pacotes.push(emTexto(b));
    },
    error(e) { throw e; },
  });
  codificador.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate, opus: { application: 'audio', signal: 'music', complexity: 10, frameDuration: 20000 } });
  const comFolga = new Float32Array(Math.ceil((dados.length + 960) / 960) * 960);
  comFolga.set(dados);
  codificador.encode(new AudioData({ format: 'f32', sampleRate: 48000, numberOfFrames: comFolga.length, numberOfChannels: 1, timestamp: 0, data: comFolga }));
  await codificador.flush();
  const d = cabeca instanceof ArrayBuffer ? cabeca : cabeca.buffer.slice(cabeca.byteOffset, cabeca.byteOffset + cabeca.byteLength);
  return { amostras: dados.length, cabeca: emTexto(d), pacotes };
}
/** Estalo: pico e energia dos primeiros 5 ms. Erro: energia da diferença, em dB abaixo do som, por trecho. */
async function comparar(a, b) {
  const [x, y] = [await abrir(a), await abrir(b)];
  let atraso = 0, melhor = -Infinity;
  for (let k = -480; k <= 480; k++) { let s = 0; for (let i = 480; i < 9600; i++) s += x[i] * (y[i + k] ?? 0); if (s > melhor) { melhor = s; atraso = k; } }
  const pico = (d, de, ate) => d.subarray(de, ate).reduce((m, s) => Math.max(m, Math.abs(s)), 0);
  const energia = (d, de, ate) => { let s = 1e-12; for (let i = de; i < ate; i++) s += (d[i] ?? 0) ** 2; return 10 * Math.log10(s); };
  const primeiro = x.findIndex((s) => Math.abs(s) > 0.3);
  const erro = (de, ate) => { let s = 1e-12; for (let i = de; i < ate; i++) s += (x[i] - (y[i + atraso] ?? 0)) ** 2; return Math.round(energia(x, de, ate) - 10 * Math.log10(s)); };
  return JSON.stringify({
    atrasoAmostras: atraso, segundos: [x.length / 48000, y.length / 48000].map((s) => +s.toFixed(3)),
    pico: [pico(x, 0, x.length), pico(y, 0, y.length)].map((s) => +s.toFixed(2)),
    estalo5msDb: +(energia(y, primeiro + atraso, primeiro + atraso + 240) - energia(x, primeiro, primeiro + 240)).toFixed(2),
    subidaMs: [x, y].map((d) => { const p = pico(d, 0, 4800); return +((d.findIndex((s) => Math.abs(s) > p * 0.7) - d.findIndex((s) => Math.abs(s) > p * 0.1)) / 48).toFixed(2); }),
    sinalSobreErroDb: { estalo: erro(primeiro, primeiro + 1440), corpo: erro(1440, 14400) },
  });
}`;

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});

/** Uma página de Ogg. `tipo`: 0 no meio, 2 na primeira, 4 na última. */
function pagina(pacotes, granulo, numero, tipo) {
  const tamanhos = pacotes.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  const cabeca = Buffer.alloc(27 + tamanhos.length);
  cabeca.write('OggS', 0);
  cabeca[5] = tipo;
  cabeca.writeBigUInt64LE(BigInt(granulo), 6);
  cabeca.writeUInt32LE(0x7469726f, 14); // o número desta trilha: qualquer um serve
  cabeca.writeUInt32LE(numero, 18);
  cabeca[26] = tamanhos.length;
  cabeca.set(tamanhos, 27);
  const b = Buffer.concat([cabeca, ...pacotes]);
  let crc = 0;
  for (const byte of b) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ byte) & 255]) >>> 0;
  b.writeUInt32LE(crc, 22);
  return b;
}

function emOgg({ amostras, cabeca, pacotes }) {
  const pula = cabeca.readUInt16LE(10); // amostras que o codificador põe antes do som
  const quem = 'horizonte';
  const notas = Buffer.alloc(8 + 4 + quem.length + 4);
  notas.write('OpusTags', 0);
  notas.writeUInt32LE(quem.length, 8);
  notas.write(quem, 12);
  const paginas = [pagina([cabeca], 0, 0, 2), pagina([notas], 0, 1, 0)];
  const usados = pacotes.slice(0, Math.ceil((amostras + pula) / 960));
  for (let i = 0; i < usados.length; i += 40) {
    const lote = usados.slice(i, i + 40);
    const ultima = i + 40 >= usados.length;
    paginas.push(pagina(lote, ultima ? amostras + pula : (i + lote.length) * 960, paginas.length, ultima ? 4 : 0));
  }
  return Buffer.concat(paginas);
}

const servidor = createServer((req, res) => {
  const nome = req.url.slice(1);
  if (nome === '') return res.setHeader('content-type', 'text/html').end(`<script>${NA_PAGINA}</script>`);
  if (!/^[a-z]+-\d\.(wav|ogg)$/.test(nome)) return res.writeHead(404).end();
  return res.end(readFileSync(join(PASTA, nome)));
}).listen(PORTA, '127.0.0.1');
const perfil = mkdtempSync(join(tmpdir(), 'horizonte-tiros-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--disable-gpu', `--remote-debugging-port=${PORTA + 1}`, `--user-data-dir=${perfil}`, `http://127.0.0.1:${PORTA}/`]);
try {
  let alvo;
  for (let i = 0; i < 60 && !alvo; i++) {
    await new Promise((r) => { setTimeout(r, 200); });
    const abas = await fetch(`http://127.0.0.1:${PORTA + 1}/json`).then((r) => r.json()).catch(() => []);
    alvo = abas.find((a) => a.url.startsWith(`http://127.0.0.1:${PORTA}`));
  }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl, { maxPayload: 1e8 });
  await new Promise((r) => { ws.once('open', r); });
  let id = 0;
  const rodar = (expression) => new Promise((pronto, falhou) => {
    const meu = ++id;
    ws.on('message', function ouvir(m) {
      const d = JSON.parse(m);
      if (d.id !== meu) return;
      ws.off('message', ouvir);
      if (d.result.exceptionDetails) falhou(new Error(d.result.exceptionDetails.exception?.description));
      else pronto(d.result.result.value);
    });
    ws.send(JSON.stringify({ id: meu, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  for (const arquivo of readdirSync(PASTA).filter((a) => a.endsWith('.wav'))) {
    const r = await rodar(`comprimir('${arquivo}', ${kbps * 1000})`);
    const ogg = emOgg({ amostras: r.amostras, cabeca: Buffer.from(r.cabeca, 'base64'), pacotes: r.pacotes.map((p) => Buffer.from(p, 'base64')) });
    const nome = arquivo.replace('.wav', '.ogg');
    writeFileSync(join(PASTA, nome), ogg);
    console.log(nome, `${(readFileSync(join(PASTA, arquivo)).length / 1000).toFixed(0)} KB -> ${(ogg.length / 1000).toFixed(0)} KB`, await rodar(`comparar('${arquivo}', '${nome}')`));
  }
  ws.close();
} finally {
  const fechou = new Promise((r) => { chrome.once('exit', r); });
  chrome.kill();
  servidor.close();
  await fechou;
  rmSync(perfil, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}
