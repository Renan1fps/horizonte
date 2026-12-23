// ESQUELETO: a rede do cliente é da T03. Ainda não abre conexão.

/** @param {{aoMensagem: Function, aoStatus: Function}} opcoes */
export function criarRede({ aoMensagem, aoStatus }) {
  return {
    enviar(tipo, dados) {},
    /** @returns {import('../shared/contratos.js').Estado|null} */
    estadoEm(agoraMs) {
      return null;
    },
    /** @returns {number} */
    atrasoMs() {
      return 0;
    },
    fechar() {},
  };
}
