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

/**
 * Casca em placas compridas, sem emenda: R altura, G cor de cada placa, B fibra, A quanto é fenda.
 * Cada placa é a região mais perto de um ponto sorteado, com a distância esticada na vertical.
 */
export function texturaDeCasca(lado = 512) {
  const sorteio = gerador(37);
  const [NX, NY] = [13, 4];
  const pontos = Array.from({ length: NX * NY }, (_, i) => ({
    x: ((i % NX) + 0.15 + sorteio() * 0.7) / NX, y: (Math.floor(i / NX) + ((i % NX) % 2) * 0.5 + 0.1 + sorteio() * 0.8) / NY, tom: sorteio(),
  }));
  const onda = [1, 2, 3, 5].map((f) => ({ f, a: sorteio() * 6.28, b: sorteio() * 6.28 }));
  const fibras = Float32Array.from({ length: 128 * 32 }, sorteio);
  const fibra = (u, v) => {
    const [x, y] = [u * 128, v * 32];
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const em = (i, j) => fibras[((y0 + j) % 32) * 128 + ((x0 + i) % 128)];
    const [fx, fy] = [x - x0, y - y0];
    return (em(0, 0) * (1 - fx) + em(1, 0) * fx) * (1 - fy) + (em(0, 1) * (1 - fx) + em(1, 1) * fx) * fy;
  };
  const perto = (d) => d - Math.round(d);
  const dados = new Uint8Array(lado * lado * 4);
  for (let j = 0; j < lado; j++) {
    for (let i = 0; i < lado; i++) {
      let [u, v] = [i / lado, j / lado];
      const fio = fibra(u, v);
      for (const { f, a, b } of onda) {
        u += (0.018 / f) * Math.sin(6.2832 * f * 2 * (j / lado) + a);
        v += (0.02 / f) * Math.sin(6.2832 * f * (i / lado) + b);
      }
      u += (fio - 0.5) * 0.02;
      let [d1, d2, tom] = [9, 9, 0];
      for (const p of pontos) {
        const d = Math.hypot(perto(u - p.x) * NX, perto(v - p.y) * NY * 0.62);
        if (d < d1) [d2, d1, tom] = [d1, d, p.tom];
        else if (d < d2) d2 = d;
      }
      const dentro = Math.min(1, (d2 - d1) / 0.4); // 0 na fenda, 1 no meio da placa
      const placa = dentro * dentro * (3 - 2 * dentro);
      const n = (j * lado + i) * 4;
      dados[n] = 255 * Math.min(1, placa * (0.68 + tom * 0.2) + fio * 0.14 * placa);
      dados[n + 1] = 255 * tom;
      dados[n + 2] = 255 * fio;
      dados[n + 3] = 255 * (1 - placa);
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

/** Uma massa de folhas de contorno irregular: as de trás escuras, as da frente claras, sem centro à vista. */
export function texturaDeRamo(lado = 512) {
  const sorteio = gerador(31);
  const ctx = telaDe(lado);
  const tufos = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4 + sorteio();
    const longe = lado * (i === 0 ? 0 : 0.12 + sorteio() * 0.16);
    return { x: lado / 2 + Math.cos(a) * longe, y: lado / 2 + Math.sin(a) * longe * 0.85, r: lado * (0.09 + sorteio() * 0.085), cai: sorteio() * 6.28 };
  });
  ctx.strokeStyle = '#3a3022';
  ctx.lineWidth = 2.5;
  for (const [i, t] of tufos.entries()) {
    const de = tufos[Math.floor(i / 2)];
    ctx.beginPath();
    ctx.moveTo(de.x, de.y);
    ctx.quadraticCurveTo((de.x + t.x) / 2 + (sorteio() - 0.5) * 50, (de.y + t.y) / 2 + (sorteio() - 0.5) * 50, t.x, t.y);
    ctx.stroke();
  }
  const FOLHAS = 620;
  for (let n = 0; n < FOLHAS; n++) {
    const frente = n / FOLHAS;
    const t = tufos[Math.floor(sorteio() * tufos.length)];
    const a = sorteio() * Math.PI * 2;
    const r = t.r * Math.sqrt(sorteio()) * (1.25 - frente * 0.35);
    const [x, y] = [t.x + Math.cos(a) * r, t.y + Math.sin(a) * r];
    const luz = 24 + frente * 34 + sorteio() * 14 - ((y - lado / 2) / lado) * 16;
    // Cada tufo tem o seu caimento; as folhas variam em volta dele.
    folha(ctx, x, y, 17 + sorteio() * 15, t.cai + (sorteio() - 0.5) * 2.6, `hsl(${78 + sorteio() * 26} ${22 + sorteio() * 16}% ${luz}%)`, 0.3);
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
