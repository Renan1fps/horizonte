// Texturas desenhadas pelo próprio jogo ao abrir. Nada é baixado.
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace,
} from 'three';
import { gerador } from '../../shared/terreno.js';

function texturaDe(dados, lado, { repetir = false, cor = false } = {}) {
  const textura = new DataTexture(dados, lado, lado, RGBAFormat);
  textura.magFilter = LinearFilter;
  textura.minFilter = LinearMipmapLinearFilter;
  textura.generateMipmaps = true;
  textura.anisotropy = 8;
  if (repetir) textura.wrapS = textura.wrapT = RepeatWrapping;
  if (cor) textura.colorSpace = SRGBColorSpace;
  textura.needsUpdate = true;
  return textura;
}

function telaDe(lado) {
  const tela = document.createElement('canvas');
  tela.width = tela.height = lado;
  return tela.getContext('2d', { willReadFrequently: true });
}

/** Lê o desenho e pinta o que é transparente com a cor média, para a borda não escurecer ao longe. */
function recorte(ctx, lado) {
  const { data } = ctx.getImageData(0, 0, lado, lado);
  const soma = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    for (let c = 0; c < 3; c++) soma[c] += data[i + c];
    n++;
  }
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 128) continue;
    for (let c = 0; c < 3; c++) data[i + c] = soma[c] / n;
  }
  const textura = texturaDe(new Uint8Array(data.buffer), lado, { cor: true });
  textura.flipY = true; // v 0 é o pé do desenho
  return textura;
}

/** Ruído de valor que se repete sem emenda: R grosso, G médio, B fino, A os três somados. */
export function texturaDeRuido(lado = 256) {
  const sorteio = gerador(11);
  const oitava = (celulas) => {
    const grade = Float32Array.from({ length: celulas * celulas }, sorteio);
    const suave = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const px = (x / lado) * celulas;
      const py = (y / lado) * celulas;
      const [x0, y0] = [Math.floor(px), Math.floor(py)];
      const [fx, fy] = [suave(px - x0), suave(py - y0)];
      const em = (i, j) => grade[((y0 + j) % celulas) * celulas + ((x0 + i) % celulas)];
      const cima = em(0, 0) + (em(1, 0) - em(0, 0)) * fx;
      const baixo = em(0, 1) + (em(1, 1) - em(0, 1)) * fx;
      return cima + (baixo - cima) * fy;
    };
  };
  const oitavas = [4, 8, 16, 32, 64, 128].map(oitava);
  const pesos = [0.5, 0.25, 0.125, 0.0625, 0.03125, 0.03125];
  const dados = new Uint8Array(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const v = oitavas.map((o) => o(x, y));
      const i = (y * lado + x) * 4;
      dados[i] = (v[0] * 0.65 + v[1] * 0.35) * 255;
      dados[i + 1] = (v[2] * 0.65 + v[3] * 0.35) * 255;
      dados[i + 2] = (v[4] * 0.6 + v[5] * 0.4) * 255;
      dados[i + 3] = v.reduce((s, valor, o) => s + valor * pesos[o], 0) * 255;
    }
  }
  return texturaDe(dados, lado, { repetir: true });
}

function folha(ctx, x, y, tamanho, angulo, cor, largura = 0.32) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angulo);
  ctx.fillStyle = cor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(tamanho * 0.3, -tamanho * largura, tamanho * 0.75, -tamanho * largura * 0.8, tamanho, 0);
  ctx.bezierCurveTo(tamanho * 0.75, tamanho * largura * 0.8, tamanho * 0.3, tamanho * largura, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = Math.max(0.6, tamanho * 0.025);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(tamanho * 0.92, 0);
  ctx.stroke();
  ctx.restore();
}

