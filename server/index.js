// ESQUELETO: a rede é da T03. Entrega dist/, aceita /ws e chama a sala a 20 Hz.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { CONFIG } from '../shared/config.js';
import { criarPartida } from './partida.js';
import { gravarRegistro } from './registro.js';
import { criarSala } from './sala.js';

const ENDERECO = '127.0.0.1';
const PORTA = 47311;
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

const http = createServer(async (req, res) => {
  try {
    const caminho = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const arquivo = resolve(DIST, `.${caminho === '/' ? '/index.html' : caminho}`);
    if (!arquivo.startsWith(DIST + sep)) throw new Error('fora de dist');
    const conteudo = await readFile(arquivo);
    res.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' });
    res.end(conteudo);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado. Se for a página inicial, rode npm run build antes.');
  }
});

const sala = criarSala({ criarPartida, aoTerminar: gravarRegistro });
const wss = new WebSocketServer({ server: http, path: '/ws' });
wss.on('connection', (ws) => {
  const conexao = sala.conectar((msg) => ws.send(JSON.stringify(msg)));
  ws.on('message', (dados) => conexao.receber(dados));
  ws.on('close', () => conexao.fechar());
  ws.on('error', () => ws.terminate());
});
wss.on('error', (erro) => {
  console.error(`Servidor do jogo: ${erro.message}`);
  process.exit(1);
});

let antes = performance.now();
setInterval(() => {
  const agora = performance.now();
  sala.passo(Math.min((agora - antes) / 1000, 0.25));
  antes = agora;
}, 1000 / CONFIG.tickHz);

http.listen(PORTA, ENDERECO, () => {
  console.log(`Servidor do jogo em http://${ENDERECO}:${PORTA}`);
});
