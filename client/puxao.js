// O que se solta do planeta quando o buraco negro puxa: pedras e folhas perto de quem joga, blocos da serra
// ao longe. Só enfeite: nada aqui bate em ninguém nem muda as regras.
import {
  BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh,
  CylinderGeometry, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { CONFIG } from '../shared/config.js';
import { gerador } from '../shared/terreno.js';
import { AR, GLSL_INCLINACAO, criarMaterial } from './shaders/atmosfera.js';
import { BURACOS, GLSL_ROCHA, PLACA } from './shaders/chao.js';
import { FOLHAS_AO_VENTO } from './shaders/luzes.js';

const PEDRAS = { quantas: 80, lado: 44 }; // num quadrado que anda com a câmera
const BLOCOS = { quantos: 54 };
const PEDACOS = { quantos: 44, lado: 150 }; // arrancados das paredes do vale, fora do corredor
const PLACAS = { quantas: BURACOS, lado: 27, tremeSeg: 1.6, voltaSeg: 24 }; // do próprio chão, também na trilha
const FOLHAS = 520;
const COMECA = 0.04; // de atração; antes disto nada é desenhado

const limitar = (v, min, max) => Math.min(Math.max(v, min), max);
const suave = (a, b, v) => {
  const t = limitar((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function folhasAoVento(scene) {
  const sorteio = gerador(151);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('lugar', new InstancedBufferAttribute(Float32Array.from({ length: FOLHAS * 4 }, sorteio), 4));
  g.instanceCount = FOLHAS;
  const uniforms = { ...AR, uDeriva: { value: new Vector3() }, uTempo: { value: 0 } };
  const malha = new Mesh(g, new ShaderMaterial({ ...FOLHAS_AO_VENTO, uniforms, side: DoubleSide }));
  malha.frustumCulled = false;
  scene.add(malha);
  return { malha, uniforms, geometria: g };
}

/** Um pedaço de chão de raio 1: chato em cima, quebrado dos lados e embaixo. */
function geometriaDaPlaca() {
  const sorteio = gerador(157);
  const LADOS = 14;
  const g = new CylinderGeometry(1, 1, 1, LADOS, 2);
  const raios = Array.from({ length: LADOS }, () => 0.68 + sorteio() * 0.46);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const qual = Math.round((Math.atan2(x, z) / (Math.PI * 2)) * LADOS + LADOS) % LADOS;
    const nivel = y > 0.4 ? 0 : y > -0.4 ? 1 : 2;
    const r = Math.hypot(x, z) * raios[qual] * [1, 0.93, 0.52][nivel];
    const a = Math.atan2(x, z);
    p.setXYZ(i, Math.sin(a) * r, [0, -0.13, -0.3][nivel] - (nivel ? raios[(qual + 4) % LADOS] - 0.8 : 0) * 0.35, Math.cos(a) * r);
  }
  const solta = g.toNonIndexed(); // quinas vivas
  solta.deleteAttribute('uv');
  solta.computeVertexNormals();
  return solta;
}

function instancias(scene, geometria, material, quantas) {
  const malha = new InstancedMesh(geometria, material, quantas);
  malha.instanceMatrix.setUsage(DynamicDrawUsage);
  malha.frustumCulled = false;
  scene.add(malha);
  return malha;
}

/**
 * @param {{scene: import('three').Scene, geometria: import('three').BufferGeometry,
 *   texturas: object, uBuracos: import('three').Vector4[], alturaEm: (x:number, z:number) => number}} opcoes  geometria de uma pedra de raio 1;
 *   geometriaDoPedaco é a mesma, mais simples
 */
export function criarPuxao({ scene, geometria, geometriaDoPedaco, texturas, uBuracos, alturaEm }) {
  const sorteio = gerador(149);
  // A rocha é presa à pedra, que gira no ar; por isso `vLocal`, e não o lugar no mundo.
  const daRocha = (nome) => ({
    nome, uniforms: texturas, funcoes: GLSL_INCLINACAO + GLSL_ROCHA,
    cor: `vec3 lado = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
      Rocha r = rochaEm(vLocal, lado, .35);
      diffuseColor.rgb = corDaRocha(r, .5, .5, 0.) * .8;
      gRugoso = r.rugoso;
      gFresta = r.fresta;`,
  });
  const perto = instancias(scene, geometria, criarMaterial({}, daRocha('pedra-solta')), PEDRAS.quantas);
  const longe = instancias(scene, geometria, criarMaterial({}, {
    ...daRocha('bloco-da-serra'),
    neblina: `mix(gl_FragColor.rgb, corDoAr(normalize(vMundo - cameraPosition)) * .8,
      mix(.3, .9, uFechado) + .3 * smoothstep(500., 1900., distance(vMundo, cameraPosition)) * (1. - uFechado))`,
  }), BLOCOS.quantos);
  const paredes = instancias(scene, geometriaDoPedaco, criarMaterial({}, daRocha('pedaco-da-parede')), PEDACOS.quantos);
  const folhas = folhasAoVento(scene);
  const doChao = instancias(scene, geometriaDaPlaca(), criarMaterial({}, { ...PLACA, uniforms: texturas }), PLACAS.quantas);
  doChao.castShadow = doChao.receiveShadow = true;

  const eixo = () => new Vector3(sorteio() - 0.5, sorteio() - 0.5, sorteio() - 0.5).normalize();
  const pedras = Array.from({ length: PEDRAS.quantas }, () => ({
    x: sorteio() * PEDRAS.lado, z: sorteio() * PEDRAS.lado, sorte: sorteio(), fase: sorteio(),
    tamanho: 0.04 + sorteio() ** 2 * 0.15, eixo: eixo(),
  }));
  const blocos = Array.from({ length: BLOCOS.quantos }, () => {
    const z = 760 + sorteio() * 900;
    return {
      x: (sorteio() * 2 - 1) * (0.32 * z), y: -20 + sorteio() * 130, z,
      sorte: sorteio(), fase: sorteio(), tamanho: 3 + sorteio() ** 2.5 * 19, eixo: eixo(),
    };
  });

  const pedacos = Array.from({ length: PEDACOS.quantos }, () => ({
    x: (sorteio() < 0.5 ? -1 : 1) * (CONFIG.vale.meiaLargura + 3 + sorteio() ** 1.5 * 45), z: sorteio() * PEDACOS.lado,
    sorte: sorteio(), fase: sorteio(), tamanho: 0.7 + sorteio() ** 2.5 * 3.4, eixo: eixo(),
  }));

  // Cada placa sai do seu lugar, paira e vai embora; o buraco fica, e dele ainda saem pedaços menores.
  const placas = Array.from({ length: PLACAS.quantas }, (_, i) => ({
    x: sorteio() * PLACAS.lado, z: sorteio() * PLACAS.lado, quando: 0.1 + 0.8 * ((i + sorteio()) / PLACAS.quantas),
    raio: 0.7 + sorteio() ** 1.6 * 1.1, gira: sorteio() * 6, eixo: new Vector3(sorteio() - 0.5, 0.15, sorteio() - 0.5).normalize(),
    seg: -1, voltas: 0, casaX: NaN, casaZ: NaN,
  }));

  let tempo = 0;
  const matriz = new Matrix4();
  const pos = new Vector3();
  const giro = new Quaternion();
  const escala = new Vector3();
  const voltar = (v, lado) => ((v % lado) + lado) % lado;

  function por(malha, i, tamanho) {
    escala.setScalar(Math.max(tamanho, 1e-5));
    malha.setMatrixAt(i, matriz.compose(pos, giro, escala));
  }

  function moverPedras(camera, atracao, paraLa) {
    const { lado } = PEDRAS;
    pedras.forEach((p, i) => {
      const solta = suave(0.06 + p.sorte * 0.5, 0.2 + p.sorte * 0.55, atracao);
      const t = (tempo * (0.05 + p.sorte * 0.05) + p.fase) % 1;
      // Primeiro ela treme no chão; depois se solta e acelera.
      const voo = Math.max(0, t - 0.25) / 0.75;
      const longeDela = voo * voo * (4 + 10 * atracao);
      const dx = voltar(p.x - camera.position.x, lado) - lado / 2;
      const dz = voltar(p.z - camera.position.z, lado) - lado / 2;
      const x = camera.position.x + dx;
      const z = camera.position.z + dz;
      const treme = voo === 0 ? Math.sin(tempo * 40 + p.fase * 90) * 0.012 : 0;
      pos.set(x + paraLa.x * longeDela * 0.8, alturaEm(x, z) + p.tamanho * 0.4 + treme + longeDela * 0.7, z + paraLa.z * longeDela * 0.8);
      giro.setFromAxisAngle(p.eixo, p.fase * 6 + voo * voo * 9);
      const beira = 1 - suave(lado * 0.4, lado * 0.5, Math.max(Math.abs(dx), Math.abs(dz)));
      const rente = suave(2, 5, pos.distanceTo(camera.position)); // nunca na cara de quem joga
      por(perto, i, p.tamanho * solta * beira * rente * suave(0, 0.06, t) * (1 - suave(0.85, 1, t)));
    });
    perto.instanceMatrix.needsUpdate = true;
  }

  function moverBlocos(atracao, paraLa) {
    blocos.forEach((b, i) => {
      const solta = suave(0.2 + b.sorte * 0.45, 0.35 + b.sorte * 0.5, atracao);
      const t = (tempo * (0.008 + b.sorte * 0.006) + b.fase) % 1;
      const sobe = t ** 1.6;
      // Junta-se ao centro enquanto sobe, como um rio que corre para o buraco.
      pos.set(
        b.x * (1 - 0.75 * sobe) + paraLa.x * b.z * sobe,
        b.y + sobe * (170 + 260 * atracao) + 8 * Math.sin(tempo * 0.2 + b.fase * 9),
        b.z + sobe * 260,
      );
      giro.setFromAxisAngle(b.eixo, b.fase * 6 + tempo * 0.05 * (0.4 + b.sorte));
      por(longe, i, b.tamanho * solta * suave(0, 0.15, t) * (1 - suave(0.8, 1, t)));
    });
    longe.instanceMatrix.needsUpdate = true;
  }

  const EIXO_Z = new Vector3(0, 0, 1);
  const puxa = new Vector3();
  const solto = new Quaternion();
  /** Saem da parede devagar, aceleram e se esticam na direção do buraco negro. */
  function moverPedacos(camera, desfez) {
    const { lado } = PEDACOS;
    puxa.copy(AR.uParaLuz.value).setY(Math.max(AR.uParaLuz.value.y, 0) + 0.6).normalize();
    giro.setFromUnitVectors(EIXO_Z, puxa);
    pedacos.forEach((p, i) => {
      const solta = suave(p.sorte * 0.75, p.sorte * 0.75 + 0.2, desfez);
      const t = (tempo * (0.022 + p.sorte * 0.02) + p.fase) % 1;
      const dz = voltar(p.z - camera.position.z, lado) - lado * 0.35;
      const z = camera.position.z + dz;
      pos.set(p.x, alturaEm(p.x, z) + p.tamanho * 0.2, z).addScaledVector(puxa, t * t * (30 + 55 * desfez));
      const some = suave(0, 0.08, t) * (1 - suave(0.8, 1, t)) * (1 - suave(lado * 0.52, lado * 0.64, dz)) * suave(-lado * 0.35, -lado * 0.25, dz);
      const tamanho = Math.max(p.tamanho * solta * some, 1e-5);
      const estica = 1 + 3.2 * t * t * desfez;
      escala.set(tamanho / Math.sqrt(estica), tamanho / Math.sqrt(estica), tamanho * estica);
      solto.setFromAxisAngle(EIXO_Z, p.fase * 6 + tempo * 0.2 * (p.sorte - 0.5)).premultiply(giro);
      paredes.setMatrixAt(i, matriz.compose(pos, solto, escala));
    });
    paredes.instanceMatrix.needsUpdate = true;
  }

  const deitada = new Quaternion();
  const PARA_CIMA = new Vector3(0, 1, 0);
  function moverPlacas(dt, camera, desfez, engoliu) {
    const { lado, tremeSeg } = PLACAS;
    puxa.copy(AR.uBuraco.value).setY(Math.max(AR.uBuraco.value.y, 0) + 0.45).normalize();
    placas.forEach((p, i) => {
      // Na queda ninguém mais anda: os buracos ficam onde estão.
      const dx = engoliu > 0 && p.seg >= 0 ? p.casaX - camera.position.x : voltar(p.x - camera.position.x, lado) - lado / 2;
      const dz = engoliu > 0 && p.seg >= 0 ? p.casaZ - camera.position.z : voltar(p.z - camera.position.z, lado) - lado / 2;
      const x = camera.position.x + dx;
      const z = camera.position.z + dz;
      const mudou = Math.hypot(x - p.casaX, z - p.casaZ) > 1;
      p.casaX = x;
      p.casaZ = z;
      const sob = Math.hypot(dx, dz) < p.raio + 1.3; // nunca sai debaixo dos pés
      const hora = desfez > p.quando || engoliu > 0.02 + p.quando * 0.2;
      if (!hora) p.seg = -1;
      else if (p.seg < 0) p.seg = mudou && desfez > p.quando + 0.02 ? tremeSeg + p.gira * 2.4 : sob && engoliu === 0 ? -1 : 0;
      else if (mudou) p.seg = tremeSeg + p.gira * 2.4;
      else p.seg += dt * (1 + engoliu);
      if (p.seg < 0 || mudou) p.voltas = 0;
      if (p.seg > PLACAS.voltaSeg + p.gira && engoliu === 0) {
        p.seg = 0;
        p.voltas = 1;
      }
      const { seg } = p;
      const beira = engoliu > 0 ? 1 : 1 - suave(lado * 0.4, lado * 0.49, Math.max(Math.abs(dx), Math.abs(dz)));
      const noAr = Math.max(0, seg - tremeSeg);
      uBuracos[i].set(x, z, p.raio, seg < 0 ? 0 : beira * (p.voltas ? 1 : suave(0.1, tremeSeg, seg)));
      if (seg < 0) {
        por(doChao, i, 0);
        return;
      }
      const foi = 0.3 * suave(0, tremeSeg, seg) + 0.2 * noAr + 0.006 * noAr ** 3.2;
      const treme = Math.max(0, 1 - noAr) * 0.02;
      pos.set(x + Math.sin(tempo * 41 + i) * treme, alturaEm(x, z) + 0.05, z + Math.sin(tempo * 47 + i * 2) * treme);
      pos.y += Math.min(foi, 2.5) * 0.7;
      pos.addScaledVector(puxa, Math.max(0, foi - 1));
      deitada.setFromAxisAngle(PARA_CIMA, p.gira);
      giro.setFromAxisAngle(p.eixo, 0.12 * suave(0, tremeSeg, seg) + noAr * 0.16 + 0.004 * noAr * noAr).multiply(deitada);
      // No ar ela se quebra: solta e perto dos olhos, não pode tapar a máquina nem o caminho.
      const solta = suave(0.35, 1.3, foi) * (1 - engoliu);
      const cabe = 1 - solta * (1 - 0.5 * suave(3, 9, pos.distanceTo(camera.position)));
      escala.setScalar(Math.max(p.raio * beira * cabe * (p.voltas ? 0.55 : 0.95) * (1 - suave(90, 150, foi)), 1e-5));
      escala.y *= 1.1;
      doChao.setMatrixAt(i, matriz.compose(pos, giro, escala));
    });
    doChao.instanceMatrix.needsUpdate = true;
  }

  const paraLa = new Vector3();
  return {
    /** @param {number} dt @param {import('three').Camera} camera @param {number} atracao de 0 a 1 @param {number} desfez de 0 a 1 @param {number} engoliu de 0 a 1 */
    atualizar(dt, camera, atracao, desfez, engoliu = 0) {
      const ha = atracao > COMECA;
      perto.visible = longe.visible = folhas.malha.visible = ha;
      paredes.visible = desfez > 0.01;
      doChao.visible = desfez > 0.05;
      if (doChao.visible) moverPlacas(dt, camera, desfez, engoliu);
      if (!ha) return;
      tempo += dt * (0.6 + atracao);
      paraLa.copy(AR.uParaLuz.value).setY(0).normalize();
      moverPedras(camera, atracao, paraLa);
      moverBlocos(atracao, paraLa);
      if (paredes.visible) moverPedacos(camera, desfez);
      const { uDeriva, uTempo } = folhas.uniforms;
      uTempo.value = tempo;
      uDeriva.value.addScaledVector(paraLa, dt * (0.6 + 7 * atracao + 30 * engoliu));
      uDeriva.value.y += dt * (0.2 + 2.4 * atracao);
    },
    /** @param {number} parte  das folhas ao vento, de 0 a 1 */
    qualidade(parte) {
      folhas.geometria.instanceCount = FOLHAS * parte;
    },
  };
}

/** Pura. Giro da câmera nos tremores, em radianos: fraco, em ondas que chegam e passam. */
export function tremor(tempo, atracao) {
  const onda = suave(0.25, 0.95, Math.sin(tempo * 0.42) * 0.6 + Math.sin(tempo * 0.27 + 2) * 0.4 + atracao * 0.35);
  const forca = 0.0032 * suave(0.12, 0.9, atracao) * (0.25 + 0.75 * onda);
  return {
    x: forca * (Math.sin(tempo * 31) * 0.6 + Math.sin(tempo * 19.7 + 1) * 0.4),
    z: forca * (Math.sin(tempo * 27.3 + 2) * 0.6 + Math.sin(tempo * 16.1) * 0.4),
  };
}
