// Os outros jogadores: traje pesado de pano remendado, capacete fechado e mochila com lampião.
import {
  CanvasTexture, CircleGeometry, Quaternion, SRGBColorSpace, Sprite, SpriteMaterial, Vector3, Vector4,
} from 'three';
import { CONFIG } from '../../shared/config.js';
import { altura } from '../../shared/terreno.js';
import { AR, CAMADA_LIVRE, VIVO } from '../shaders/atmosfera.js';
import { quantoSolta } from '../voo.js';
import { validarArma } from '../../shared/economia.js';
import { PECAS_DA_ARMA } from './arma.js';
import { esticarCorpo } from './estica.js';
import { BANCOS_DA_NAVE } from './lugares.js';
import {
  VER_LONGE, anel, apontar, aproximar, caixa, cilindro, criarContorno, criarCorpo, criarTinta, esfera, joelho,
  juntar, peca, reta,
} from './pecas.js';

/** Uma cor e uma forma por jogador. As cores são as de base.css. */
export const CORES = ['#f2a33a', '#7cc4d8', '#a9cf7a', '#e79ab0'];
const LADOS = [24, 3, 4, 4]; // círculo, triângulo, quadrado, losango
const GIRO = [0, Math.PI / 2, Math.PI / 4, 0];

const PANO = '#6b6250';
const PANO_ESCURO = '#3d3a33';
const COURO = '#4a3322';
const METAL = '#55585a';
const VISOR = '#0b0f12';

const [TRONCO, CABECA, BRACO_E, ANTE_E, BRACO_D, ANTE_D, COXA_E, CANELA_E, COXA_D, CANELA_D, ARMA] = Array(11).keys();
const COXA = 0.45;
const CANELA = 0.45;
const BRACO = 0.31;
const TAG_ATE = 30;
const ACENO_SEG = 1.6;

const simbolo = (cor, raio) => {
  const g = new CircleGeometry(raio, LADOS[cor]);
  g.rotateZ(GIRO[cor]);
  return g;
};

