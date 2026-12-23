// O estampido de cada arma, calculado amostra por amostra: a onda de choque, o corpo saturado, as primeiras
// reflexões nos troncos e a cauda que volta das encostas. Nada é gravado: tudo sai destas contas.

/**
 * choque: ms da onda de pressão; quanto maior, mais grave e pesado. estalo e corpo: quanto de agudo e de médio.
 * soco: Hz do grave no começo e no fim, e quanto dura. satura: quanto o som espreme, como num microfone perto do cano.
 * cauda: quanto volta das encostas, e em quantos segundos some. dura: segundos ao todo.
 */
export const DISPAROS = {
  lancadora: { choque: 5.5, estalo: 0.7, corpo: 1.25, soco: [120, 38, 0.16], satura: 3.2, cauda: 0.55, some: 0.75, dura: 2.4 },
  matraca:   { choque: 2.1, estalo: 1.15, corpo: 0.85, soco: [175, 62, 0.055], satura: 3.6, cauda: 0.26, some: 0.3, dura: 0.95 },
  agulha:    { choque: 3.6, estalo: 1.6, corpo: 1.1, soco: [135, 34, 0.2], satura: 4.4, cauda: 0.75, some: 1.25, dura: 3.8 },
};

const FAIXAS = [[7000, 0.009, 1], [3000, 0.024, 1.1], [1100, 0.055, 1.5], [380, 0.12, 2.2]]; // Hz, segundos até sumir, peso
const ENCOSTAS = [[0.17, 1], [0.36, 0.7], [0.63, 0.5], [1.05, 0.36], [1.6, 0.22]]; // segundos, força

/**
 * @param {keyof typeof DISPAROS} arma
 * @param {number} taxa  amostras por segundo
 * @param {{longe?: boolean, sorteio?: () => number}} [opcoes]  longe: o ar já comeu o agudo e o eco chega junto
 * @returns {Float32Array} de -1 a 1
 */
export function calcularDisparo(arma, taxa, { longe = false, sorteio = Math.random } = {}) {
  const { choque, estalo, corpo, soco: [de, para, dura], satura, cauda, some, dura: total } = DISPAROS[arma];
  const n = Math.max(1, Math.round(total * taxa));
  const seco = new Float32Array(n);
  const passa = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / taxa);
  const ruido = () => sorteio() * 2 - 1;

  // O estampido em si
  const varia = 0.94 + sorteio() * 0.12;
  const T = (choque * varia) / 1000;
  const filtros = FAIXAS.map(([hz]) => ({ a: passa(hz * varia), v: 0, w: 0 }));
  let fase = 0;
  const fimDoSeco = Math.min(n, Math.round(0.7 * taxa));
  for (let i = 0; i < fimDoSeco; i++) {
    const t = i / taxa;
    let s = 2.6 * (1 - t / T) * Math.exp((-1.4 * t) / T); // pressão que sobe na hora, cai abaixo de zero e volta
    const r = ruido();
    s += r * 1.9 * estalo * Math.exp(-t / 0.0016);
    FAIXAS.forEach(([, seg, peso], k) => {
      const f = filtros[k];
      f.v += f.a * (r - f.v);
      f.w += f.a * (f.v - f.w);
      s += f.w * peso * (k < 2 ? estalo : corpo) * 2.4 * Math.exp(-t / seg);
    });
    fase += (2 * Math.PI * (para + (de - para) * Math.exp(-t / (dura * 0.35)))) / taxa;
    s += Math.sin(fase) * 1.15 * corpo * Math.exp(-t / dura) * Math.min(1, t / 0.002);
    seco[i] = Math.tanh(s * satura * 0.5) * (1 - t / 0.7);
  }

  const saida = new Float32Array(n);
  // Longe, o agudo se perde no caminho.
  let [v, w] = [0, 0];
  const ar = passa(longe ? 900 : 16000);
  for (let i = 0; i < fimDoSeco; i++) {
    v += ar * (seco[i] - v);
    w += ar * (v - w);
    saida[i] = longe ? w * 0.8 : seco[i];
  }
  // As primeiras reflexões, juntas demais para se ouvir uma a uma: chão e troncos em volta.
  for (let k = 0; k < 14; k++) {
    const atraso = Math.round((0.007 + 0.1 * ((k + sorteio()) / 14) ** 1.4) * taxa);
    const forca = (longe ? 0.3 : 0.17) * Math.exp(-k / 6) * (sorteio() < 0.5 ? -1 : 1);
    const a = passa((longe ? 700 : 3200) * Math.exp(-k / 9));
    let f = 0;
    for (let i = atraso; i < n && i - atraso < fimDoSeco; i++) {
      f += a * (seco[i - atraso] - f);
      saida[i] += f * forca;
    }
  }
  // A cauda: ruído cada vez mais abafado, com uma onda por encosta.
  const ecos = ENCOSTAS.map(([em, forca]) => [em * (0.9 + sorteio() * 0.2), forca]);
  let [c1, c2, c3] = [0, 0, 0];
  const grave = passa(45);
  const forcaDaCauda = cauda * (longe ? 1.7 : 1) * 3;
  for (let i = 0; i < n; i++) {
    const t = i / taxa;
    const a = passa((longe ? 160 : 230) + (longe ? 600 : 1900) * Math.exp(-t / (some * 0.35)));
    c1 += a * (ruido() - c1);
    c2 += a * (c1 - c2);
    c3 += grave * (c2 - c3); // tira o que só empurraria o alto-falante
    let nivel = Math.min(1, t / 0.02) * Math.exp(-t / (some * 0.45)) * 0.6;
    for (const [em, forca] of ecos) if (t > em) nivel += forca * 0.55 * Math.min(1, (t - em) / 0.035) * Math.exp(-(t - em) / (some * 0.3)) * Math.min(1, some / 0.75);
    saida[i] += (c2 - c3) * nivel * forcaDaCauda;
  }
  let pico = 1e-6;
  for (const s of saida) pico = Math.max(pico, Math.abs(s));
  const fim = Math.max(1, Math.round(0.08 * taxa));
  for (let i = 0; i < n; i++) saida[i] = (saida[i] / pico) * Math.min(1, (n - i) / fim);
  return saida;
}
