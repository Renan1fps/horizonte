// Recorta e prepara as gravações de tiro de client/audio a partir da Free Firearm Sound Library (CC0; ver CREDITOS.md).
//
//   node ferramentas/tiros.js <pasta "Prepared SFX Library">
// Depois, node ferramentas/comprimir-tiros.js faz as versões em Opus.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calcularDisparo } from '../client/sintese/disparo.js';
import { gerador } from '../shared/terreno.js';

const TAXA = 32000;
// em: por onde procurar cada tiro, em segundos. aperta: quanto o corpo e o eco sobem em relação ao estalo.
// grave: dB a mais abaixo de 130 Hz. calculado: quanto entra do estampido de disparo.js, que dá corpo por baixo.
const ESCOLHAS = {
  lancadora: { arquivo: 'Model 12/K_17P.wav', em: [0.8, 6.95], dura: 2.2, aperta: 0.5, grave: 7, calculado: 0.35 },
  matraca: { arquivo: 'AK-47/C_31P.wav', em: [0.2, 4.25], dura: 0.95, aperta: 0.36, grave: 4, calculado: 0.5 },
  agulha: { arquivo: 'Mosin Nagant/M_26P.wav', em: [1, 5.95], dura: 3, aperta: 0.5, grave: 6, calculado: 0.35 },
};

function lerWav(arquivo) {
  const b = readFileSync(arquivo);
  let formato;
  for (let p = 12; p + 8 <= b.length;) {
    const nome = b.toString('latin1', p, p + 4);
    const n = b.readUInt32LE(p + 4);
    if (nome === 'fmt ') formato = { canais: b.readUInt16LE(p + 10), taxa: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (nome === 'data') {
      if (formato.bits !== 24) throw new Error('esperava 24 bits');
      const passo = 3 * formato.canais;
      const dados = Float32Array.from({ length: Math.floor(Math.min(n, b.length - p - 8) / passo) }, (_, i) => b.readIntLE(p + 8 + i * passo, 3) / 8388608);
      return { dados, taxa: formato.taxa }; // só o canal esquerdo: somar os dois apagaria parte do estalo
    }
    p += 8 + n + (n % 2);
  }
  throw new Error('sem som');
}

/** Passa-baixa por janela, já saindo na taxa menor. */
function reduzir(dados, taxa) {
  const razao = taxa / TAXA;
  const meio = Math.round(24 * razao);
  const corte = 0.46 / razao;
  const nucleo = Float32Array.from({ length: 2 * meio + 1 }, (_, i) => {
    const k = i - meio;
    const sinc = k === 0 ? 2 * corte : Math.sin(2 * Math.PI * corte * k) / (Math.PI * k);
    return sinc * (0.5 + 0.5 * Math.cos((Math.PI * k) / meio));
  });
  return Float32Array.from({ length: Math.floor(dados.length / razao) }, (_, i) => {
    const centro = Math.round(i * razao);
    let s = 0;
    for (let k = 0; k < nucleo.length; k++) s += (dados[centro + k - meio] ?? 0) * nucleo[k];
    return s;
  });
}

function preparar(dados, { dura, aperta, grave }) {
  const n = Math.min(dados.length, Math.round(dura * TAXA));
  const saida = new Float32Array(n);
  const passa = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / TAXA);
  let [fundo, b1, b2, nivel] = [0, 0, 0, 0];
  const ganhoGrave = 10 ** (grave / 20) - 1;
  const pico = dados.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
  for (let i = 0; i < n; i++) {
    let s = dados[i] / pico;
    fundo += passa(28) * (s - fundo);
    s -= fundo;
    b1 += passa(130) * (s - b1);
    b2 += passa(130) * (b1 - b2);
    s += b2 * ganhoGrave;
    // Como nos jogos: o estalo continua o mais alto, e o que vem depois dele sobe até perto.
    const a = Math.abs(s);
    nivel += (a > nivel ? 0.5 : 1 - Math.exp(-1 / (0.03 * TAXA))) * (a - nivel);
    s *= Math.max(nivel, 0.004) ** -aperta;
    const some = Math.min(1, (n - i) / (0.35 * n));
    saida[i] = Math.tanh(s * 1.5) * some * some;
  }
  const maior = saida.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
  return saida.map((s) => (s / maior) * 0.97);
}

function escreverWav(arquivo, dados) {
  const b = Buffer.alloc(44 + dados.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + dados.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(TAXA, 24);
  b.writeUInt32LE(TAXA * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(dados.length * 2, 40);
  dados.forEach((s, i) => b.writeInt16LE(Math.round(s * 32767), 44 + i * 2));
  writeFileSync(arquivo, b);
}

const [pasta] = process.argv.slice(2);
if (!pasta) throw new Error('diga onde está a biblioteca');
for (const [arma, escolha] of Object.entries(ESCOLHAS)) {
  const { dados, taxa } = lerWav(join(pasta, escolha.arquivo));
  escolha.em.forEach((em, k) => {
    const trecho = dados.subarray(Math.round(em * taxa), Math.round((em + escolha.dura + 0.6) * taxa));
    const pico = trecho.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
    const comeca = trecho.findIndex((s) => Math.abs(s) > pico * 0.08);
    const pronto = preparar(reduzir(trecho.subarray(Math.max(0, comeca - Math.round(0.001 * taxa))), taxa), escolha);
    const corpo = calcularDisparo(arma, TAXA, { sorteio: gerador(77 + k) });
    const maior = pronto.reduce((m, s, i) => Math.max(m, Math.abs(pronto[i] = s + (corpo[i] ?? 0) * escolha.calculado)), 0);
    pronto.forEach((s, i) => { pronto[i] = (s / maior) * 0.97; });
    escreverWav(fileURLToPath(new URL(`../client/audio/${arma}-${k + 1}.wav`, import.meta.url)), pronto);
    const db = (de, ate) => {
      const parte = pronto.subarray(de * TAXA, ate * TAXA);
      return (10 * Math.log10(parte.reduce((m, s) => m + s * s, 0) / parte.length + 1e-9)).toFixed(0);
    };
    console.log(arma, k + 1, `começa em ${(em + comeca / taxa).toFixed(3)} s; dB em 0-30 ms, 30-100, 100-300, 300-800, 800 em diante:`,
      db(0, 0.03), db(0.03, 0.1), db(0.1, 0.3), db(0.3, 0.8), db(0.8, escolha.dura));
  });
}
