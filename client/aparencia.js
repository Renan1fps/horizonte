// Como cada pessoa se veste. Só aparência: não muda nada do jogo. Quem sabe quantas opções existem é este arquivo;
// o servidor só repassa quatro inteiros de 0 a 7.

/** @typedef {{corpo:number, capacete:number, cor:number, detalhe:number}} Aparencia */

/** As partes, na ordem em que aparecem na tela, com o nome de cada opção. */
export const PARTES = [
  { nome: 'corpo', titulo: 'Traje', opcoes: ['Remendado', 'Blindado', 'Andarilho', 'Mergulhador'] },
  { nome: 'capacete', titulo: 'Capacete', opcoes: ['Redondo', 'Escafandro', 'Soldador', 'Filtro', 'Panorâmico'] },
  { nome: 'cor', titulo: 'Cor do pano', opcoes: ['Areia', 'Grafite', 'Oliva', 'Ferrugem', 'Petróleo', 'Vinho', 'Osso', 'Ocre'] },
  { nome: 'detalhe', titulo: 'Detalhe', opcoes: ['Antena', 'Cachecol', 'Flâmula', 'Corda', 'Lanterna'] },
];

/** O pano claro e o escuro de cada cor. Todos apagados: a cor viva é a que distingue os jogadores. */
export const PANOS = [
  ['#6b6250', '#3d3a33'], ['#44494d', '#25282b'], ['#535a37', '#31342a'], ['#7a4028', '#43291f'],
  ['#2d5359', '#1e3336'], ['#602b35', '#361f24'], ['#a39a84', '#5a5346'], ['#8a6528', '#4d3b20'],
];

const CHAVE = 'horizonte.aparencia';
let naMemoria = null; // se o navegador bloquear o armazenamento, vale enquanto a página estiver aberta

/** Sempre as quatro partes. O que faltar ou não existir vira a primeira opção. @returns {Aparencia} */
export function aparenciaPossivel(obj) {
  return Object.fromEntries(PARTES.map(({ nome, opcoes }) => {
    const n = obj?.[nome];
    return [nome, Number.isInteger(n) && n >= 0 && n < opcoes.length ? n : 0];
  }));
}

/** @returns {Aparencia} */
export function lerAparencia() {
  try {
    return aparenciaPossivel(naMemoria ?? JSON.parse(localStorage.getItem(CHAVE)));
  } catch {
    return aparenciaPossivel(null);
  }
}

/** @param {Aparencia} nova */
export function salvarAparencia(nova) {
  naMemoria = aparenciaPossivel(nova);
  try {
    localStorage.setItem(CHAVE, JSON.stringify(naMemoria));
  } catch {
    // Ver naMemoria.
  }
}

/** Uma das possíveis, para quem não quer escolher. @returns {Aparencia} */
export const sortearAparencia = () =>
  Object.fromEntries(PARTES.map(({ nome, opcoes }) => [nome, Math.floor(Math.random() * opcoes.length)]));
