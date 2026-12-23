// Um JSON por partida em registros/, sem nome, id de pessoa, IP ou token.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA = fileURLToPath(new URL('../registros', import.meta.url));

/**
 * J1 a J4 seguem a cor de cada pessoa, como `jogador` em `resumo.itensExtraidos`, que vai de 0 a 3.
 * @param {import('../shared/contratos.js').Resultado} resultado
 * @param {object} resumo  de partida.resumo()
 * @param {string} [pasta]
 * @returns {Promise<string>} caminho do arquivo
 */
export async function gravarRegistro(resultado, resumo, pasta = PASTA) {
  const { partidaId, jogadores, ...geral } = resultado;
  const { cores, ...contagens } = resumo;
  const gravadoEm = new Date().toISOString();
  const registro = {
    versao: 1,
    partidaId,
    gravadoEm,
    ...geral,
    jogadores: jogadores.map(({ id, nome, ...j }, i) => ({ jogador: `J${(cores?.[i] ?? i) + 1}`, ...j })),
    resumo: contagens,
  };
  await mkdir(pasta, { recursive: true });
  const arquivo = join(pasta, `${gravadoEm.replace(/[:.]/g, '-')}-${partidaId.slice(0, 8)}.json`);
  await writeFile(arquivo, `${JSON.stringify(registro, null, 2)}\n`);
  return arquivo;
}
