// A música do menu e da base: acordes longos que se fundem, um grave que nunca para e sinos esparsos
// com eco comprido. Sem tambor e sem fim: a ordem dos acordes é fixa, e a dos sinos é sorteada.

const ACORDE_SEG = 13;
const ADIANTE_SEG = 4; // o que é marcado de antemão, para uma aba lenta não engasgar
const ENTRA_SEG = 4;
const SAI_SEG = 4;
const NIVEL = 0.5;
const hz = (nota) => 440 * 2 ** ((nota - 69) / 12); // número MIDI

// Ré maior, sempre com a nona ou a sétima: aberto, sem pedir resolução.
const ACORDES = [
  [50, 57, 64, 66, 73], // Ré com sétima e nona
  [47, 54, 62, 66, 69], // Si menor
  [43, 55, 59, 66, 69], // Sol
  [45, 52, 59, 62, 64], // Lá suspenso
];
const SINOS = [74, 76, 78, 81, 83, 86, 88];

/** Uma sala enorme, feita de ruído que se apaga, diferente em cada ouvido. */
function criarSala(ctx, seg) {
  const n = Math.floor(ctx.sampleRate * seg);
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let lado = 0; lado < 2; lado++) {
    const dados = buffer.getChannelData(lado);
    let antes = 0;
    for (let i = 0; i < n; i++) {
      const foi = i / n;
      // Quanto mais tarde, mais abafado: o agudo se perde primeiro.
      antes += (Math.random() * 2 - 1 - antes) * (0.55 - 0.45 * foi);
      dados[i] = antes * Math.exp(-5 * foi) * Math.min(1, i / (ctx.sampleRate * 0.03));
    }
  }
  const sala = ctx.createConvolver();
  sala.buffer = buffer;
  return sala;
}

/** @param {BaseAudioContext} ctx @param {AudioNode} destino */
export function criarMusica(ctx, destino, { cada = (fn, ms) => setInterval(fn, ms), parar = clearInterval } = {}) {
  let tocando = null;

  function montar() {
    const nos = new Set();
    const no = (n) => (nos.add(n), n);
    const ganho = (valor) => {
      const g = no(ctx.createGain());
      g.gain.value = valor;
      return g;
    };
    const filtro = (tipo, f, q) => {
      const n = no(ctx.createBiquadFilter());
      n.type = tipo;
      n.frequency.value = f;
      n.Q.value = q;
      return n;
    };
    const oscilador = (tipo, f, t) => {
      const o = no(ctx.createOscillator());
      o.type = tipo;
      o.frequency.value = f;
      o.start(t);
      return o;
    };
    const fixo = (tipo, f) => oscilador(tipo, f, ctx.currentTime);

    const saida = ganho(0);
    saida.connect(destino);
    const seco = ganho(0.55);
    const molhado = ganho(1.5);
    const sala = no(criarSala(ctx, 5));
    const entrada = ganho(1);
    entrada.connect(seco).connect(saida);
    entrada.connect(sala).connect(molhado).connect(saida);

    // Os acordes passam por um filtro que abre e fecha como quem respira.
    const veu = filtro('lowpass', 900, 0.4);
    fixo('sine', 0.043).connect(ganho(380)).connect(veu.frequency);
    veu.connect(entrada);

    // O grave: Ré, com uma quinta que vai e vem.
    const fundo = ganho(0.1);
    fixo('sine', hz(38)).connect(fundo);
    const quinta = ganho(0.25);
    fixo('sine', 0.031).connect(ganho(0.25)).connect(quinta.gain);
    fixo('sine', hz(45)).connect(quinta).connect(fundo);
    fundo.connect(saida);

    /** Uma nota que se desliga sozinha quando termina. */
    function nota(t, dura, partes, para, envelope) {
      const g = ganho(0);
      envelope(g.gain);
      g.connect(para);
      const meus = [g];
      const fontes = partes.map(([tipo, f, quanto]) => {
        const o = oscilador(tipo, f, t);
        const v = ganho(quanto);
        o.connect(v).connect(g);
        meus.push(o, v);
        o.stop(t + dura);
        return o;
      });
      fontes[0].onended = () => {
        for (const n of meus) {
          n.disconnect();
          nos.delete(n);
        }
      };
    }

    function acorde(notas, t) {
      notas.forEach((n, i) => {
        const em = t + i * 0.5;
        const pico = 0.1 - i * 0.008;
        const f = hz(n);
        nota(em, ACORDE_SEG + 7, [['triangle', f * 0.9985, 0.6], ['triangle', f * 1.0015, 0.6], ['sine', f * 2.001, 0.12]], veu, (g) => {
          g.setValueAtTime(0, em);
          g.linearRampToValueAtTime(pico, em + 5);
          g.setValueAtTime(pico, em + ACORDE_SEG - 3);
          g.linearRampToValueAtTime(0, em + ACORDE_SEG + 6.5);
        });
      });
    }

    function sino(t) {
      const f = hz(SINOS[Math.floor(Math.random() * SINOS.length)]);
      const forca = 0.045 + Math.random() * 0.03;
      // Cada batida volta duas vezes, mais fraca, como de muito longe.
      [1, 0.45, 0.2].forEach((quanto, i) => {
        const em = t + i * 0.72;
        nota(em, 4, [['sine', f, 1], ['sine', f * 2.002, 0.22], ['sine', f * 3.01, 0.06]], entrada, (g) => {
          g.setValueAtTime(0.0001, em);
          g.linearRampToValueAtTime(forca * quanto, em + 0.05);
          g.exponentialRampToValueAtTime(0.0001, em + 3.9);
        });
      });
    }

    let i = 0;
    let proximoAcorde = ctx.currentTime + 0.1;
    let proximoSino = ctx.currentTime + 5;
    const marcar = () => {
      const agora = ctx.currentTime;
      // Depois de um sono do computador, recomeça de agora em vez de tocar tudo o que faltou.
      proximoAcorde = Math.max(proximoAcorde, agora);
      proximoSino = Math.max(proximoSino, agora);
      while (proximoAcorde < agora + ADIANTE_SEG) {
        acorde(ACORDES[i++ % ACORDES.length], proximoAcorde);
        proximoAcorde += ACORDE_SEG;
      }
      while (proximoSino < agora + ADIANTE_SEG) {
        sino(proximoSino);
        proximoSino += 2.5 + Math.random() * 5;
      }
    };
    marcar();
    return {
      saida,
      relogio: cada(marcar, 1000),
      fechar() {
        for (const n of nos) {
          try {
            n.stop?.();
          } catch { /* já tinha parado */ }
          n.disconnect();
        }
        nos.clear();
      },
    };
  }

  /** Vai do nível em que está até o outro, sem salto mesmo se a troca vier no meio de outra. */
  const levar = (seg, valor) => tocando.saida.gain.setTargetAtTime(valor, ctx.currentTime, seg / 4);

  return {
    tocar() {
      if (tocando?.saindo) {
        parar(tocando.saindo);
        tocando.saindo = null;
      } else if (tocando) return;
      else tocando = montar();
      levar(ENTRA_SEG, NIVEL);
    },
    parar() {
      if (!tocando || tocando.saindo) return;
      levar(SAI_SEG, 0);
      const esta = tocando;
      esta.saindo = cada(() => {
        parar(esta.saindo);
        parar(esta.relogio);
        esta.fechar();
        tocando = null;
      }, SAI_SEG * 1500);
    },
    tocando: () => tocando !== null,
  };
}
