// Cada som do jogo, feito de ruído e osciladores. Uma função monta a voz; nada aqui decide quando tocar.

/** Sobe rápido até `pico` e cai até sumir. */
function golpe(param, t, pico, ataque, queda) {
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(pico, t + ataque);
  param.exponentialRampToValueAtTime(0.0001, t + ataque + queda);
}

function descer(param, t, de, para, em) {
  param.setValueAtTime(de, t);
  param.exponentialRampToValueAtTime(para, t + em);
}

function estalo(voz, t, { hz, q = 1, pico, ataque = 0.004, queda, tipo = 'bandpass' }) {
  const g = voz.ganho(0);
  golpe(g.gain, t, pico, ataque, queda);
  voz.ligar(voz.ruido(), voz.filtro(tipo, hz, q), g);
}

function batida(voz, t, { de, para, pico, queda, tipo = 'sine' }) {
  const o = voz.osc(tipo, de);
  descer(o.frequency, t, de, para, queda * 0.7);
  const g = voz.ganho(0);
  golpe(g.gain, t, pico, 0.004, queda);
  voz.ligar(o, g);
}

/** Uma sequência de estalidos curtos e desiguais: capim que quebra, folha que amassa, água que pinga. */
function graos(voz, t, { hz, q = 1, quantos, dura, pico, cada = 0.012, tipo = 'bandpass' }) {
  const g = voz.ganho(0);
  const passo = dura / quantos;
  for (let i = 0; i < quantos; i++) {
    const em = t + (i + Math.random() * 0.6) * passo;
    g.gain.setValueAtTime(0.0001, em);
    g.gain.linearRampToValueAtTime(pico * (0.25 + Math.random() * 0.75), em + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, em + 0.002 + Math.min(cada, passo * 0.4));
  }
  voz.ligar(voz.ruido(0.8 + Math.random() * 0.4), voz.filtro(tipo, hz, q), g);
}

/** Um sopro que cresce e some devagar, com o filtro andando: a sola que arrasta ou afunda. */
function arrasto(voz, t, { de, para, q = 0.6, pico, ataque, queda, tipo = 'bandpass' }) {
  const g = voz.ganho(0);
  golpe(g.gain, t, pico, ataque, queda);
  const f = voz.filtro(tipo, de, q);
  descer(f.frequency, t, de, para, ataque + queda);
  voz.ligar(voz.ruido(), f, g);
}

const PESO = { agachado: 0.26, pe: 0.62, correndo: 1.15 };
let pe = 1; // esquerdo e direito não soam iguais

// Nenhum passo tem nota: só o peso abafado do calcanhar, a ponta do pé logo depois e o que há no chão.
const PISAR = {
  // Terra seca com capim: abafado, com um roçar fino por cima.
  Crista(voz, t, peso, tom, rola) {
    estalo(voz, t, { hz: 190 * tom, q: 0.5, pico: 1.5 * peso, ataque: 0.007, queda: 0.075, tipo: 'lowpass' });
    estalo(voz, t + rola, { hz: 260 * tom, q: 0.5, pico: 0.6 * peso, ataque: 0.012, queda: 0.07, tipo: 'lowpass' });
    arrasto(voz, t + 0.01, { de: 2600 * tom, para: 1700, pico: 0.14 * peso, ataque: 0.03, queda: 0.13 });
    graos(voz, t + 0.015, { hz: 3600 * tom, q: 0.8, quantos: 6, dura: 0.15, pico: 0.2 * peso, cada: 0.009 });
  },
  // Folhas sobre terra fofa: o peso quase some, e as folhas estalam enquanto o pé rola.
  Mata(voz, t, peso, tom, rola) {
    estalo(voz, t, { hz: 140 * tom, q: 0.5, pico: 1.5 * peso, ataque: 0.01, queda: 0.09, tipo: 'lowpass' });
    arrasto(voz, t, { de: 1500 * tom, para: 800, pico: 0.2 * peso, ataque: 0.025, queda: 0.14 });
    graos(voz, t + 0.005, { hz: 2300 * tom, q: 0.7, quantos: 8, dura: 0.12, pico: 0.42 * peso, cada: 0.014 });
    graos(voz, t + rola, { hz: 1500 * tom, q: 0.7, quantos: 6, dura: 0.11, pico: 0.3 * peso, cada: 0.018 });
  },
  // Pedrisco molhado: a sola afunda, a água fecha em volta e a lama solta o pé.
  Fundo(voz, t, peso, tom, rola) {
    estalo(voz, t, { hz: 210 * tom, q: 0.6, pico: 1.3 * peso, ataque: 0.006, queda: 0.08, tipo: 'lowpass' });
    arrasto(voz, t + 0.008, { de: 1100 * tom, para: 380, q: 1.1, pico: 0.42 * peso, ataque: 0.018, queda: 0.12 });
    arrasto(voz, t + rola + 0.03, { de: 420 * tom, para: 1250, q: 1.8, pico: 0.26 * peso, ataque: 0.04, queda: 0.07 });
    graos(voz, t + 0.03, { hz: 2900 * tom, q: 2.2, quantos: 5, dura: 0.2, pico: 0.16 * peso, cada: 0.02 });
  },
};

