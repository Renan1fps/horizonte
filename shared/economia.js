// Perfil, melhorias e ganhos. Funções puras: nunca alteram o objeto recebido.
import { CONFIG } from './config.js';

/** @typedef {import('./contratos.js').Perfil} Perfil */
/** @typedef {import('./contratos.js').Equipamento} Equipamento */
/** @typedef {import('./contratos.js').Resultado} Resultado */

const { custoMelhoria, compraExtra, extraMax } = CONFIG.perfil;
const NIVEL_MAXIMO = custoMelhoria.length;
const PARTIDAS_GUARDADAS = 20;
const MELHORIAS = ['tanque', 'mochila', 'coldre'];

/** A que vale para quem não escolheu, ou mandou uma que não existe. */
export const ARMA_PADRAO = 'lancadora';
export const validarArma = (nome) => (typeof nome === 'string' && Object.hasOwn(CONFIG.armas, nome) ? nome : ARMA_PADRAO);

const PECAS = Object.keys(CONFIG.pecas);
/** Só as que existem, uma vez cada, sempre na mesma ordem. @returns {import('./contratos.js').Peca[]} */
export const validarPecas = (lista) => (Array.isArray(lista) ? PECAS.filter((nome) => lista.includes(nome)) : []);

/** A arma como ela fica com essas peças: os mesmos campos de CONFIG.armas. */
export function armaCom(nome, pecas = []) {
  const arma = { ...CONFIG.armas[validarArma(nome)] };
  for (const peca of validarPecas(pecas)) {
    const { penteMult = 1, ruidoMult = 1, alcanceMult = 1, dispersaoMult = 1, coiceMult = 1 } = CONFIG.pecas[peca];
    arma.pente = Math.ceil(arma.pente * penteMult);
    arma.ruido *= ruidoMult;
    arma.alcance *= alcanceMult;
    arma.dispersao = { cintura: arma.dispersao.cintura * dispersaoMult, mirando: arma.dispersao.mirando * dispersaoMult };
    arma.coice *= coiceMult;
  }
  return arma;
}

const pecasDeTodas = (obj) =>
  Object.fromEntries(Object.keys(CONFIG.armas).map((arma) => [arma, validarPecas(obj?.[arma])]));

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ehContagem = (v) => Number.isSafeInteger(v) && v >= 0;
const limitar = (v, max) => (Number.isFinite(v) ? Math.min(Math.max(Math.trunc(v), 0), max) : 0);

/** Sempre os quatro índices, inteiros de 0 a 7; o que não servir vira 0. @returns {import('./contratos.js').Aparencia} */
export const validarAparencia = (obj) =>
  Object.fromEntries(['corpo', 'capacete', 'cor', 'detalhe'].map((nome) => [nome, limitar(obj?.[nome], 7)]));

/** @returns {Perfil} */
export function perfilNovo() {
  return {
    versao: 1,
    pontos: 0,
    niveis: { tanque: 0, mochila: 0, coldre: 0 },
    pecas: pecasDeTodas(null),
    partidasAplicadas: [],
    emExpedicao: null,
  };
}

function perfilValido(p) {
  return (
    ehObjeto(p) &&
    p.versao === 1 &&
    ehContagem(p.pontos) &&
    ehObjeto(p.niveis) &&
    MELHORIAS.every((nome) => ehContagem(p.niveis[nome]) && p.niveis[nome] <= NIVEL_MAXIMO) &&
    Array.isArray(p.partidasAplicadas) &&
    p.partidasAplicadas.every((id) => typeof id === 'string') &&
    (p.emExpedicao === null || (ehObjeto(p.emExpedicao) && ehContagem(p.emExpedicao.custo)))
  );
}

