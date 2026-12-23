// No máximo 32 vozes ao mesmo tempo. Cada voz sabe quais nós criou, para soltar todos no fim.

export const MAX_VOZES = 32;

/**
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} saida
 */
export function criarVozes(ctx, saida) {
  const ativas = new Set();
  const ruido = criarRuido(ctx);
  const buffers = new Map(); // amostras já copiadas para o navegador

  function emBuffer(dados) {
    if (!(dados instanceof Float32Array)) return dados; // gravação que o navegador já abriu
    if (!buffers.has(dados)) {
      const buffer = ctx.createBuffer(1, dados.length, ctx.sampleRate);
      buffer.getChannelData(0).set(dados);
      buffers.set(dados, buffer);
    }
    return buffers.get(dados);
  }

  function fechar(voz) {
    if (!ativas.delete(voz)) return;
    for (const fonte of voz.fontes) {
      try {
        fonte.stop();
      } catch { /* já tinha parado */ }
    }
    for (const no of voz.nos) no.disconnect();
  }

  /** Abre espaço tirando a voz menos importante e mais velha. Devolve false se todas importam mais. */
  function caber(prioridade) {
    if (ativas.size < MAX_VOZES) return true;
    let pior = null;
    for (const voz of ativas) if (!pior || voz.prioridade < pior.prioridade) pior = voz;
    if (pior.prioridade > prioridade) return false;
    fechar(pior);
    return true;
  }

  return {
    /**
     * @param {(voz: Voz, t: number) => void} montar liga os nós em voz.saida
     * @param {{dura?:number, volume?:number, prioridade?:number,
     *   lugar?:{x:number,y:number,z:number}, alcance?:number}} [opcoes] sem `dura`, toca até soltar()
     */
    tocar(montar, { dura = Infinity, volume = 1, prioridade = 1, lugar, alcance = 30 } = {}) {
      if (!caber(prioridade)) return null;
      const t = ctx.currentTime;
      const nos = [];
      const fontes = [];
      const guardar = (no) => {
        nos.push(no);
        return no;
      };
      const ganho = (valor = 1) => {
        const g = guardar(ctx.createGain());
        g.gain.value = valor;
        return g;
      };
      const voz = {
        nos, fontes, prioridade, fim: t + dura, saida: ganho(volume), ganho,
        osc(tipo, hz) {
          const o = guardar(ctx.createOscillator());
          o.type = tipo;
          o.frequency.value = hz;
          fontes.push(o);
          o.start(t);
          return o;
        },
        ruido(velocidade = 1) {
          const r = guardar(ctx.createBufferSource());
          r.buffer = ruido;
          r.loop = true;
          r.playbackRate.value = velocidade;
          fontes.push(r);
          r.start(t, Math.random() * 1.5);
          return r;
        },
        /** Um som pronto, gravado ou calculado, uma vez, a partir de `em`. */
        amostra(dados, { em = 0, velocidade = 1 } = {}) {
          const a = guardar(ctx.createBufferSource());
          a.buffer = emBuffer(dados);
          a.playbackRate.value = velocidade;
          fontes.push(a);
          a.start(t + em);
          return a;
        },
        filtro(tipo, hz, q = 0.7) {
          const f = guardar(ctx.createBiquadFilter());
          f.type = tipo;
          f.frequency.value = hz;
          f.Q.value = q;
          return f;
        },
        /** Liga em fila e termina na saída da voz. */
        ligar(...fila) {
          fila.reduce((de, para) => (de.connect(para), para));
          fila.at(-1).connect(voz.saida);
        },
        mover({ x, y, z }) {
          if (!voz.panner) return;
          voz.panner.positionX.value = x;
          voz.panner.positionY.value = y;
          voz.panner.positionZ.value = z;
        },
        soltar(em = 0.3) {
          if (voz.fim !== Infinity) return;
          voz.saida.gain.setTargetAtTime(0, ctx.currentTime, em / 4);
          voz.fim = ctx.currentTime + em;
          voz.prioridade = 0;
        },
      };
      if (lugar) {
        // Linear: o som some exatamente na distância em que a regra diz que ele deixa de ser ouvido.
        const p = voz.panner = guardar(ctx.createPanner());
        p.panningModel = 'HRTF';
        p.distanceModel = 'linear';
        p.refDistance = 1;
        p.maxDistance = alcance;
        p.rolloffFactor = 1;
        voz.mover(lugar);
        voz.saida.connect(p);
        p.connect(saida);
      } else voz.saida.connect(saida);
      montar(voz, t);
      ativas.add(voz);
      return voz;
    },
    /** Solta as que terminaram. */
    limpar() {
      for (const voz of ativas) if (ctx.currentTime >= voz.fim) fechar(voz);
    },
    fecharTudo() {
      for (const voz of [...ativas]) fechar(voz);
    },
    quantas: () => ativas.size,
  };
}

/** Dois segundos de ruído branco, usados por todas as vozes. */
function criarRuido(ctx) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const dados = buffer.getChannelData(0);
  for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1;
  return buffer;
}