/** Chão de folhas caídas, sem emenda. O canal A guarda o relevo. */
export function texturaDeFolhas(lado = 1024) {
  const sorteio = gerador(23);
  const ctx = telaDe(lado);
  ctx.fillStyle = '#3a2a1b';
  ctx.fillRect(0, 0, lado, lado);
  const total = 9000;
  for (let n = 0; n < total; n++) {
    const camada = n / total;
    const luz = 24 + camada * 18 + sorteio() ** 2 * 26;
    const matiz = 22 + sorteio() * 22;
    const cor = `hsl(${matiz} ${26 + sorteio() * 30}% ${luz}%)`;
    const [x, y] = [sorteio() * lado, sorteio() * lado];
    const tamanho = 12 + sorteio() * 20;
    const angulo = sorteio() * Math.PI * 2;
    // As que cruzam a borda são repetidas do outro lado.
    for (const dx of [-lado, 0, lado]) {
      for (const dy of [-lado, 0, lado]) {
        if (x + dx < -50 || x + dx > lado + 50 || y + dy < -50 || y + dy > lado + 50) continue;
        folha(ctx, x + dx + 2, y + dy + 3, tamanho, angulo, 'rgba(10,6,3,0.3)');
        folha(ctx, x + dx, y + dy, tamanho, angulo, cor);
      }
    }
  }
  const { data } = ctx.getImageData(0, 0, lado, lado);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = (data[i] + data[i + 1] + data[i + 2]) / 3;
  return texturaDe(new Uint8Array(data.buffer), lado, { repetir: true, cor: true });
}

/** Um ramo cheio de folhas, para as copas e os arbustos. */
export function texturaDeRamo(lado = 512) {
  const sorteio = gerador(31);
  const ctx = telaDe(lado);
  const meio = lado / 2;
  for (let galho = 0; galho < 15; galho++) {
    const angulo = (galho / 15) * Math.PI * 2 + sorteio() * 0.5;
    const alcance = lado * (0.26 + sorteio() * 0.17);
    ctx.strokeStyle = '#4a3c2c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(meio, meio);
    ctx.lineTo(meio + Math.cos(angulo) * alcance, meio + Math.sin(angulo) * alcance);
    ctx.stroke();
    for (let f = 0; f < 17; f++) {
      const t = 0.2 + (f / 17) * 0.85;
      const lado2 = f % 2 ? 1 : -1;
      const luz = 44 + sorteio() * 34;
      folha(
        ctx,
        meio + Math.cos(angulo) * alcance * t,
        meio + Math.sin(angulo) * alcance * t,
        22 + sorteio() * 17,
        angulo + lado2 * (0.5 + sorteio() * 0.8),
        `hsl(${68 + sorteio() * 24} ${24 + sorteio() * 18}% ${luz}%)`,
        0.27,
      );
    }
  }
  return recorte(ctx, lado);
}

/** Uma fronde de samambaia, da base (embaixo) à ponta. */
export function texturaDeSamambaia(lado = 256) {
  const sorteio = gerador(41);
  const ctx = telaDe(lado);
  const meio = lado / 2;
  for (let i = 0; i < 24; i++) {
    const t = i / 24;
    const y = lado * (0.96 - t * 0.92);
    const comprimento = lado * 0.47 * Math.sin(Math.PI * (0.16 + 0.84 * t)) ** 0.8 * (1.02 - t * 0.35);
    for (const s of [-1, 1]) {
      const luz = 46 + sorteio() * 26;
      const angulo = s > 0 ? -0.55 : Math.PI + 0.55;
      folha(ctx, meio, y, comprimento + 3, angulo, `hsl(${76 + sorteio() * 18} 34% ${luz}%)`, 0.062);
    }
  }
  ctx.strokeStyle = '#8c8a55';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(meio, lado);
  ctx.lineTo(meio, lado * 0.05);
  ctx.stroke();
  return recorte(ctx, lado);
}

/** Um tufo de capim. */
export function texturaDeCapim(lado = 256) {
  const sorteio = gerador(53);
  const ctx = telaDe(lado);
  for (let i = 0; i < 64; i++) {
    const x = lado * (0.2 + sorteio() * 0.6);
    const altura = lado * (0.45 + sorteio() * 0.5);
    const tomba = (x - lado / 2) * 0.9 + (sorteio() - 0.5) * lado * 0.3;
    const largura = 1.6 + sorteio() * 2.4;
    ctx.fillStyle = `hsl(${42 + sorteio() * 14} ${18 + sorteio() * 16}% ${46 + sorteio() * 34}%)`;
    ctx.beginPath();
    ctx.moveTo(x - largura, lado);
    ctx.quadraticCurveTo(x, lado - altura * 0.6, x + tomba, lado - altura);
    ctx.quadraticCurveTo(x + largura, lado - altura * 0.55, x + largura, lado);
    ctx.fill();
  }
  return recorte(ctx, lado);
}
