// ESQUELETO: a sala é da T03. Aqui só o formato de retorno.

/** @param {{criarPartida: Function, aoTerminar: Function}} opcoes */
export function criarSala({ criarPartida, aoTerminar }) {
  return {
    /** @param {Function} enviar */
    conectar(enviar) {
      return {
        receber(msg) {},
        fechar() {},
      };
    },
    passo(dt) {},
  };
}
