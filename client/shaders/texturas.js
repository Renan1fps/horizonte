// Texturas desenhadas pelo próprio jogo ao abrir. As fotos de casca, chão e folhas vêm de imagens.js.
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace,
} from 'three';
import { gerador } from '../../shared/terreno.js';

export function texturaDe(dados, lado, { repetir = false, cor = false } = {}) {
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

/**
 * Um galho com ramos finos e folhas de verdade, com céu entre elas: as de trás escuras, as da frente claras.
 * `jeito` guarda, no mesmo desenho, para onde cada folha está virada (RGB, de -1 a 1 no mundo).
 * @param {HTMLCanvasElement} fotos  grade de 3 por 3 folhas recortadas, com o cabo para baixo
 */
export function texturasDoRamo(fotos, lado = 1024) {
  const sorteio = gerador(31);
  const ctx = telaDe(lado);
  const jeito = telaDe(lado);
  const LADO = Math.floor(fotos.width / 3) || 1;
  // Cada folha em quatro tons, e o contorno dela para pintar o jeito.
  const pintar = (n, cor, modo) => {
    const c = telaDe(LADO);
    const recorta = () => c.drawImage(fotos, (n % 3) * LADO, Math.floor(n / 3) * LADO, LADO, LADO, 0, 0, LADO, LADO);
    recorta();
    c.globalCompositeOperation = modo;
    c.fillStyle = cor;
    c.fillRect(0, 0, LADO, LADO);
    c.globalCompositeOperation = 'destination-in';
    recorta();
    return c.canvas;
  };
  const TONS = ['#7c8a5c', '#a9b47c', '#d6d9a2', '#fffde0'];
  const folhas = Array.from({ length: 9 }, (_, n) => TONS.map((tom) => pintar(n, tom, 'multiply')));
  const viradas = Array.from({ length: 24 }, (_, i) => {
    const v = [0, 0, 0].map(() => Math.round(127.5 + (sorteio() * 2 - 1) * 115));
    return pintar(i % 9, `rgb(${v})`, 'source-in');
  });
  const por = (x, y, tamanho, angulo, tom) => {
    const n = Math.floor(sorteio() * 9);
    const estreita = 0.55 + sorteio() * 0.45; // vista de lado, a folha é mais fina
    const iguais = viradas.filter((_, i) => i % 9 === n);
    for (const [c, foto] of [[ctx, folhas[n][tom]], [jeito, iguais[Math.floor(sorteio() * iguais.length)]]]) {
      c.save();
      c.translate(x, y);
      c.rotate(angulo + Math.PI / 2);
      c.scale(estreita, 1);
      c.drawImage(foto, -tamanho / 2, -tamanho * 0.95, tamanho, tamanho);
      c.restore();
    }
  };

  const ramos = [];
  const crescer = (x, y, angulo, comprimento, grosso, nivel) => {
    const pontos = [[x, y, angulo]];
    const passos = 7;
    for (let i = 0; i < passos; i++) {
      angulo += (sorteio() - 0.5) * 0.36;
      x += (Math.cos(angulo) * comprimento) / passos;
      y += (Math.sin(angulo) * comprimento) / passos;
      pontos.push([x, y, angulo]);
      if (nivel < 1 && i > 0) {
        const s = i % 2 ? 1 : -1;
        crescer(x, y, angulo + s * (0.6 + sorteio() * 0.5), comprimento * (0.62 - i * 0.04) * (0.8 + sorteio() * 0.4), grosso * 0.55, nivel + 1);
      }
    }
    ramos.push({ pontos, grosso });
  };
  for (let i = 0; i < 5; i++) crescer(lado / 2, lado / 2, i * 1.257 + sorteio() * 0.7, lado * 0.42, 7, 0);
  const dentro = (v) => Math.max(lado * 0.07, Math.min(lado * 0.93, v));
  for (let camada = 0; camada < 4; camada++) {
    if (camada === 1) {
      ctx.strokeStyle = '#4a3d2c';
      ctx.lineCap = 'round';
      for (const { pontos, grosso } of ramos) {
        ctx.lineWidth = grosso;
        ctx.beginPath();
        pontos.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
    }
    for (const { pontos } of ramos) {
      for (const [x, y, angulo] of pontos) {
        if (sorteio() < 0.66) continue;
        const s = sorteio() < 0.5 ? 1 : -1;
        por(dentro(x), dentro(y), lado * (0.046 + sorteio() * 0.026), angulo + s * (0.35 + sorteio() * 0.8), camada);
      }
    }
  }
  const { data } = jeito.getImageData(0, 0, lado, lado);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 128) data[i] = data[i + 1] = data[i + 2] = 128;
  const virada = texturaDe(new Uint8Array(data.buffer), lado);
  virada.flipY = true;
  return { cor: recorte(ctx, lado), jeito: virada };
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

// Mapas de superfície: RG inclinação do relevo (o mapa de normais), B rugosidade, A luz que chega às frestas.
// Inclinações se somam e se misturam sem erro, e o mipmap delas continua certo; normais, não.
export const INCLINACAO_MAXIMA = 4;

/**
 * @param {Float32Array} alturas  de 0 a 1, lado × lado, sem emenda
 * @param {{forca:number, rugosidade:(altura:number, i:number) => number, fresta?:number}} opcoes
 *   forca: inclinação de uma subida de 0 a 1 ao longo da textura inteira
 */
export function mapaDeRelevo(alturas, lado, { forca, rugosidade, fresta = 6 }) {
  const dados = new Uint8Array(lado * lado * 4);
  const dar = (v) => (v + lado) % lado;
  const em = (x, y) => alturas[dar(y) * lado + dar(x)];
  const limite = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const i = y * lado + x;
      const dx = (em(x + 1, y) - em(x - 1, y)) * 0.5 * forca;
      const dy = (em(x, y + 1) - em(x, y - 1)) * 0.5 * forca;
      // Fresta: quanto o ponto está abaixo da vizinhança, em dois alcances.
      let volta = 0;
      for (const r of [3, 9]) volta += em(x + r, y) + em(x - r, y) + em(x, y + r) + em(x, y - r);
      const fundo = Math.max(0, volta / 8 - alturas[i]);
      dados[i * 4] = limite(dx / INCLINACAO_MAXIMA * 0.5 + 0.5);
      dados[i * 4 + 1] = limite(dy / INCLINACAO_MAXIMA * 0.5 + 0.5);
      dados[i * 4 + 2] = limite(rugosidade(alturas[i], i));
      dados[i * 4 + 3] = limite(1 / (1 + fundo * fresta));
    }
  }
  return texturaDe(dados, lado, { repetir: true });
}