/** Correndo, o pé bate de frente: um tranco grave e seco, o chão jogado para trás e o equipamento que sacode. */
function correr(voz, t, peso, tom) {
  batida(voz, t, { de: 118 * tom, para: 48, pico: 0.55 * peso, queda: 0.085 });
  estalo(voz, t, { hz: 620 * tom, q: 0.5, pico: 0.6 * peso, ataque: 0.002, queda: 0.045 });
  arrasto(voz, t + 0.035, { de: 3200 * tom, para: 1300, q: 0.5, pico: 0.3 * peso, ataque: 0.012, queda: 0.075 });
  estalo(voz, t + 0.05 + Math.random() * 0.03, { hz: 3900 + Math.random() * 900, q: 7, pico: 0.16 * peso, ataque: 0.001, queda: 0.03 });
}

export const passo = (camada, postura) => ({
  dura: 0.42,
  montar(voz, t) {
    pe = -pe;
    const tom = 1 + pe * 0.04 + (Math.random() - 0.5) * 0.16;
    const peso = (PESO[postura] ?? PESO.pe) * (0.85 + Math.random() * 0.3);
    PISAR[camada](voz, t, peso, tom, { agachado: 0.12, correndo: 0.03 }[postura] ?? 0.085);
    if (postura === 'correndo') correr(voz, t, peso, tom);
  },
});

/**
 * O estampido em camadas: estalo seco, corpo, soco grave, o ferrolho e o eco que volta das encostas.
 * `meu` é o de quem atira: mais presente e com a mecânica da arma.
 */
export const tiro = (meu = false) => ({
  dura: 2.6,
  montar(voz, t) {
    const varia = 0.95 + Math.random() * 0.1;
    estalo(voz, t, { hz: 2600, q: 0.3, pico: 3.2, ataque: 0.0006, queda: 0.045, tipo: 'highpass' });
    estalo(voz, t, { hz: 950 * varia, q: 0.35, pico: 4, ataque: 0.001, queda: 0.17 });
    estalo(voz, t + 0.004, { hz: 330 * varia, q: 0.6, pico: 3.4, ataque: 0.002, queda: 0.38, tipo: 'lowpass' });
    batida(voz, t, { de: 165 * varia, para: 36, pico: 2.6, queda: 0.34 });
    // O eco: cada volta chega mais tarde, mais fraca e mais abafada.
    for (const [atraso, hz, pico, queda] of [[0.13, 1100, 0.6, 0.3], [0.31, 700, 0.42, 0.5], [0.58, 430, 0.34, 0.9], [0.95, 280, 0.26, 1.4]]) {
      estalo(voz, t + atraso, { hz: hz * varia, q: 0.4, pico, ataque: 0.03, queda, tipo: 'lowpass' });
    }
    if (!meu) return;
    estalo(voz, t + 0.15, { hz: 3100, q: 4, pico: 0.55, queda: 0.03 });
    estalo(voz, t + 0.24, { hz: 2200, q: 4, pico: 0.7, queda: 0.045 });
    batida(voz, t + 0.24, { de: 540, para: 420, pico: 0.12, queda: 0.07, tipo: 'triangle' });
  },
});

