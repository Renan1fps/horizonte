// HTTP que entrega dist/, WebSocket em /ws e o ciclo de 20 Hz. Nunca registra IP, nome ou token.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { CONFIG } from '../shared/config.js';
import { criarPartida as criarPartidaPadrao } from './partida.js';
import { gravarRegistro } from './registro.js';
import { criarSalas } from './salas.js';

// Sem HOST e PORT, o jogo só existe neste computador.
const ENDERECO = '127.0.0.1';
const PORTA = 47311;
const DT_MAXIMO = 0.25;
const MENSAGEM_MAXIMA = 1024; // acima disso, ignora
const QUADRO_MAXIMO = 64 * 1024; // acima disso, o ws derruba a conexão
const MENSAGENS_POR_SEGUNDO = 100;
const FILA_MAXIMA = 64 * 1024; // conexão lenta pula estados em vez de acumular
const CONEXOES = 200; // bem acima das 80 pessoas que cabem nas salas
const BATIMENTO_MS = 5000;
const CODIGO_SUBSTITUIDA = 4001; // client/rede.js não reconecta ao receber este código

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
};

async function entregarArquivo(req, res) {
  try {
    const caminho = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const arquivo = resolve(DIST, `.${caminho === '/' ? '/index.html' : caminho}`);
    if (!arquivo.startsWith(DIST + sep)) throw new Error('fora de dist');
    const conteudo = await readFile(arquivo);
    res.writeHead(200, {
      'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
      // O nome do que está em assets/ muda junto com o conteúdo: quem já baixou não baixa de novo.
      ...(arquivo.startsWith(join(DIST, 'assets') + sep) && { 'cache-control': 'public, max-age=31536000, immutable' }),
    });
    res.end(conteudo);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado. Se for a página inicial, rode npm run build antes.');
  }
}

function lerMensagem(dados, binaria) {
  if (binaria || dados.length > MENSAGEM_MAXIMA) return null;
  try {
    return JSON.parse(dados.toString());
  } catch {
    return null;
  }
}

/** O endereço de quem conectou, só para os limites de tentativas. Nunca é gravado. */
export function enderecoDe(req, atrasDoRailway) {
  const doProxy = atrasDoRailway && req.headers['x-real-ip'];
  const ip = (doProxy || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  // Uma casa com IPv6 recebe um bloco /64 inteiro: conta como um endereço só.
  if (!ip.includes(':')) return ip;
  const [inicio, fim] = ip.split('::').map((parte) => parte.split(':').filter(Boolean));
  const zeros = fim ? Array(Math.max(0, 8 - inicio.length - fim.length)).fill('0') : [];
  return [...inicio, ...zeros, ...(fim ?? [])].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

function atender(ws, salas, endereco) {
  const conexao = salas.conectar(
    (msg) => {
      if (ws.readyState !== ws.OPEN) return;
      if (msg.tipo === 'estado' && ws.bufferedAmount > FILA_MAXIMA) return;
      ws.send(JSON.stringify(msg));
    },
    () => ws.close(CODIGO_SUBSTITUIDA),
    endereco,
  );

  let janela = performance.now();
  let naJanela = 0;
  ws.on('message', (dados, binaria) => {
    const agora = performance.now();
    if (agora - janela >= 1000) {
      janela = agora;
      naJanela = 0;
    }
    if (++naJanela > MENSAGENS_POR_SEGUNDO) {
      ws.terminate();
      return;
    }
    conexao.receber(lerMensagem(dados, binaria));
  });
  ws.on('close', () => conexao.fechar());
  ws.on('error', () => ws.terminate());

  ws.vivo = true;
  ws.on('pong', () => {
    ws.vivo = true;
  });
}

/** Chama passo(dt) a 20 Hz em média, mesmo com o relógio grosso do Windows. */
function iniciarCiclo(passo) {
  const intervalo = 1000 / CONFIG.tickHz;
  let antes = performance.now();
  let proximo = antes + intervalo;
  let timer;
  function ciclo() {
    const agora = performance.now();
    passo(Math.min((agora - antes) / 1000, DT_MAXIMO));
    antes = agora;
    proximo += intervalo;
    if (proximo < agora) proximo = agora + intervalo; // atrasou demais: não tenta compensar
    timer = setTimeout(ciclo, proximo - performance.now());
  }
  timer = setTimeout(ciclo, intervalo);
  return () => clearTimeout(timer);
}

/**
 * PORT, HOST e o sinal de estar no Railway. Uma porta inválida é erro: trocar em silêncio esconderia o engano.
 * @param {Record<string, string|undefined>} env
 */
export function lerAmbiente(env) {
  const porta = env.PORT ? Number(env.PORT) : PORTA;
  if (!Number.isInteger(porta) || porta < 0 || porta > 65535) throw new Error(`PORT inválida: ${env.PORT}`);
  const endereco = env.HOST || ENDERECO;
  // Lá, só o proxy do Railway chega aqui, e ele troca o x-real-ip de quem tentar inventar um.
  return { porta, endereco, atrasDoRailway: Boolean(env.RAILWAY_ENVIRONMENT_ID) };
}

/** @returns {Promise<{porta:number, fechar:() => Promise<void>}>} */
export function iniciarServidor({
  porta = PORTA,
  endereco = ENDERECO,
  atrasDoRailway = false,
  maxSalas,
  criarPartida = criarPartidaPadrao,
  aoTerminar = (resultado, resumo) => {
    gravarRegistro(resultado, resumo).catch((erro) => {
      console.error(`Registro não gravado: ${erro.message}`);
    });
  },
} = {}) {
  const http = createServer(entregarArquivo);
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: QUADRO_MAXIMO });
  const salas = criarSalas({ criarPartida, aoTerminar, maxSalas });
  wss.on('connection', (ws, req) => {
    if (wss.clients.size > CONEXOES) ws.terminate();
    else atender(ws, salas, enderecoDe(req, atrasDoRailway));
  });

  return new Promise((pronto, falhou) => {
    wss.once('error', falhou);
    http.listen(porta, endereco, () => {
      const pararCiclo = iniciarCiclo((dt) => salas.passo(dt));
      const batimento = setInterval(() => {
        for (const ws of wss.clients) {
          if (!ws.vivo) {
            ws.terminate();
            continue;
          }
          ws.vivo = false;
          ws.ping();
        }
      }, BATIMENTO_MS);

      pronto({
        porta: http.address().port,
        fechar() {
          pararCiclo();
          clearInterval(batimento);
          for (const ws of wss.clients) ws.terminate();
          wss.close();
          return new Promise((fechado) => http.close(() => fechado()));
        },
      });
    });
  });
}

const executado = process.argv[1] && resolve(process.argv[1]).toLowerCase();
if (executado === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    const opcoes = lerAmbiente(process.env);
    const { porta } = await iniciarServidor(opcoes);
    console.log(`Servidor do jogo em http://${opcoes.endereco}:${porta}`);
  } catch (erro) {
    console.error(`Servidor do jogo: ${erro.message}`);
    process.exit(1);
  }
}