/** Devolve uma cópia só com os campos conhecidos, ou um perfil novo se algo estiver errado. */
export function validarPerfil(obj) {
  if (!perfilValido(obj)) return perfilNovo();
  const { tanque, mochila, coldre } = obj.niveis;
  return {
    versao: 1,
    pontos: obj.pontos,
    niveis: { tanque, mochila, coldre },
    pecas: pecasDeTodas(obj.pecas), // perfil antigo não tem
    partidasAplicadas: obj.partidasAplicadas.slice(-PARTIDAS_GUARDADAS),
    emExpedicao: obj.emExpedicao && { custo: obj.emExpedicao.custo },
  };
}

function limitarExtras(extras) {
  return { municao: limitar(extras?.municao, extraMax), iscas: limitar(extras?.iscas, extraMax) };
}

/** Limita os níveis a 0–3 e os extras a 0–5; o que não for número vira 0, e arma desconhecida vira a padrão. @returns {Equipamento} */
export function validarEquipamento(obj) {
  const niveis = Object.fromEntries(
    MELHORIAS.map((nome) => [nome, limitar(obj?.niveis?.[nome], NIVEL_MAXIMO)]),
  );
  return { niveis, extras: limitarExtras(obj?.extras), arma: validarArma(obj?.arma), pecas: validarPecas(obj?.pecas) };
}

/** @returns {Perfil|null} null se já está no máximo ou se faltam pontos */
export function comprarMelhoria(perfil, nome) {
  if (!MELHORIAS.includes(nome)) return null;
  const nivel = perfil.niveis[nome];
  if (nivel >= NIVEL_MAXIMO || perfil.pontos < custoMelhoria[nivel]) return null;
  return {
    ...structuredClone(perfil),
    pontos: perfil.pontos - custoMelhoria[nivel],
    niveis: { ...perfil.niveis, [nome]: nivel + 1 },
  };
}

/** @returns {Perfil|null} null se já tem, se não existe ou se faltam pontos */
export function comprarPeca(perfil, arma, peca) {
  if (!Object.hasOwn(CONFIG.armas, arma) || !PECAS.includes(peca)) return null;
  const pecas = pecasDeTodas(perfil.pecas);
  const { custo } = CONFIG.pecas[peca];
  if (pecas[arma].includes(peca) || perfil.pontos < custo) return null;
  pecas[arma] = validarPecas([...pecas[arma], peca]);
  return { ...structuredClone(perfil), pontos: perfil.pontos - custo, pecas };
}

/** @returns {number} */
export function custoExtras(extras) {
  const { municao, iscas } = limitarExtras(extras);
  return (municao + iscas) * compraExtra;
}

/**
 * Paga os extras e marca o perfil como em expedição. Se outra expedição sumiu sem resultado, os
 * extras dela voltam antes.
 * @returns {{perfil:Perfil, equipamento:Equipamento}|null} null se faltam pontos
 */
export function iniciarExpedicao(perfil, extras, arma) {
  const base = cancelarExpedicao(perfil);
  const custo = custoExtras(extras);
  if (base.pontos < custo) return null;
  return {
    perfil: { ...base, pontos: base.pontos - custo, emExpedicao: { custo } },
    equipamento: validarEquipamento({ niveis: base.niveis, extras, arma, pecas: base.pecas?.[validarArma(arma)] }),
  };
}

/**
 * Soma o ganho e os extras devolvidos, uma vez só por partida.
 * @param {Perfil} perfil @param {Resultado} resultado @param {string} meuId @returns {Perfil}
 */
export function aplicarResultado(perfil, resultado, meuId) {
  const novo = structuredClone(perfil);
  const meu = resultado.jogadores.find(({ id }) => id === meuId);
  if (!meu || novo.partidasAplicadas.includes(resultado.partidaId)) return novo;
  novo.pontos += meu.ganho + meu.extrasDevolvidos;
  novo.partidasAplicadas = [...novo.partidasAplicadas, resultado.partidaId].slice(-PARTIDAS_GUARDADAS);
  novo.emExpedicao = null;
  return novo;
}

/** @returns {Perfil} */
export function cancelarExpedicao(perfil) {
  const novo = structuredClone(perfil);
  novo.pontos += novo.emExpedicao?.custo ?? 0;
  novo.emExpedicao = null;
  return novo;
}
