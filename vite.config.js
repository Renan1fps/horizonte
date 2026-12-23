import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const PORTA_CLIENTE = 47310;
const PORTA_SERVIDOR = 47311;

/** Sobe o servidor do jogo junto com o Vite e o encerra com ele. */
function servidorDoJogo() {
  let filho = null;

  function parar() {
    const atual = filho;
    filho = null;
    if (!atual || atual.exitCode !== null) return Promise.resolve();
    return new Promise((pronto) => {
      atual.once('exit', pronto);
      atual.kill();
    });
  }

  function iniciar(logger) {
    // O canal ipc e o --import fazem o servidor sair mesmo se o Vite for morto à força.
    const sairComOPai = 'data:text/javascript,process.on("disconnect",()=>process.exit())';
    const novo = spawn(process.execPath, ['--import', sairComOPai, 'server/index.js'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      env: { ...process.env, DEBUG_JOGO: '1' },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    filho = novo;
    novo.once('exit', (codigo) => {
      if (filho !== novo) return;
      filho = null;
      logger.error(`Servidor do jogo parou (código ${codigo}). Corrija e rode npm run dev de novo.`);
    });
  }

  return {
    name: 'servidor-do-jogo',
    apply: 'serve',
    configureServer(vite) {
      // Só depois de o Vite ouvir: ao reiniciar, o anterior já fechou e soltou a porta.
      vite.httpServer?.once('listening', () => iniciar(vite.config.logger));
    },
    closeBundle: parar,
  };
}

export default defineConfig({
  plugins: [servidorDoJogo()],
  server: {
    host: '127.0.0.1',
    port: PORTA_CLIENTE,
    strictPort: true,
    proxy: {
      '/ws': { target: `ws://127.0.0.1:${PORTA_SERVIDOR}`, ws: true },
    },
  },
});