function geometriaDoTraje(cor, arma) {
  const tinta = CORES[cor];
  const p = [];
  const por = (osso, g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));

  // Tronco: origem no quadril, frente em -Z.
  por(TRONCO, caixa(0.42, 0.3, 0.3, 0.1), PANO_ESCURO, [0, 0.04, 0]);
  por(TRONCO, caixa(0.5, 0.44, 0.34, 0.13), PANO, [0, 0.36, 0]);
  por(TRONCO, caixa(0.36, 0.2, 0.08, 0.03), COURO, [0, 0.4, -0.18]);
  por(TRONCO, simbolo(cor, 0.065), tinta, [0, 0.41, -0.226], { gira: [0, Math.PI, 0] });
  por(TRONCO, anel(0.17, 0.055, 18), METAL, [0, 0.6, 0], { gira: [Math.PI / 2, 0, 0] });
  por(TRONCO, caixa(0.52, 0.07, 0.36, 0.03), COURO, [0, 0.13, 0]);
  for (const s of [-1, 1]) {
    por(TRONCO, caixa(0.13, 0.13, 0.1, 0.03), COURO, [s * 0.2, 0.1, -0.17]);
    por(TRONCO, caixa(0.055, 0.5, 0.03, 0.01), COURO, [s * 0.15, 0.36, -0.175], { gira: [0, 0, s * 0.12] });
  }
  // Mochila: a cor da pessoa ocupa a parte de trás, que é a que mais se vê.
  por(TRONCO, caixa(0.44, 0.56, 0.2, 0.07), COURO, [0, 0.36, 0.27]);
  por(TRONCO, caixa(0.46, 0.28, 0.16, 0.06), tinta, [0, 0.53, 0.33]);
  por(TRONCO, caixa(0.36, 0.16, 0.12, 0.04), PANO, [0, 0.2, 0.39]);
  por(TRONCO, simbolo(cor, 0.1), '#efe6d2', [0, 0.53, 0.413]);
  por(TRONCO, cilindro(0.085, 0.085, 0.56, 12), tinta, [0, 0.74, 0.25], { gira: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) {
    por(TRONCO, cilindro(0.055, 0.055, 0.42, 10), METAL, [s * 0.27, 0.34, 0.26]);
    por(TRONCO, esfera(0.055, 8), METAL, [s * 0.27, 0.55, 0.26]);
  }
  por(TRONCO, cilindro(0.008, 0.012, 0.5, 5), METAL, [-0.2, 0.98, 0.32]);
  por(TRONCO, esfera(0.028, 8), tinta, [-0.2, 1.24, 0.32], { luz: 3 });
  por(TRONCO, cilindro(0.045, 0.045, 0.1, 10), '#ffab4a', [0.25, 0.08, 0.36], { luz: 2.5 });
  por(TRONCO, cilindro(0.055, 0.055, 0.03, 10), METAL, [0.25, 0.145, 0.36]);

  // Cabeça: origem no pescoço.
  por(CABECA, esfera(0.2, 20), PANO, [0, 0.17, 0.01], { escala: [1, 1.04, 1.08] });
  por(CABECA, esfera(0.165, 18), VISOR, [0, 0.17, -0.075], { escala: [1, 0.72, 0.95] });
  por(CABECA, anel(0.15, 0.022, 22), METAL, [0, 0.17, -0.135], { escala: [1.05, 0.8, 1] });
  por(CABECA, caixa(0.09, 0.05, 0.36, 0.02), tinta, [0, 0.375, 0.02]);
  for (const s of [-1, 1]) por(CABECA, cilindro(0.06, 0.07, 0.06, 12), METAL, [s * 0.205, 0.16, 0.02], { gira: [0, 0, Math.PI / 2] });
  por(CABECA, caixa(0.07, 0.03, 0.03, 0.01), '#ffc873', [0.12, 0.33, -0.14], { luz: 2 });
  por(CABECA, cilindro(0.045, 0.055, 0.1, 10), COURO, [0, 0.03, -0.2], { gira: [1.2, 0, 0] });

  // Membros: origem na junta de cima, descendo em -Y.
  for (const [braco, ante, s] of [[BRACO_E, ANTE_E, -1], [BRACO_D, ANTE_D, 1]]) {
    por(braco, esfera(0.115, 12), tinta, [s * 0.01, 0, 0], { escala: [1, 0.85, 1] });
    por(braco, cilindro(0.085, 0.075, BRACO, 10), PANO, [0, -BRACO / 2, 0]);
    por(ante, esfera(0.075, 10), COURO, [0, 0, 0]);
    por(ante, cilindro(0.075, 0.06, 0.24, 10), PANO_ESCURO, [0, -0.13, 0]);
    por(ante, cilindro(0.082, 0.082, 0.05, 10), METAL, [0, -0.2, 0]);
    por(ante, caixa(0.09, 0.13, 0.09, 0.035), COURO, [0, -0.3, 0]);
  }
  // O osso da arma tem a frente em +Z; o cano nasce virado para -Z. Um pouco maior, para se ler de longe.
  for (const g of PECAS_DA_ARMA[arma](ARMA)) p.push(g.rotateY(Math.PI).scale(1.25, 1.25, 1.25));
  for (const [coxa, canela] of [[COXA_E, CANELA_E], [COXA_D, CANELA_D]]) {
    por(coxa, cilindro(0.115, 0.095, COXA, 10), PANO, [0, -COXA / 2, 0]);
    por(coxa, caixa(0.05, 0.16, 0.14, 0.02), COURO, [0, -0.2, 0.09]);
    por(canela, esfera(0.09, 10), COURO, [0, 0, 0.02]);
    por(canela, cilindro(0.09, 0.085, CANELA - 0.06, 10), PANO_ESCURO, [0, -0.2, 0]);
    por(canela, caixa(0.15, 0.14, 0.19, 0.05), '#2b241d', [0, -CANELA + 0.04, 0]);
    por(canela, caixa(0.14, 0.09, 0.16, 0.04), '#2b241d', [0, -CANELA + 0.02, 0.12]);
    por(canela, reta(0.155, 0.02, 0.2), tinta, [0, -CANELA + 0.12, 0]);
  }
  return juntar(p, { articulada: true });
}

