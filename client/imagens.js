// As fotos de casca, chão e folhas. Origem e licença de cada uma em CREDITOS.md; preparo em ferramentas/texturas.js.
import { texturaDe } from './shaders/texturas.js';

const ENDERECOS = {
  cascaCor: new URL('./imagens/casca-cor.webp', import.meta.url).href,
  cascaRelevo: new URL('./imagens/casca-relevo.webp', import.meta.url).href,
  folhasCor: new URL('./imagens/folhas-cor.webp', import.meta.url).href,
  folhasRelevo: new URL('./imagens/folhas-relevo.webp', import.meta.url).href,
  terraCor: new URL('./imagens/terra-cor.webp', import.meta.url).href,
  terraRelevo: new URL('./imagens/terra-relevo.webp', import.meta.url).href,
  ramo: new URL('./imagens/ramo.webp', import.meta.url).href,
};
// Se uma foto não chegar, o jogo abre assim mesmo, com a superfície lisa e desta cor.
const RESERVA = { cascaCor: '#4a3d31', folhasCor: '#6b5338', terraCor: '#5a4a33', ramo: '#6f8a45' };

async function lerFoto(nome) {
  const tela = document.createElement('canvas');
  const ctx = tela.getContext('2d', { willReadFrequently: true });
  try {
    const resposta = await fetch(ENDERECOS[nome]);
    if (!resposta.ok) throw new Error(`${resposta.status}`);
    const foto = await createImageBitmap(await resposta.blob());
    tela.width = foto.width;
    tela.height = foto.height;
    ctx.drawImage(foto, 0, 0);
    foto.close();
  } catch (erro) {
    console.warn(`Sem a textura ${nome}: ${erro.message}`);
    tela.height = 8;
    tela.width = nome.endsWith('Relevo') ? 32 : 8;
    ctx.fillStyle = RESERVA[nome] ?? '#808080';
    ctx.fillRect(0, 0, tela.width, tela.height);
  }
  return tela;
}

/** A tira de quatro quadros em cinza vira o formato de mapaDeRelevo. */
function relevoDaTira(tela, rugosidade) {
  const lado = tela.height;
  const { data } = tela.getContext('2d').getImageData(0, 0, lado * 4, lado);
  const dados = new Uint8Array(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const i = (y * lado + x) * 4;
      const ler = (quadro) => data[(y * lado * 4 + x + quadro * lado) * 4];
      dados[i] = ler(0);
      dados[i + 1] = ler(1);
      dados[i + 2] = 255 * rugosidade(ler(3) / 255);
      dados[i + 3] = ler(2);
    }
  }
  return texturaDe(dados, lado, { repetir: true });
}

/** A cor em RGB e a altura em A. */
function corComAltura(cor, tira) {
  const lado = cor.height;
  const { data } = cor.getContext('2d').getImageData(0, 0, lado, lado);
  const menor = tira.height;
  const altura = tira.getContext('2d').getImageData(menor * 3, 0, menor, menor).data;
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const de = (Math.floor((y * menor) / lado) * menor + Math.floor((x * menor) / lado)) * 4;
      data[(y * lado + x) * 4 + 3] = altura[de];
    }
  }
  return texturaDe(new Uint8Array(data.buffer), lado, { repetir: true, cor: true });
}

/** @returns {Promise<{casca:object, folhas:object, terra:object, ramo:HTMLCanvasElement}>} cada superfície com `cor` e `relevo` */
export async function carregarImagens() {
  const nomes = Object.keys(ENDERECOS);
  const f = Object.fromEntries((await Promise.all(nomes.map(lerFoto))).map((tela, i) => [nomes[i], tela]));
  const superficie = (nome, rugosidade) => ({
    cor: corComAltura(f[`${nome}Cor`], f[`${nome}Relevo`]), relevo: relevoDaTira(f[`${nome}Relevo`], rugosidade),
  });
  return {
    casca: superficie('casca', (h) => 0.95 - 0.2 * h),
    folhas: superficie('folhas', (h) => 0.92 - 0.24 * h),
    terra: superficie('terra', (h) => 0.98 - 0.12 * h),
    ramo: f.ramo,
  };
}