/** Uma das balas da matraca: seca, curta e metálica. As cinco juntas viram um rasgo, e cada uma sai um pouco diferente. */
export const tiroDeRajada = (meu = false) => ({
  dura: 1.3,
  montar(voz, t) {
    const varia = 0.9 + Math.random() * 0.2;
    estalo(voz, t, { hz: 3400, q: 0.4, pico: 2.1, ataque: 0.0005, queda: 0.028, tipo: 'highpass' });
    estalo(voz, t, { hz: 1500 * varia, q: 0.6, pico: 2.7, ataque: 0.001, queda: 0.07 });
    batida(voz, t, { de: 210 * varia, para: 58, pico: 1.7, queda: 0.12 });
    for (const [atraso, hz, pico, queda] of [[0.11, 900, 0.32, 0.22], [0.34, 480, 0.2, 0.7]]) {
      estalo(voz, t + atraso, { hz: hz * varia, q: 0.4, pico, ataque: 0.02, queda, tipo: 'lowpass' });
    }
    if (!meu) return;
    // O ferrolho bate e a cápsula vazia tilinta.
    estalo(voz, t + 0.045, { hz: 2700 * varia, q: 6, pico: 0.8, queda: 0.022 });
    batida(voz, t + 0.05, { de: 760 * varia, para: 610, pico: 0.1, queda: 0.05, tipo: 'triangle' });
  },
});

/** Ser puxado pelo buraco negro. som.js sobe os níveis e os tons até o silêncio. */
export function voo(voz) {
  const nivel = voz.ganho(0);
  const brilho = voz.filtro('lowpass', 60, 1.2);
  const tons = [[31, 0.6], [46.5, 0.4], [62.6, 0.3]].map(([hz, peso]) => {
    const o = voz.osc('sawtooth', hz);
    const g = voz.ganho(peso);
    o.connect(g);
    g.connect(brilho);
    return [o.frequency, hz];
  });
  voz.ligar(brilho, nivel);
  const vento = voz.ganho(0);
  const hz = voz.filtro('bandpass', 260, 0.8);
  voz.ligar(voz.ruido(), hz, vento);
  const assobio = voz.ganho(0);
  const agudo = voz.filtro('bandpass', 700, 9);
  voz.ligar(voz.ruido(0.8), agudo, assobio);
  voz.partes = { nivel: nivel.gain, brilho: brilho.frequency, tons, vento: vento.gain, hz: hz.frequency, assobio: assobio.gain, agudo: agudo.frequency };
}

/** Um pedaço do vale que passa voando: racha, e o vento dele vai do grave ao agudo. */
export const destroco = (forca) => ({
  dura: 1.1,
  montar(voz, t) {
    const tom = 0.6 + Math.random() * 0.8;
    batida(voz, t, { de: 150 * tom, para: 40, pico: 0.5 + forca * 0.4, queda: 0.22 });
    estalo(voz, t, { hz: 900 * tom, q: 1.2, pico: 0.7, ataque: 0.002, queda: 0.09 });
    estalo(voz, t + 0.05 + Math.random() * 0.06, { hz: 1700 * tom, q: 3, pico: 0.35, ataque: 0.002, queda: 0.06 });
    arrasto(voz, t + 0.08, { de: 260 * tom, para: 1300 * tom, q: 1, pico: 0.45, ataque: 0.35, queda: 0.4 });
  },
});