const POSES = {
  pe: { alto: 0.88, inclina: 0.06, passada: 0.75, ergue: 0.1, bracos: 0.45 },
  correndo: { alto: 0.82, inclina: 0.34, passada: 1.35, ergue: 0.24, bracos: 1.05 },
  agachado: { alto: 0.52, inclina: 0.5, passada: 0.5, ergue: 0.07, bracos: 0.25 },
  sentado: { alto: 0.6, inclina: -0.04, passada: 0.75, ergue: 0, bracos: 0 },
};

function etiqueta() {
  if (typeof document === 'undefined') return null; // nos testes não há tela
  const tela = document.createElement('canvas');
  tela.width = 512;
  tela.height = 128;
  const textura = new CanvasTexture(tela);
  textura.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({
    map: textura, transparent: true, depthTest: false, fog: false, toneMapped: false,
  }));
  sprite.renderOrder = 40;
  sprite.layers.set(CAMADA_LIVRE);
  let antes = '';
  return {
    sprite,
    escrever(nome, legenda, cor) {
      const chave = `${nome}|${legenda}`;
      if (chave === antes) return;
      antes = chave;
      const c = tela.getContext('2d');
      c.clearRect(0, 0, 512, 128);
      c.font = "600 46px Bahnschrift, 'Segoe UI', sans-serif";
      const largura = Math.min(c.measureText(nome).width, 380);
      const x = 256 - (largura + 52) / 2;
      c.shadowColor = 'rgba(0,0,0,.9)';
      c.shadowBlur = 10;
      c.fillStyle = CORES[cor];
      c.beginPath();
      for (let i = 0; i < LADOS[cor]; i++) {
        const a = GIRO[cor] + (i / LADOS[cor]) * Math.PI * 2;
        c.lineTo(x + 18 + Math.cos(a) * 19, 42 - Math.sin(a) * 19);
      }
      c.fill();
      c.textBaseline = 'middle';
      c.fillStyle = '#fff6e6';
      c.fillText(nome, x + 52, 43, 380);
      c.font = "400 34px Bahnschrift, 'Segoe UI', sans-serif";
      c.textAlign = 'center';
      c.fillStyle = '#e6d8c0';
      c.fillText(legenda, 256, 96, 500);
      c.textAlign = 'left';
      textura.needsUpdate = true;
    },
    dispose() {
      textura.dispose();
      sprite.material.dispose();
    },
  };
}

const ordemDaCamada = (nome) => CONFIG.camadas.findIndex((c) => c.nome === nome);
const LEGENDA = { caido: 'caiu', ausente: 'sem conexão' };

