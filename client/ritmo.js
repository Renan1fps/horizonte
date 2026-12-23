// Limite de quadros sem solavanco: desenha a cada N atualizações do monitor, com N sempre inteiro.
// Contar tempo em vez de atualizações faria um monitor de 144 Hz alternar 2 e 3 por quadro.
const AMOSTRAS = 48;
const TRAVADA_MS = 50; // aba escondida ou carregamento: não diz nada do monitor

/**
 * @param {number} fpsMinimo  o ritmo é o menor que o monitor consegue sem ficar abaixo disto
 * @returns {(agora:number) => boolean} chame a cada atualização do monitor; true manda desenhar
 */
export function criarRitmo(fpsMinimo) {
  let antes = null;
  let soma = 0;
  let quantas = 0;
  let cada = 1;
  let candidato = 1;
  let pulou = 0;
  return (agora) => {
    const passou = antes === null ? Infinity : agora - antes;
    antes = agora;
    if (passou < TRAVADA_MS) {
      soma += passou;
      quantas++;
    }
    if (quantas === AMOSTRAS) {
      // A média resiste a avisos adiantados e atrasados; só muda quando duas medidas concordam.
      const novo = Math.max(1, Math.floor(1000 / fpsMinimo / (soma / quantas) + 0.05));
      if (novo === candidato) cada = novo;
      candidato = novo;
      soma = quantas = 0;
    }
    if (++pulou < cada) return false;
    pulou = 0;
    return true;
  };
}
