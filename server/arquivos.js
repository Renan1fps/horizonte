// Entrega os arquivos do jogo: tipo certo, código comprimido e cache pelo nome.
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const comprimir = promisify(gzip); // fora da linha principal: não atrasa o ciclo do jogo
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};
const COMPRIME = new Set(['.html', '.js', '.css']); // o WebP já vem comprimido

/** Pura. O navegador aceita gzip? `q=0` é recusa. */
export function aceitaGzip(cabecalho = '') {
  return cabecalho.toLowerCase().split(',').some((parte) => {
    const [nome, ...opcoes] = parte.split(';').map((s) => s.trim());
    return nome === 'gzip' && !opcoes.some((o) => /^q=0(\.0*)?$/.test(o));
  });
}

/** @param {string} pasta  caminho absoluto do que pode ser entregue */
export function criarEntrega(pasta) {
  const guardados = new Map(); // caminho em assets/ → código já comprimido

  async function comprimido(arquivo, conteudo, fixo) {
    if (guardados.has(arquivo)) return guardados.get(arquivo);
    const menor = await comprimir(conteudo);
    if (fixo) guardados.set(arquivo, menor);
    return menor;
  }

  return async function entregarArquivo(req, res) {
    try {
      const caminho = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const arquivo = resolve(pasta, `.${caminho === '/' ? '/index.html' : caminho}`);
      if (!arquivo.startsWith(pasta + sep)) throw new Error('fora da pasta');
      let conteudo = await readFile(arquivo);
      const tipo = extname(arquivo);
      // O nome do que está em assets/ muda junto com o conteúdo: quem já baixou não baixa de novo.
      // A página aponta para esses nomes, então ela é sempre conferida.
      const fixo = arquivo.startsWith(join(pasta, 'assets') + sep);
      const cabecalhos = {
        'content-type': TIPOS[tipo] ?? 'application/octet-stream',
        'cache-control': fixo ? 'public, max-age=31536000, immutable' : 'no-cache',
      };
      if (COMPRIME.has(tipo)) {
        cabecalhos.vary = 'Accept-Encoding';
        if (aceitaGzip(req.headers['accept-encoding'])) {
          conteudo = await comprimido(arquivo, conteudo, fixo);
          cabecalhos['content-encoding'] = 'gzip';
        }
      }
      cabecalhos['content-length'] = conteudo.length;
      res.writeHead(200, cabecalhos);
      res.end(conteudo);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado. Se for a página inicial, rode npm run build antes.');
    }
  };
}