/** Geometrias e material valem para todos; cada amigo tem só o esqueleto. */
export function criarAmigos({ scene }) {
  const trajes = new Map();
  const amigos = new Map();

  const traje = (cor, arma) => {
    const chave = `${cor} ${arma}`;
    if (!trajes.has(chave)) trajes.set(chave, geometriaDoTraje(cor, arma));
    return trajes.get(chave);
  };

  function criar(j) {
    const uCorpo = { value: new Vector4() }; // cada um estica a partir dos próprios pés
    const tinta = criarTinta('traje', { puxa: VIVO, metal: 0.3, claro: 0.35, neblina: VER_LONGE, uniforms: { uCorpo } });
    const corpo = criarCorpo(traje(j.cor, validarArma(j.arma)), tinta, 11, 1.9);
    const contorno = criarContorno(corpo);
    const tag = etiqueta();
    scene.add(corpo.malha, contorno.malha);
    if (tag) scene.add(tag.sprite);
    return {
      corpo, contorno, tag, x: j.x, z: j.z, vx: 0, vz: 0, fase: 0, tomba: 0, aceno: 0, coice: 0, ...POSES.pe,
    };
  }

  function remover(id) {
    const { corpo, contorno, tag } = amigos.get(id);
    scene.remove(corpo.malha, contorno.malha);
    corpo.malha.skeleton.dispose();
    corpo.malha.material.dispose();
    contorno.malha.material.dispose();
    if (tag) {
      scene.remove(tag.sprite);
      tag.dispose();
    }
    amigos.delete(id);
  }

  const giro = new Quaternion();
  const deitado = new Quaternion();
  const EIXO_Y = new Vector3(0, 1, 0);
  const EIXO_X = new Vector3(1, 0, 0);
  const origem = new Vector3();
  const palmaDaArma = new Vector3();
  const v = Array.from({ length: 8 }, () => new Vector3());

  function posar(a, j, dt, comNucleo) {
    // A velocidade vem de quanto a pessoa andou de fato: o pé apoiado não desliza.
    const dx = j.x - a.x;
    const dz = j.z - a.z;
    const andou = Math.hypot(dx, dz) < 3 ? Math.hypot(dx, dz) : 0;
    a.x = j.x;
    a.z = j.z;
    if (dt > 0) {
      a.vx = aproximar(a.vx, andou ? dx / dt : 0, 12, dt);
      a.vz = aproximar(a.vz, andou ? dz / dt : 0, 12, dt);
    }
    const rapidez = Math.hypot(a.vx, a.vz);
    const caiu = j.estado === 'caido';
    const pose = j.estado === 'ausente' ? POSES.agachado : POSES[j.postura] ?? POSES.pe;
    for (const k of Object.keys(pose)) a[k] = aproximar(a[k], pose[k], 9, dt);
    a.tomba = aproximar(a.tomba, caiu ? 1 : 0, 5, dt);
    a.aceno = Math.max(0, a.aceno - dt);
    a.coice = Math.max(0, a.coice - dt / 0.3);
    a.fase = (a.fase + andou / (2 * a.passada)) % 1;

    const sentado = j.piso !== undefined;
    const solo = j.piso ?? altura(j.z);
    const chao = solo + (j.salto ?? 0);
    const mexe = Math.min(1, rapidez / 1.2) * (1 - a.tomba);
    giro.setFromAxisAngle(EIXO_Y, j.rotY);
    deitado.setFromAxisAngle(EIXO_X, a.tomba * 1.45);
    giro.multiply(deitado);
    origem.set(j.x, chao + a.tomba * 0.2, j.z);
    const local = (x, y, z, em) => em.set(x, y, z).applyQuaternion(giro).add(origem);
    const rumo = (x, y, z, em) => em.set(x, y, z).applyQuaternion(giro);

    const alto = a.alto + 0.03 * mexe * Math.abs(Math.sin(a.fase * Math.PI * 2));
    const { ossos } = a.corpo;
    const inclina = a.inclina * (1 - a.tomba) + (comNucleo ? 0.12 : 0);
    const quadril = local(0, alto, 0.1 * inclina, v[0]);
    const sobe = rumo(0, Math.cos(inclina), -Math.sin(inclina), v[1]);
    const atras = rumo(0, Math.sin(inclina), Math.cos(inclina), v[2]);
    // O tronco sobe: apontar usa o -Y, então o alvo fica embaixo.
    apontar(ossos[TRONCO], quadril, v[3].copy(quadril).sub(sobe), atras);
    const pescoco = v[3].copy(quadril).addScaledVector(sobe, 0.6);
    const olha = (j.rotX ?? 0) * (1 - a.tomba);
    const cabecaAtras = rumo(0, -Math.sin(olha), Math.cos(olha), v[4]);
    const topo = rumo(0, Math.cos(olha), Math.sin(olha), v[5]);
    apontar(ossos[CABECA], pescoco, v[6].copy(pescoco).sub(topo), cabecaAtras);

    // Pernas: metade do ciclo apoiada, andando para trás na velocidade do corpo; metade no ar.
    const ux = rapidez > 0.05 ? a.vx / rapidez : 0;
    const uz = rapidez > 0.05 ? a.vz / rapidez : 0;
    [[COXA_E, CANELA_E, -1, 0], [COXA_D, CANELA_D, 1, 0.5]].forEach(([coxa, canela, s, defasa]) => {
      const f = (a.fase + defasa) % 1;
      const noAr = f >= 0.5;
      const t = noAr ? (f - 0.5) * 2 : f * 2;
      const vai = (noAr ? t - 0.5 : 0.5 - t) * a.passada * mexe;
      const ergue = noAr ? Math.sin(t * Math.PI) * a.ergue * mexe : 0;
      const junta = local(s * 0.12, alto, 0.05, v[4]);
      const pe = local(s * 0.14, 0.07 + a.tomba * 0.06, sentado ? -0.44 : s * 0.05 * (1 - mexe) - a.tomba * 0.12 * (s + 1), v[5]);
      pe.x += ux * vai;
      pe.z += uz * vai;
      if (a.tomba < 0.5 && !sentado) pe.y += altura(pe.z) - solo;
      pe.y += ergue;
      const frente = rumo(0, a.tomba * 0.4, -1, v[6]);
      const meio = joelho(junta, pe, COXA, CANELA, frente, v[7]);
      apontar(ossos[coxa], junta, meio, frente);
      apontar(ossos[canela], meio, pe, frente);
    });

    const solto = quantoSolta(AR.uEngole.value);
    const armado = solto === 0 && !j.armaGuardada && !caiu && !comNucleo && !sentado && j.estado === 'ativo';
    const aponta = armado && rapidez < 4.2 && a.aceno === 0; // correndo ou acenando, a arma vai baixa
    const coice = a.coice * a.coice;
    [[BRACO_E, ANTE_E, -1, 0.5], [BRACO_D, ANTE_D, 1, 0]].forEach(([braco, ante, s, defasa]) => {
      const ombro = v[4].copy(quadril).addScaledVector(sobe, 0.5).add(rumo(s * 0.31, 0, 0, v[5]));
      const balanca = Math.sin((a.fase + defasa) * Math.PI * 2) * a.bracos * 0.32 * mexe;
      let mao;
      if (solto > 0) {
        // Puxado pelo buraco: os braços se debatem acima da cabeça.
        const t = AR.uEngole.value * 10;
        mao = rumo(s * (0.22 + 0.2 * Math.sin(t * 9 + s)), 0.42 + 0.18 * Math.sin(t * 11 + s * 2), -0.2 + 0.2 * Math.cos(t * 7 + s), v[5]);
      } else if (a.aceno > 0 && s > 0) {
        const onda = Math.sin(a.aceno * 11) * 0.17;
        mao = rumo(0.12 + onda, 0.56, -0.06, v[5]);
      } else if (comNucleo) mao = rumo(-s * 0.13, -0.24, -0.44, v[5]);
      else if (caiu) mao = rumo(s * 0.3, s * 0.3, -0.12, v[5]);
      else if (sentado) mao = rumo(-s * 0.1, -0.4, -0.34, v[5]); // nos joelhos
      else if (aponta && s > 0) mao = rumo(-0.25, -0.2 + olha * 0.25, -0.38 + coice * 0.1, v[5]);
      else if (aponta) mao = rumo(0.33, -0.16 + olha * 0.4, -0.5 + coice * 0.1, v[5]);
      else if (s > 0) mao = rumo(-0.04, -0.36 + 0.12 * inclina, -0.3 - balanca * 0.5, v[5]);
      else mao = rumo(-0.05, -0.5, -0.1 - balanca, v[5]);
      mao.add(ombro);
      const fora = rumo(s * 0.6, -0.5, 0.6, v[6]);
      const cotovelo = joelho(ombro, mao, BRACO, 0.33, fora, v[7]);
      const palma = rumo(0, 0, -1, v[6]);
      apontar(ossos[braco], ombro, cotovelo, palma);
      apontar(ossos[ante], cotovelo, mao, palma);
      if (s > 0) palmaDaArma.copy(mao);
    });
    if (armado && a.aceno === 0) {
      const mira = (aponta ? olha : -0.75) + coice * 0.35;
      apontar(ossos[ARMA], palmaDaArma, v[4].copy(palmaDaArma).sub(rumo(0, Math.cos(mira), Math.sin(mira), v[5])), rumo(0, Math.sin(mira), -Math.cos(mira), v[6]));
    } else {
      // Na cintura, com o cano para baixo.
      const cinto = v[4].copy(quadril).add(rumo(0.3, 0.05, 0.02, v[5]));
      apontar(ossos[ARMA], cinto, v[7].copy(cinto).add(rumo(0, 0, 1, v[5])), rumo(0, -1, 0, v[6]));
    }
    a.corpo.malha.boundingSphere.center.set(j.x, chao + 0.9, j.z);
    a.corpo.malha.material.userData.corpo.value.set(j.x, chao, j.z, 0);
  }

  return {
    /** @param {import('../../shared/contratos.js').Visao} visao */
    atualizar(dt, visao, camera) {
      const { estado, eu, meuId } = visao;
      const vistos = new Set();
      let lugar = 0;
      for (const noEstado of estado.jogadores) {
        let j = noEstado;
        if (j.id === meuId || (j.naNave && !eu.naNave) || !['ativo', 'caido', 'ausente'].includes(j.estado)) continue;
        // Quem está a bordo vê os outros sentados nos bancos; de fora, eles somem dentro da nave.
        if (j.naNave) j = { ...j, ...BANCOS_DA_NAVE[lugar++ % BANCOS_DA_NAVE.length], rotX: 0, postura: 'sentado' };
        if (j.piso !== undefined) j.piso += altura(CONFIG.nave.z) + (visao.naveSubiu ?? 0);
        vistos.add(j.id);
        if (!amigos.has(j.id)) amigos.set(j.id, criar(j));
        const a = amigos.get(j.id);
        posar(a, j, dt, estado.nucleo.portador === j.id);

        const diferenca = ordemDaCamada(j.camada) - ordemDaCamada(eu.camada);
        a.contorno.malha.visible = diferenca !== 0 && j.piso === undefined;
        if (diferenca < 0) a.contorno.cor.setRGB(0.25, 0.75, 2.2);
        else a.contorno.cor.setRGB(2.4, 0.22, 0.1);

        if (!a.tag) continue;
        const longe = Math.hypot(j.x - camera.x, j.z - camera.z);
        a.tag.sprite.visible = longe <= TAG_ATE;
        if (longe > TAG_ATE) continue;
        a.tag.escrever(j.nome, LEGENDA[j.estado] ? `${j.camada} · ${LEGENDA[j.estado]}` : j.camada, j.cor);
        const tamanho = 0.7 + longe * 0.13;
        a.tag.sprite.scale.set(tamanho, tamanho / 4, 1);
        const acima = j.estado === 'caido' ? 0.75 : ['agachado', 'sentado'].includes(j.postura) ? 1.55 : 2.15;
        a.tag.sprite.position.set(j.x, (j.piso ?? altura(j.z)) + (j.salto ?? 0) + acima, j.z);
        esticarCorpo(a.tag.sprite.position, a.corpo.malha.material.userData.corpo.value, camera).y += tamanho * 0.12;
      }
      for (const id of [...amigos.keys()]) if (!vistos.has(id)) remover(id);
    },
    atirar(id) {
      const a = amigos.get(id); // o mesmo tranco por bala: em rajada, a arma não chega a descer
      if (a) a.coice = 1;
    },
    acenar(id) {
      const a = amigos.get(id);
      if (a) a.aceno = ACENO_SEG;
    },
    destruir() {
      for (const id of [...amigos.keys()]) remover(id);
      for (const g of trajes.values()) g.dispose();
    },
  };
}
