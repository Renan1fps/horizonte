// Sucata, cristais, cápsulas e iscas: uma chamada de desenho por tipo, e uma para o chão em volta de todos.
import {
  CustomBlending, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { altura, gerador } from '../../shared/terreno.js';
import { AR, GLSL_AR, ITEM, criarMaterial } from '../shaders/atmosfera.js';
import { anel, caixa, cilindro, criarTinta, esfera, juntar, peca } from './pecas.js';

function sucata() {
  const p = [];
  const por = (g, c, em, gira) => p.push(peca(g, c, { em, gira }));
  por(caixa(0.42, 0.2, 0.3, 0.03), '#8a4a2b', [0, 0.1, 0], [0.1, 0.3, 0.08]);
  por(cilindro(0.1, 0.1, 0.34, 12), '#6e7072', [0.2, 0.14, 0.16], [1.3, 0.4, 0]);
  por(anel(0.15, 0.035, 18), '#b98a45', [-0.12, 0.23, 0.06], [1.2, 0.2, 0]);
  por(cilindro(0.02, 0.02, 0.6, 6), '#50545a', [-0.1, 0.22, -0.1], [0.5, 0, 0.9]);
  por(caixa(0.16, 0.16, 0.05, 0.02), '#c9b88f', [0.1, 0.27, -0.06], [0.5, 0.7, 0.2]);
  return juntar(p);
}

/** Prisma de seis lados com a ponta na mesma peça, em pé sobre a origem e com as faces retas. */
function prisma(alto, raio) {
  const perfil = [[raio * 0.72, 0], [raio, alto * 0.22], [raio * 0.9, alto - raio * 1.9], [0, alto]];
  const g = new LatheGeometry(perfil.map(([x, y]) => new Vector2(x, y)), 6).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** Um feixe que se abre a partir do chão, com um cristal alto no meio: dá para ver de longe. */
function cristal() {
  const p = [];
  const sorteio = gerador(9);
  const QUANTOS = 8;
  p.push(peca(prisma(1.3, 0.125), '#8feef0', { em: [0, -0.1, 0], gira: [0.06, 0.4, 0.04] }));
  for (let i = 0; i < QUANTOS; i++) {
    const a = (i / QUANTOS) * Math.PI * 2 + sorteio() * 0.4;
    const alto = i % 2 ? 0.4 + sorteio() * 0.18 : 0.7 + sorteio() * 0.25;
    const inclina = i % 2 ? 0.75 : 0.34 + sorteio() * 0.12;
    p.push(peca(prisma(alto, 0.055 + alto * 0.05), i % 2 ? '#4fc3cf' : '#74dfe6', {
      em: [Math.sin(a) * 0.09, -0.08, Math.cos(a) * 0.09], gira: [Math.cos(a) * inclina, 0, -Math.sin(a) * inclina],
    }));
  }
  return juntar(p);
}

function capsula() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  por(cilindro(0.11, 0.11, 0.4, 16), '#b9b09c', [0, 0.27, 0]);
  por(esfera(0.11, 14), '#b9b09c', [0, 0.47, 0]);
  por(cilindro(0.125, 0.125, 0.09, 16), '#2f7f9a', [0, 0.3, 0]);
  por(cilindro(0.128, 0.128, 0.025, 16), '#9fe8ff', [0, 0.38, 0], { luz: 1.4 });
  por(cilindro(0.045, 0.045, 0.1, 10), '#55585a', [0, 0.6, 0]);
  por(anel(0.06, 0.014, 14), '#c8452a', [0, 0.65, 0]);
  por(cilindro(0.13, 0.14, 0.07, 16), '#33363a', [0, 0.035, 0]);
  return juntar(p);
}

export function criarIsca() {
  const p = [];
  p.push(peca(esfera(0.13, 14), '#a5502c', { em: [0, 0.13, 0] }));
  p.push(peca(anel(0.132, 0.02, 20), '#ff7a3a', { em: [0, 0.13, 0], gira: [Math.PI / 2, 0, 0], luz: 3 }));
  p.push(peca(cilindro(0.03, 0.05, 0.1, 8), '#33363a', { em: [0, 0.29, 0] }));
  return juntar(p);
}

/** Um brilho leve que pulsa, só para quem está a até 10 m. Por baixo, tinta gasta e ferrugem. */
const criarTintaDeItem = () => criarTinta('item', {
  puxa: ITEM,
  metal: 0.5, ferrugem: 1, detalhe: 5,
  brilho: /* glsl */ `
    float perto = 1. - smoothstep(6., 10., distance(vMundo, cameraPosition));
    float pulso = .75 + .25 * sin(uVento * 2.2 + vMundo.x);
    if (gLuz <= 0.) outgoingLight += diffuseColor.rgb * perto * pulso * (.18 + f * 1.1);`,
});

/** Luz própria, mais forte na ponta e nas bordas. A neblina come só parte dela. */
const criarTintaDeCristal = () => criarMaterial({ vertexColors: true }, {
  nome: 'cristal',
  puxa: ITEM,
  cor: 'gRugoso = .1 + .25 * texture2D(uRuido, vLocal.xz * 2.1 + vLocal.y).g;',
  brilho: /* glsl */ `
    vec3 olhar = normalize(vMundo - cameraPosition);
    float f = 1. - saturate(-dot(olhar, inverseTransformDirection(normal, viewMatrix)));
    float veio = texture2D(uRuido, vLocal.xz * 1.3 + vLocal.y * vec2(.9, .35)).g;
    float pulso = .88 + .12 * sin(uVento * 1.7 + vMundo.x);
    outgoingLight = outgoingLight * .5 + vColor.rgb * pulso * (.22 + .75 * smoothstep(0., 1.1, vLocal.y) + .8 * f * f) * (.6 + .8 * veio);`,
  neblina: 'mix(comNeblina(gl_FragColor.rgb, vMundo), gl_FragColor.rgb, .4)',
});

// O chão em volta de cada tipo: raio em m, cor da luz e força da sombra de contato.
const NO_CHAO = {
  sucata: { raio: 0.75, luz: [0, 0, 0], sombra: 0.8 },
  cristal: { raio: 2.6, luz: [0.11, 0.36, 0.4], sombra: 0.5 },
  capsula: { raio: 0.9, luz: [0.05, 0.13, 0.17], sombra: 0.8 },
};
const MANCHAS = 80;

/** Manchas deitadas no chão, com luz que soma e sombra que cobre na mesma chamada. */
function criarManchas() {
  const g = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const luz = new InstancedBufferAttribute(new Float32Array(MANCHAS * 4), 4);
  g.setAttribute('luz', luz); // rgb: luz; a: sombra
  const malha = new InstancedMesh(g, new ShaderMaterial({
    uniforms: AR, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 luz; varying vec4 vLuz; varying vec2 vP; varying vec3 vMundo;
      void main() {
        vLuz = luz;
        vP = position.xz;
        vec4 p = instanceMatrix * vec4(position, 1.);
        vMundo = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vLuz; varying vec2 vP; varying vec3 vMundo;
      ${GLSL_AR}
      void main() {
        float r = length(vP);
        if (r > 1.) discard;
        float acaba = 1. - smoothstep(.7, 1., r);
        float longe = distance(vMundo, cameraPosition) * uDensidade;
        float some = exp(-longe * longe * .6);
        float grao = .55 + .9 * texture2D(uRuido, vMundo.xz * .9).g;
        vec3 c = vLuz.rgb * (exp(-r * r * 9.) + .22 * exp(-r * 3.)) * grao;
        float raioDaSombra = vLuz.r > .1 ? 5. : 1.4; // sob o cristal, só junto da base
        float s = vLuz.a * exp(-r * r * raioDaSombra * raioDaSombra * 1.6);
        gl_FragColor = vec4(c * some * acaba * .45, s * some * acaba * .45);
        #include <colorspace_fragment>
      }`,
  }), MANCHAS);
  malha.count = 0;
  malha.frustumCulled = false;
  malha.renderOrder = 12;
  return malha;
}

export function criarObjetos({ scene }) {
  const tinta = criarTintaDeItem();
  const tintas = { cristal: criarTintaDeCristal(), isca: criarTinta('isca', { puxa: ITEM }) };
  const manchas = criarManchas();
  scene.add(manchas);
  const tipos = Object.fromEntries(
    Object.entries({ sucata, cristal, capsula, isca: criarIsca }).map(([nome, modelo]) => [nome, {
      geometria: modelo(), material: tintas[nome] ?? tinta, malha: null, chave: null,
    }]),
  );
  const matriz = new Matrix4();
  const giro = new Quaternion();
  const EIXO = new Vector3(0, 1, 0);
  const UM = new Vector3(1, 1, 1);
  const lugar = new Vector3();

  function tirar(tipo) {
    if (!tipo.malha) return;
    scene.remove(tipo.malha);
    tipo.malha.dispose();
    tipo.malha = null;
  }

  /** Mesmo sem nenhum no chão a malha existe, escondida: cena.js prepara o material dela antes do primeiro quadro. */
  function criarMalha(tipo, cabem) {
    tirar(tipo);
    tipo.malha = new InstancedMesh(tipo.geometria, tipo.material, cabem);
    tipo.malha.castShadow = tipo.malha.receiveShadow = true;
    tipo.malha.visible = false;
    scene.add(tipo.malha);
  }
  for (const tipo of Object.values(tipos)) criarMalha(tipo, 4);

  function mostrar(nome, lista) {
    const tipo = tipos[nome];
    const chave = lista.map(({ id, x, z }) => `${id}:${x}:${z}`).join();
    if (chave === tipo.chave) return false;
    tipo.chave = chave;
    if (lista.length === 0) {
      tipo.malha.visible = false;
      return true;
    }
    if (tipo.malha.instanceMatrix.count < lista.length) criarMalha(tipo, lista.length + 4);
    tipo.malha.visible = true;
    lista.forEach(({ x, z }, i) => {
      giro.setFromAxisAngle(EIXO, x * 7.3 + z * 3.1);
      tipo.malha.setMatrixAt(i, matriz.compose(lugar.set(x, altura(z), z), giro, UM));
    });
    tipo.malha.count = lista.length;
    tipo.malha.instanceMatrix.needsUpdate = true;
    tipo.malha.computeBoundingSphere();
    return true;
  }

  const normal = new Vector3();
  const tamanho = new Vector3();

  function pintarChao(listas) {
    let n = 0;
    for (const [nome, lista] of Object.entries(listas)) {
      const { raio, luz, sombra } = NO_CHAO[nome];
      for (const { x, z } of lista) {
        if (n === MANCHAS) break;
        normal.set(0, 1, (altura(z - 0.5) - altura(z + 0.5))).normalize();
        giro.setFromUnitVectors(EIXO, normal);
        manchas.setMatrixAt(n, matriz.compose(lugar.set(x, altura(z) + 0.03, z), giro, tamanho.setScalar(raio)));
        manchas.geometry.attributes.luz.setXYZW(n, ...luz, sombra);
        n++;
      }
    }
    manchas.count = n;
    manchas.instanceMatrix.needsUpdate = true;
    manchas.geometry.attributes.luz.needsUpdate = true;
  }

  return {
    atualizar({ mundo, estado }) {
      const listas = {
        sucata: mundo.itens.filter(({ tipo }) => tipo === 'sucata'),
        cristal: mundo.itens.filter(({ tipo }) => tipo === 'cristal'),
        capsula: mundo.capsulas,
      };
      const mudaram = Object.entries(listas).map(([nome, lista]) => mostrar(nome, lista));
      if (mudaram.includes(true)) pintarChao(listas);
      mostrar('isca', estado.iscas);
    },
    destruir() {
      for (const tipo of Object.values(tipos)) {
        tirar(tipo);
        tipo.geometria.dispose();
      }
      for (const t of [tinta, ...Object.values(tintas)]) t.dispose();
      scene.remove(manchas);
      manchas.geometry.dispose();
      manchas.material.dispose();
      manchas.dispose();
    },
  };
}
