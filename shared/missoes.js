// Missões: o que o grupo pode combinar na base. Só regras puras, para a sala, a partida e a tela dizerem o mesmo.

/** @typedef {import('./contratos.js').MissaoOferecida} MissaoOferecida */
/** @typedef {import('./contratos.js').MissaoEstado} MissaoEstado */

/**
 * O que a partida conta, para medir o progresso. No fim, `carga` só tem a de quem saiu na nave.
 * @typedef {{carga:{sucata:number, cristal:number}, valor:number, nucleo:boolean,
 *   mortos:{maquina:number, sifao:number, batedor:number}, quantos:number, noFundo:number,
 *   quedas:number, mortes:number}} Contas
 */

/** Por tamanho de grupo, de 1 a 4. entrega: só vale o que sai na nave; senão, basta ter feito e alguém sair. */
const MISSOES = [
  { id: 'sucata', titulo: 'Encher o porão', dificuldade: 1, premio: 5, meta: [4, 7, 10, 12], entrega: true,
    texto: (n) => `Voltem com ${n} sucatas.`, feito: (c) => c.carga.sucata },
  { id: 'batedor', titulo: 'Calar o céu', dificuldade: 1, premio: 5, meta: [1, 1, 2, 2],
    texto: (n) => (n === 1 ? 'Derrubem um batedor.' : `Derrubem ${n} batedores.`), feito: (c) => c.mortos.batedor },
  { id: 'sifoes', titulo: 'Respirar em paz', dificuldade: 1, premio: 6, meta: [3, 6, 9, 12],
    texto: (n) => `Matem ${n} sifões.`, feito: (c) => c.mortos.sifao },
  { id: 'cristais', titulo: 'Brilho do Fundo', dificuldade: 2, premio: 8, meta: [2, 3, 4, 5], entrega: true,
    texto: (n) => `Voltem do Fundo com ${n} cristais.`, feito: (c) => c.carga.cristal },
  { id: 'maquina', titulo: 'Caçar a caçadora', dificuldade: 2, premio: 9, meta: [1, 1, 1, 2],
    texto: (n) => (n === 1 ? 'Derrubem a máquina.' : `Derrubem a máquina ${n} vezes.`), feito: (c) => c.mortos.maquina },
  { id: 'intactos', titulo: 'Sem um arranhão', dificuldade: 3, premio: 12, meta: [6, 12, 16, 20], entrega: true,
    texto: (n) => `Voltem com ${n} pontos em itens sem ninguém cair.`, feito: (c) => c.valor, falhou: (c) => c.quedas > 0 },
  { id: 'nucleo', titulo: 'O coração do vale', dificuldade: 3, premio: 12, meta: [1, 1, 1, 1], entrega: true,
    texto: () => 'Voltem com o Núcleo.', feito: (c) => Number(c.nucleo) },
  { id: 'todos', titulo: 'Ninguém fica para trás', dificuldade: 3, premio: 14, meta: [null, 2, 3, 4], entrega: true,
    texto: () => 'Vão todos ao Fundo e voltem todos vivos.', feito: (c) => c.noFundo, falhou: (c) => c.mortes > 0 },
];

const comId = new Map(MISSOES.map((m) => [m.id, m]));
const metaDe = (m, quantos) => m?.meta[quantos - 1] ?? null;

/** A missão como ela é para esse grupo, ou null se não existe ou não faz sentido nele. @returns {MissaoOferecida|null} */
export function descreverMissao(id, quantos) {
  const m = comId.get(id);
  const meta = metaDe(m, quantos);
  if (meta === null) return null;
  return { id, titulo: m.titulo, texto: m.texto(meta), dificuldade: m.dificuldade, premio: m.premio, meta };
}

/** Todas em ordem sorteada. A sala guarda uma ordem por partida. @param {() => number} aleatorio @returns {string[]} */
export function embaralharMissoes(aleatorio) {
  const ids = MISSOES.map(({ id }) => id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

/** Três: uma de cada dificuldade, da mais fácil à mais difícil. Só troca com o grupo se uma deixa de servir. @returns {MissaoOferecida[]} */
export function oferecerMissoes(ordem, quantos) {
  const servem = ordem.map((id) => descreverMissao(id, quantos)).filter(Boolean);
  return [1, 2, 3].map((d) => servem.find(({ dificuldade }) => dificuldade === d)).filter(Boolean);
}

/** @param {string} id @param {Contas} contas @returns {MissaoEstado} */
export function medirMissao(id, contas) {
  const m = comId.get(id);
  const meta = metaDe(m, contas.quantos);
  const feito = Math.min(meta, m.feito(contas));
  const falhou = m.falhou?.(contas) ?? false;
  return { id, feito, meta, pronta: !falhou && feito >= meta, falhou };
}

/** Falta voltar com aquilo, ou já está garantida para quem sair? */
export const precisaEntregar = (id) => comId.get(id)?.entrega === true;
