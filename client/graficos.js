// Escolha de gráficos de cada pessoa: três níveis e o desfoque de movimento. Só guarda e lê; cena.js aplica.

/**
 * O que cada nível liga. `escala` é a resolução; `capim`, a parte dele que é desenhada.
 * `simples` e `bichoLeve` são as distâncias, em metros, em que a mata e os bichos passam a ter menos lados.
 * @typedef {{escala:number, sombra:number, oclusao:boolean, contato:boolean, volume:boolean, reflexos:boolean,
 *   bloom:boolean, serrilhado:boolean, capim:number, particulas:number, simples:number, bichoLeve:number}} Tecnicas
 * @type {Record<'baixa'|'media'|'alta', Tecnicas>}
 */
export const NIVEIS = {
  baixa: {
    escala: 0.7, sombra: 0, oclusao: false, contato: false, volume: false, reflexos: false, bloom: true,
    serrilhado: true, capim: 0.45, particulas: 0.5, simples: 8, bichoLeve: 2,
  },
  media: {
    escala: 0.85, sombra: 1024, oclusao: true, contato: false, volume: false, reflexos: false, bloom: true,
    serrilhado: true, capim: 0.75, particulas: 1, simples: 25, bichoLeve: 8,
  },
  alta: {
    escala: 1, sombra: 2048, oclusao: true, contato: true, volume: true, reflexos: true, bloom: true,
    serrilhado: true, capim: 1, particulas: 1, simples: Infinity, bichoLeve: 14,
  },
};

const CHAVE = 'horizonte.graficos';

/** Vídeo embutido no processador começa no nível baixo; placa dedicada, no alto; na dúvida, no médio. */
export function nivelParaPlaca(nome) {
  if (/RTX|GTX (16|10[678])|RX ?\d{4}|Arc.*[AB]\d{3}|Apple M\d/i.test(nome)) return 'alta';
  if (/Intel|UHD|Iris|Radeon(\(TM\))? (Vega|Graphics)|SwiftShader|Basic Render|Mali|Adreno/i.test(nome)) return 'baixa';
  return 'media';
}

export function nomeDaPlaca(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
}

/**
 * @param {string} placa  nome da placa, para quem ainda não escolheu
 * @returns {{nivel:'baixa'|'media'|'alta', desfoque:boolean}}
 */
export function lerGraficos(placa = '') {
  let salvo = null;
  try {
    salvo = JSON.parse(localStorage.getItem(CHAVE));
  } catch {
    // Sem armazenamento, ou texto que não é JSON: vale o padrão.
  }
  const menosMovimento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return {
    nivel: Object.hasOwn(NIVEIS, salvo?.nivel ?? '') ? salvo.nivel : nivelParaPlaca(placa),
    desfoque: typeof salvo?.desfoque === 'boolean' ? salvo.desfoque : !menosMovimento,
  };
}

export function salvarGraficos({ nivel, desfoque }) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ nivel, desfoque }));
  } catch {
    // Sem armazenamento, a escolha dura enquanto a página estiver aberta.
  }
}