/** A máquina golpeia: as chapas armam, o corpo bate e quem ouve cai. No tempo de QUEDA, em jogador.js. */
export const golpeDaMaquina = () => ({
  dura: 2.2,
  montar(voz, t) {
    for (let i = 0; i < 5; i++) estalo(voz, t + i * 0.055, { hz: 1900 + i * 350, q: 5, pico: 0.7, queda: 0.05 });
    const o = voz.osc('sawtooth', 70);
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(210, t + 0.38);
    const g = voz.ganho(0);
    golpe(g.gain, t, 0.8, 0.34, 0.2);
    voz.ligar(o, voz.filtro('lowpass', 900, 3), g);
    batida(voz, t + 0.4, { de: 130, para: 28, pico: 2.4, queda: 0.5 });
    estalo(voz, t + 0.4, { hz: 800, q: 0.4, pico: 2.2, ataque: 0.001, queda: 0.16 });
    batida(voz, t + 0.88, { de: 85, para: 34, pico: 1.3, queda: 0.3 });
    estalo(voz, t + 0.88, { hz: 420, q: 0.6, pico: 0.9, queda: 0.25, tipo: 'lowpass' });
  },
});

export const acerto = () => ({
  dura: 0.7,
  montar(voz, t) {
    for (const [hz, pico] of [[610, 0.4], [1377, 0.28], [2291, 0.16]]) {
      batida(voz, t, { de: hz * 1.02, para: hz, pico, queda: 0.5, tipo: 'triangle' });
    }
    estalo(voz, t, { hz: 3200, pico: 0.6, queda: 0.05 });
  },
});

export const isca = () => ({
  dura: 0.6,
  montar(voz, t) {
    for (const [hz, atraso] of [[880, 0], [1175, 0.12]]) {
      const o = voz.osc('square', hz);
      const g = voz.ganho(0);
      golpe(g.gain, t + atraso, 0.35, 0.008, 0.3);
      voz.ligar(o, voz.filtro('lowpass', 2600), g);
    }
  },
});

/** Ela ouviu: um gemido de metal que sobe e trava, audível de longe. */
export const alerta = () => ({
  dura: 1.6,
  montar(voz, t) {
    for (const [hz, pico] of [[138, 0.9], [207, 0.5], [419, 0.22]]) {
      const o = voz.osc('sawtooth', hz);
      o.frequency.setValueAtTime(hz, t);
      o.frequency.exponentialRampToValueAtTime(hz * 1.9, t + 0.45);
      o.frequency.exponentialRampToValueAtTime(hz * 1.25, t + 1.3);
      const g = voz.ganho(0);
      golpe(g.gain, t, pico, 0.12, 1.2);
      voz.ligar(o, voz.filtro('lowpass', 1500), g);
    }
    estalo(voz, t, { hz: 1900, q: 4, pico: 0.8, queda: 0.12 });
    estalo(voz, t + 0.16, { hz: 2500, q: 4, pico: 0.7, queda: 0.12 });
  },
});

export const coleta = () => ({
  dura: 0.4,
  montar(voz, t) {
    estalo(voz, t, { hz: 2100, q: 3, pico: 0.8, queda: 0.06 });
    estalo(voz, t + 0.09, { hz: 1400, q: 3, pico: 0.7, queda: 0.09 });
    batida(voz, t + 0.09, { de: 320, para: 210, pico: 0.3, queda: 0.12, tipo: 'triangle' });
  },
});

