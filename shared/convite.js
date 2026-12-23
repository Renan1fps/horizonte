// O código de uma sala: 6 números, fáceis de ditar. Usado pelo servidor e pela página.

export const DIGITOS_DO_CODIGO = 6;

/**
 * Lê um código digitado com espaços ou traço, ou um link de convite inteiro colado no campo.
 * @param {unknown} texto
 * @returns {string} os 6 números, ou '' se não for um código
 */
export function lerCodigo(texto) {
  if (typeof texto !== 'string') return '';
  const doLink = /[#&]sala=([^&]*)/.exec(texto);
  const numeros = (doLink ? doLink[1] : texto).replace(/[\s.-]|%20/g, '');
  return /^\d{6}$/.test(numeros) ? numeros : '';
}

/** 471928 vira "471 928". */
export const mostrarCodigo = (codigo) => `${codigo.slice(0, 3)} ${codigo.slice(3)}`;