/**
 * Rocha partida: placas em degraus, rachaduras finas e grão. Sem emenda.
 * cor: R altura, G tom da placa, B rachadura, A grão. relevo: ver mapaDeRelevo.
 */
export function texturasDeRocha(lado = 512) {
  const sorteio = gerador(211);
  const grade = (n) => ({ n, v: Float32Array.from({ length: n * n }, sorteio) });
  const ler = ({ n, v }, x, y) => {
    const [px, py] = [x * n, y * n];
    const [x0, y0] = [Math.floor(px), Math.floor(py)];
    let [fx, fy] = [px - x0, py - y0];
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const [i, j] = [((x0 % n) + n) % n, ((y0 % n) + n) % n];
    const [k, l] = [(i + 1) % n, (j + 1) % n];
    const cima = v[j * n + i] + (v[j * n + k] - v[j * n + i]) * fx;
    const baixo = v[l * n + i] + (v[l * n + k] - v[l * n + i]) * fx;
    return cima + (baixo - cima) * fy;
  };
  const [g4, h4, g8, g16, g32, g64, g128] = [4, 4, 8, 16, 32, 64, 128].map(grade);
  // Cada lasca é a região de um ponto, com uma face inclinada própria.
  const lascas = (N) => Array.from({ length: N * N }, () => ({ x: sorteio(), y: sorteio(), a: sorteio() - 0.5, b: sorteio() - 0.5, c: sorteio() }));
  const camadas = [{ N: 5, p: lascas(5) }, { N: 14, p: lascas(14) }];
  const face = ({ N, p }, u, v) => {
    const [px, py] = [u * N, v * N];
    const [x0, y0] = [Math.floor(px), Math.floor(py)];
    let [d1, d2, dono, dx1, dy1] = [9, 9, null, 0, 0];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const l = p[(((y0 + j) % N + N) % N) * N + (((x0 + i) % N + N) % N)];
        const dx = px - (x0 + i + l.x);
        const dy = py - (y0 + j + l.y);
        const d = Math.hypot(dx, dy);
        if (d < d1) [d2, d1, dono, dx1, dy1] = [d1, d, l, dx, dy];
        else if (d < d2) d2 = d;
      }
    }
    return { alto: 0.5 + (dono.c - 0.5) * 0.45 + dono.a * dx1 * 1.3 + dono.b * dy1 * 1.3, beira: d2 - d1, tom: dono.c };
  };
  const dados = new Uint8Array(lado * lado * 4);
  const alturas = new Float32Array(lado * lado);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const [u, v] = [x / lado, y / lado];
      const tu = u + (ler(g8, u, v) - 0.5) * 0.04 + (ler(g32, u, v) - 0.5) * 0.012;
      const tv = v + (ler(h4, u, v) - 0.5) * 0.05 + (ler(g32, v, u) - 0.5) * 0.012;
      const grande = face(camadas[0], tu, tv);
      const media = face(camadas[1], tu, tv);
      const ondas = ler(g4, u, v) * 0.5 + ler(g16, u, v) * 0.3 + ler(g64, u, v) * 0.2;
      const grao = ler(g64, v, u) * 0.4 + ler(g128, u, v) * 0.6;
      const racha = Math.max(1 - grande.beira / 0.07, 0) * (ler(g8, v, u) > 0.62 ? 1 : 0.08) + Math.max(1 - media.beira / 0.1, 0) * 0.1;
      const i = y * lado + x;
      alturas[i] = Math.max(0, Math.min(1, grande.alto * 0.4 + media.alto * 0.16 + ondas * 0.34 + grao * 0.1 - Math.min(racha, 1) * 0.07));
      dados[i * 4] = alturas[i] * 255;
      dados[i * 4 + 1] = Math.max(0, Math.min(1, grande.tom * 0.5 + media.tom * 0.2 + ondas * 0.3)) * 255;
      dados[i * 4 + 2] = Math.min(racha, 1) * 255;
      dados[i * 4 + 3] = grao * 255;
    }
  }
  return {
    cor: texturaDe(dados, lado, { repetir: true }),
    relevo: mapaDeRelevo(alturas, lado, {
      forca: 52, rugosidade: (h, i) => 0.7 + 0.22 * (dados[i * 4 + 3] / 255) + 0.1 * (dados[i * 4 + 2] / 255), fresta: 4,
    }),
  };
}