/** Ar sob pressão saindo por uma válvula: abre, sopra com o tom subindo e seca. */
function sopro(voz, t, { de, para, q = 0.8, pico, abre, dura }) {
  const f = voz.filtro('bandpass', de, q);
  f.frequency.setValueAtTime(de, t);
  f.frequency.exponentialRampToValueAtTime(para, t + dura);
  const g = voz.ganho(0);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(pico, t + abre);
  g.gain.linearRampToValueAtTime(pico * 0.55, t + dura * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  voz.ligar(voz.ruido(), f, g);
}

/** A cápsula de ar: o lacre estala, o gás entra no capacete e a pessoa puxa o ar. */
export const capsula = () => ({
  dura: 1.7,
  montar(voz, t) {
    estalo(voz, t, { hz: 2700, q: 3, pico: 0.9, ataque: 0.001, queda: 0.035 });
    batida(voz, t, { de: 430, para: 190, pico: 0.35, queda: 0.09, tipo: 'triangle' });
    sopro(voz, t + 0.05, { de: 5200, para: 3000, pico: 0.4, abre: 0.02, dura: 0.5 });
    sopro(voz, t + 0.55, { de: 700, para: 1300, q: 1.4, pico: 0.55, abre: 0.4, dura: 1 });
  },
});

/** A recarga na nave termina: o último sopro sobe com a pressão, a trava fecha e o engate solta. */
export const recarga = () => ({
  dura: 1.8,
  montar(voz, t) {
    sopro(voz, t, { de: 1100, para: 4200, q: 1.2, pico: 0.5, abre: 0.12, dura: 0.95 });
    batida(voz, t + 0.9, { de: 210, para: 85, pico: 0.9, queda: 0.16 });
    estalo(voz, t + 0.9, { hz: 1700, q: 3, pico: 0.8, ataque: 0.001, queda: 0.06 });
    estalo(voz, t + 1.08, { hz: 2500, q: 4, pico: 0.55, ataque: 0.001, queda: 0.04 });
    sopro(voz, t + 1.1, { de: 3800, para: 1800, pico: 0.22, abre: 0.01, dura: 0.55 });
  },
});

/** Alguém volta a si: duas batidas do coração, a fivela do traje e um fôlego fundo. */
export const socorro = () => ({
  dura: 2.2,
  montar(voz, t) {
    for (const [em, pico] of [[0, 1.2], [0.2, 0.85]]) {
      batida(voz, t + em, { de: 105, para: 52, pico, queda: 0.2 });
      estalo(voz, t + em, { hz: 230, q: 0.6, pico: pico * 0.5, ataque: 0.008, queda: 0.08, tipo: 'lowpass' });
    }
    estalo(voz, t + 0.42, { hz: 2300, q: 4, pico: 0.6, ataque: 0.001, queda: 0.04 });
    sopro(voz, t + 0.55, { de: 620, para: 1500, q: 1.3, pico: 0.8, abre: 0.5, dura: 0.8 });
    sopro(voz, t + 1.45, { de: 800, para: 430, q: 1.2, pico: 0.4, abre: 0.12, dura: 0.7 });
  },
});

/** O fole do sifão: puxa o ar com um chiado fino e solta com um ronco de couro. */
export const folego = () => ({
  dura: 1.3,
  montar(voz, t) {
    const varia = 0.9 + Math.random() * 0.2;
    sopro(voz, t, { de: 900 * varia, para: 2100 * varia, q: 3.5, pico: 0.55, abre: 0.3, dura: 0.55 });
    sopro(voz, t + 0.62, { de: 620 * varia, para: 260 * varia, q: 1.6, pico: 0.5, abre: 0.06, dura: 0.6 });
    estalo(voz, t + 0.58, { hz: 1500, q: 5, pico: 0.3, ataque: 0.001, queda: 0.03 });
  },
});

/** A tromba engata e suga: um assobio grosso que sobe, com o fole batendo por baixo. */
export const sugada = () => ({
  dura: 1,
  montar(voz, t) {
    sopro(voz, t, { de: 480, para: 2300, q: 4, pico: 1, abre: 0.12, dura: 0.85 });
    sopro(voz, t, { de: 1500, para: 3600, q: 1, pico: 0.3, abre: 0.2, dura: 0.8 });
    batida(voz, t + 0.05, { de: 120, para: 62, pico: 0.55, queda: 0.22 });
    batida(voz, t + 0.5, { de: 130, para: 66, pico: 0.45, queda: 0.2 });
  },
});

/** O fole rasga: um estouro, o ar escapa todo e as peças caem. */
export const estouro = () => ({
  dura: 1.7,
  montar(voz, t) {
    estalo(voz, t, { hz: 900, q: 0.6, pico: 1.2, ataque: 0.001, queda: 0.09 });
    batida(voz, t, { de: 210, para: 58, pico: 0.9, queda: 0.2 });
    sopro(voz, t + 0.02, { de: 3600, para: 420, q: 1.2, pico: 0.8, abre: 0.02, dura: 1.2 });
    for (const [em, hz] of [[0.3, 940], [0.42, 1510], [0.62, 1180]]) batida(voz, t + em, { de: hz * 1.02, para: hz, pico: 0.16, queda: 0.25, tipo: 'triangle' });
  },
});

/** A máquina grande morre: o gemido desce até parar, o corpo desaba e as chapas assentam. */
export const morteDaMaquina = () => ({
  dura: 4.2,
  montar(voz, t) {
    for (const [hz, pico] of [[196, 0.8], [294, 0.4], [97, 0.8]]) {
      const o = voz.osc('sawtooth', hz);
      o.frequency.setValueAtTime(hz, t);
      o.frequency.exponentialRampToValueAtTime(hz * 0.22, t + 2.2);
      const g = voz.ganho(0);
      golpe(g.gain, t, pico, 0.05, 2.2);
      voz.ligar(o, voz.filtro('lowpass', 1100), g);
    }
    for (const [em, forca] of [[0.35, 1.5], [0.85, 0.9]]) {
      batida(voz, t + em, { de: 110, para: 24, pico: forca, queda: 0.7 });
      estalo(voz, t + em, { hz: 600, q: 0.5, pico: forca * 0.8, queda: 0.35 });
    }
    for (const [em, hz] of [[0.4, 233], [0.9, 391], [1.3, 547], [1.9, 811], [2.5, 1213]]) {
      batida(voz, t + em, { de: hz * 1.03, para: hz, pico: 0.3, queda: 1.2, tipo: 'triangle' });
    }
  },
});

/** O braço corta o ar ao lançar a isca. */
export const lancamento = () => ({
  dura: 0.4,
  montar(voz, t) {
    sopro(voz, t, { de: 500, para: 1700, q: 1, pico: 0.6, abre: 0.1, dura: 0.32 });
  },
});

export const passoDaMaquina = (rapidez) => ({
  dura: 0.75,
  montar(voz, t) {
    const forca = Math.min(1.3, 0.75 + rapidez * 0.08);
    const varia = 0.93 + Math.random() * 0.14;
    batida(voz, t, { de: 92 * varia, para: 31, pico: 1.3 * forca, queda: 0.34 });
    estalo(voz, t, { hz: 240, q: 0.7, pico: 1.1 * forca, queda: 0.16, tipo: 'lowpass' });
    // As chapas respondem um instante depois
    batida(voz, t + 0.05, { de: 417 * varia, para: 398 * varia, pico: 0.12, queda: 0.45, tipo: 'triangle' });
    batida(voz, t + 0.06, { de: 1130 * varia, para: 1090 * varia, pico: 0.05, queda: 0.3, tipo: 'triangle' });
  },
});

export const quedaDaMaquina = () => ({
  dura: 2.4,
  montar(voz, t) {
    batida(voz, t, { de: 120, para: 26, pico: 1.5, queda: 0.7 });
    estalo(voz, t, { hz: 700, q: 0.5, pico: 1.2, queda: 0.4 });
    [[0, 233], [0.03, 391], [0.16, 547], [0.31, 811], [0.44, 1213]].forEach(([atraso, hz]) => {
      batida(voz, t + atraso, { de: hz * 1.03, para: hz, pico: 0.4, queda: 1.5, tipo: 'triangle' });
      estalo(voz, t + atraso, { hz: hz * 3, q: 2, pico: 0.4, queda: 0.08 });
    });
  },
});

const GRAVE = { Crista: 88, Mata: 61, Fundo: 41 };

export const mudancaDeCamada = (camada) => ({
  dura: 0.5,
  montar(voz, t) {
    const hz = GRAVE[camada];
    for (const [vezes, pico] of [[1, 0.9], [2.01, 0.22]]) {
      const o = voz.osc('sine', hz * vezes);
      descer(o.frequency, t, hz * vezes * 1.25, hz * vezes, 0.35);
      const g = voz.ganho(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(pico, t + 0.08);
      g.gain.setValueAtTime(pico, t + 0.25);
      g.gain.linearRampToValueAtTime(0, t + 0.49);
      voz.ligar(o, g);
    }
  },
});

/** Quem corre sopra curto pela boca e puxa o ar de volta. `forca` de 0 a 1. */
export const ofego = (forca) => ({
  dura: 0.75,
  montar(voz, t) {
    const tom = 0.92 + Math.random() * 0.16;
    arrasto(voz, t, { de: 1250 * tom, para: 620, q: 1.1, pico: 0.3 + forca * 0.45, ataque: 0.05, queda: 0.24 });
    arrasto(voz, t + 0.36, { de: 1500 * tom, para: 1900, q: 1.5, pico: 0.12 + forca * 0.22, ataque: 0.12, queda: 0.12 });
  },
});

/** Uma inspiração e uma expiração dentro do capacete. `falta` vai de 0 (20% de ar) a 1 (nada). */
export const respiracao = (falta) => ({
  dura: 1.5,
  montar(voz, t) {
    [[0, 1150, 0.45], [0.62, 640, 0.65]].forEach(([atraso, hz, dura]) => {
      const f = voz.filtro('bandpass', hz, 1.4);
      f.frequency.setValueAtTime(hz * 0.8, t + atraso);
      f.frequency.linearRampToValueAtTime(hz * 1.15, t + atraso + dura);
      const g = voz.ganho(0);
      g.gain.setValueAtTime(0, t + atraso);
      g.gain.linearRampToValueAtTime(0.35 + falta * 0.4, t + atraso + dura * 0.4);
      g.gain.linearRampToValueAtTime(0, t + atraso + dura);
      voz.ligar(voz.ruido(), f, g);
    });
  },
});

export const decolagem = () => ({
  dura: 7,
  montar(voz, t) {
    const g = voz.ganho(0);
    g.gain.setValueAtTime(0.9, t);
    g.gain.linearRampToValueAtTime(1.4, t + 1.2);
    g.gain.exponentialRampToValueAtTime(0.001, t + 6.9);
    const f = voz.filtro('lowpass', 300);
    f.frequency.setValueAtTime(300, t);
    f.frequency.linearRampToValueAtTime(1500, t + 2);
    f.frequency.linearRampToValueAtTime(160, t + 6.9);
    voz.ligar(voz.ruido(0.7), f, g);
    voz.ligar(voz.osc('sawtooth', 38), voz.filtro('lowpass', 140), voz.ganho(0.5), g);
  },
});

// Sons que duram enquanto a situação dura. Cada um devolve em `voz.mudar` o que pode variar.

export function vento(voz) {
  // Dois filtros em fila tiram o chiado: sobra o ar passando, sem a areia do ruído puro.
  const f = voz.filtro('bandpass', 400, 0.5);
  const g = voz.ganho(0);
  const grave = voz.ganho(0);
  voz.ligar(voz.ruido(0.7), voz.filtro('lowpass', 700, 0.5), f, g);
  voz.ligar(voz.ruido(0.31), voz.filtro('lowpass', 110, 0.5), grave);
  voz.partes = { hz: f.frequency, agudo: g.gain, grave: grave.gain };
}

/** Três grilos distantes. Cada um canta em frases que crescem e somem, em tempos que não se repetem juntos. */
export function insetos(voz) {
  const nivel = voz.ganho(0);
  const hz = [];
  for (const [tom, treme, frase, quanto] of [[3150, 11, 0.13, 0.5], [3720, 14.5, 0.083, 0.36], [2680, 5.2, 0.057, 0.3]]) {
    const canto = voz.ganho(0.5);
    voz.osc('sine', treme).connect(voz.ganho(0.5)).connect(canto.gain);
    const respira = voz.ganho(0.62);
    voz.osc('sine', frase).connect(voz.ganho(0.38)).connect(respira.gain);
    const o = voz.osc('sine', tom);
    hz.push([o.frequency, tom]);
    o.connect(canto).connect(respira).connect(voz.ganho(quanto)).connect(nivel);
  }
  voz.ligar(nivel);
  voz.partes = { nivel: nivel.gain, hz };
}

export function chiado(voz, t) {
  const g = voz.ganho(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.7, t + 0.5);
  const treme = voz.ganho(0.25);
  voz.osc('sine', 5.5).connect(treme).connect(g.gain);
  voz.ligar(voz.ruido(), voz.filtro('bandpass', 3400, 1.6), g);
  voz.ligar(voz.osc('sine', 1830), voz.ganho(0.06), g);
}

export function cacada(voz, t) {
  const f = voz.filtro('lowpass', 500, 4);
  const g = voz.ganho(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.33, t + 0.25);
  const tons = [voz.osc('sawtooth', 110), voz.osc('sawtooth', 116.5), voz.osc('square', 55)];
  for (const o of tons) o.connect(f);
  voz.ligar(f, g);
  voz.partes = { tons: tons.map((o, i) => [o.frequency, [110, 116.5, 55][i]]), brilho: f.frequency };
}

export function guincho(voz) {
  const g = voz.ganho(0.5);
  voz.osc('square', 8.5).connect(voz.ganho(0.35)).connect(g.gain);
  voz.ligar(voz.osc('sawtooth', 73), voz.filtro('lowpass', 420, 2), g);
  voz.ligar(voz.ruido(0.6), voz.filtro('bandpass', 900, 3), voz.ganho(0.5), g);
}

export function motor(voz) {
  const nivel = voz.ganho(0);
  const f = voz.filtro('lowpass', 120, 1.5);
  const o = voz.osc('sawtooth', 28);
  const o2 = voz.osc('sawtooth', 28.4);
  o.connect(f);
  o2.connect(f);
  voz.ruido(0.5).connect(f);
  voz.ligar(f, nivel);
  voz.partes = { nivel: nivel.gain, brilho: f.frequency, tons: [[o.frequency, 28], [o2.frequency, 28.4]] };
}

/** O planeta cedendo: dois graves quase iguais que batem entre si, e o chão que range por baixo. */
export function ronco(voz) {
  const nivel = voz.ganho(0);
  const onda = voz.ganho(0.75);
  voz.osc('sine', 0.13).connect(voz.ganho(0.25)).connect(onda.gain);
  const f = voz.filtro('lowpass', 60, 0.8);
  voz.ligar(voz.ruido(0.22), f, onda, nivel);
  // Os dois de cima são para caixinhas e fones que não tocam os graves.
  const tons = [[33, 0.4], [33.7, 0.32], [49.6, 0.14], [66.5, 0.16], [98.8, 0.07]].map(([hz, quanto]) => {
    const o = voz.osc('sine', hz);
    o.connect(voz.ganho(quanto)).connect(nivel);
    return [o.frequency, hz];
  });
  voz.ligar(nivel);
  voz.partes = { nivel: nivel.gain, brilho: f.frequency, tons };
}
