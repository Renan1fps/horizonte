// Do desenho da cena até o monitor. Ordem: cena em HDR, velocidade do que se mexe, oclusão e sombra de contato
// (usadas pelo quadro seguinte), luz no ar, antisserrilhado temporal, desfoque, bloom e curva de cinema.
import {
  Color, DataTexture, DepthTexture, FloatType, Frustum, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending,
  BufferAttribute, BufferGeometry, CustomBlending, OneMinusSrcAlphaFactor, RGBAFormat, Scene, ShaderMaterial,
  SkinnedMesh, SrcAlphaFactor, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { AR, CAMADA_LIVRE } from './shaders/atmosfera.js';
import {
  ALISAR, COMPOR, DESCER, DESFOQUE, MOVIDOS, OCLUSAO, SAIDA, SUBIR, TELA_CHEIA, TEMPORAL, VOLUME,
} from './shaders/pos.js';

const ANDARES = 5; // do bloom
const OBTURADOR = 0.5; // 180°
const VOLTA = 8; // quadros do antisserrilhado até repetir

/** Pura. Sequência de Halton: pontos espalhados por igual, sem se repetir na volta. De 0 a 1. */
export function halton(i, base) {
  let soma = 0;
  for (let f = 1 / base; i > 0; i = Math.floor(i / base), f /= base) soma += f * (i % base);
  return soma;
}

/** @param {{renderer: import('three').WebGLRenderer, scene: Scene, camera: import('three').PerspectiveCamera, luz: import('three').DirectionalLight}} opcoes */
export function criarPos({ renderer, scene, camera, luz }) {
  const triangulo = new BufferGeometry();
  triangulo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const tela = new Mesh(triangulo);
  tela.frustumCulled = false;
  const soTela = new Scene();
  soTela.matrixWorldAutoUpdate = false;
  soTela.add(tela);

  // Uniforms que mais de uma passada usa.
  const comum = {
    uProfundidade: { value: null }, uMovidos: { value: null }, uPertoLonge: { value: new Vector2() },
    uLente: { value: new Vector4() }, uVolta: { value: new Matrix4() }, uPasso: AR.uPasso,
  };
  const passada = (fragmentShader, uniforms, outros = {}) => new ShaderMaterial({
    vertexShader: TELA_CHEIA, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: { ...comum, uImagem: { value: null }, uPixel: { value: new Vector2() }, ...uniforms }, ...outros,
  });
  const oclusao = passada(OCLUSAO, { uLuzNaVista: { value: new Vector3() }, uContato: { value: 1 } });
  const alisar = passada(ALISAR);
  const volume = passada(VOLUME, {
    ...AR, uSombra: { value: null }, uParaSombra: { value: new Matrix4() }, uParaMundo: { value: camera.matrixWorld },
  });
  const compor = passada(COMPOR, {
    uVolume: { value: null }, uPixelDoVolume: { value: new Vector2() }, uLuzCor: AR.uLuzCor, uForca: { value: 1 },
  });
  const temporal = passada(TEMPORAL, { uPassado: { value: null }, uRecomeca: { value: 1 } });
  const desfoque = passada(DESFOQUE, { uObturador: { value: OBTURADOR } });
  const descer = passada(DESCER, { uPrimeira: { value: 0 } });
  const subir = passada(SUBIR, { uQuanto: { value: 0.6 } }, {
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, transparent: true,
  });
  const saida = passada(SAIDA, {
    uBuracoNaTela: { value: new Vector3() }, uEntorta: { value: 0 }, uTempo: { value: 0 }, uEngole: AR.uEngole, uPreto: { value: 0 },
    uBloom: { value: null }, uQuantoBloom: { value: 0.05 }, uNitidez: { value: 0.35 }, uExposicao: { value: 1 },
  });

  const alvo = (filtro = LinearFilter) => new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, minFilter: filtro, magFilter: filtro, depthBuffer: false, generateMipmaps: false,
  });
  const cena = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false,
  });
  cena.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
  comum.uProfundidade.value = cena.depthTexture;
  const movidos = alvo(NearestFilter);
  comum.uMovidos.value = movidos.texture;
  const telas = [alvo(), alvo()]; // oclusão crua e alisada
  const ar = alvo();
  const comAr = alvo();
  const historia = [alvo(), alvo()];
  const borrada = alvo();
  const andares = Array.from({ length: ANDARES }, alvo.bind(null, LinearFilter));

  /** @type {{oclusao:boolean, contato:boolean, volume:boolean, reflexos:boolean, bloom:boolean, serrilhado:boolean, desfoque:boolean, escala:number}} */
  const ligado = {
    oclusao: true, contato: true, volume: true, reflexos: true, bloom: true, serrilhado: true, desfoque: true, escala: 1,
  };

  const janela = new Vector2();
  function medirTela() {
    renderer.getDrawingBufferSize(janela);
    const w = Math.max(2, Math.round(janela.x * ligado.escala));
    const h = Math.max(2, Math.round(janela.y * ligado.escala));
    if (cena.width === w && cena.height === h) return;
    for (const a of [cena, movidos, comAr, borrada, ...historia]) a.setSize(w, h);
    const [mw, mh] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    for (const a of [...telas, ar]) a.setSize(mw, mh);
    andares.forEach((a, i) => a.setSize(Math.max(1, mw >> i), Math.max(1, mh >> i)));
    recomecar = true;
  }

  const rumo = new Vector3();
  function passar(material, entrada, destino, pixelDe = entrada) {
    material.uniforms.uImagem.value = entrada?.texture ?? null;
    if (pixelDe) material.uniforms.uPixel.value.set(1 / pixelDe.width, 1 / pixelDe.height);
    tela.material = material;
    renderer.setRenderTarget(destino);
    renderer.render(soTela, camera); // a câmera do jogo, para cameraPosition valer
  }

  // O que se mexe sozinho é redesenhado com a posição de antes.
  const soMovidos = new Scene();
  soMovidos.matrixWorldAutoUpdate = false;
  const tinta = new ShaderMaterial({ ...MOVIDOS, depthTest: false, depthWrite: false, blending: NoBlending });
  const telaAgora = { value: new Matrix4() };
  const telaDeAntes = { value: new Matrix4() };
  const dubles = new Map();
  let quadro = 0;
  const vista = new Frustum();

  function dubleDe(malha) {
    let duble = dubles.get(malha);
    if (duble) return duble;
    const material = tinta.clone();
    material.uniforms = {
      ...comum, uTelaAgora: telaAgora, uTelaDeAntes: telaDeAntes,
      uBuraco: AR.uBuraco, uEngole: AR.uEngole, uAgito: AR.uAgito, uDesfaz: AR.uDesfaz, uVento: AR.uVento, uVoo: AR.uVoo, uFirme: AR.uFirme,
      uCorpo: malha.material.userData.corpo ?? AR.uCorpo,
      uPuxa: { value: malha.material.userData.puxa ?? 0 },
      uMundoAntes: { value: new Matrix4() }, uOssosAntes: { value: null },
    };
    const copia = malha.isSkinnedMesh ? new SkinnedMesh(malha.geometry, material) : new Mesh(malha.geometry, material);
    copia.frustumCulled = false;
    copia.matrixAutoUpdate = copia.matrixWorldAutoUpdate = false;
    let ossos = null;
    if (malha.isSkinnedMesh) {
      copia.skeleton = malha.skeleton;
      copia.bindMatrix.copy(malha.bindMatrix);
      malha.skeleton.boneTexture ?? malha.skeleton.computeBoneTexture();
      const { image } = malha.skeleton.boneTexture;
      ossos = new DataTexture(new Float32Array(image.data.length), image.width, image.height, RGBAFormat, FloatType);
      material.uniforms.uOssosAntes.value = ossos;
    }
    duble = { copia, ossos, mundo: new Matrix4(), visto: -9 };
    dubles.set(malha, duble);
    soMovidos.add(copia);
    return duble;
  }

  function soltar(malha, { copia, ossos }) {
    soMovidos.remove(copia);
    copia.material.dispose();
    ossos?.dispose();
    dubles.delete(malha);
  }

  function desenharMovidos() {
    const vistos = [];
    vista.setFromProjectionMatrix(mundoParaTela);
    scene.traverseVisible((o) => {
      if (!o.userData.anda || (o.frustumCulled && !vista.intersectsObject(o))) return;
      const duble = dubleDe(o);
      const { copia, ossos, mundo, visto } = duble;
      copia.geometry = o.geometry; // quem troca de arma troca de forma
      copia.matrixWorld.copy(o.matrixWorld);
      const novo = visto !== quadro - 1;
      if (ossos) {
        copia.bindMatrixInverse.copy(o.bindMatrixInverse);
        // Os ossos já estão no mundo: a posição de antes está toda neles.
        copia.material.uniforms.uMundoAntes.value.copy(o.matrixWorld);
        if (novo) ossos.image.data.set(o.skeleton.boneMatrices);
        ossos.needsUpdate = true;
      } else copia.material.uniforms.uMundoAntes.value.copy(novo ? o.matrixWorld : mundo);
      vistos.push([o, duble]);
    });
    for (const [malha, duble] of dubles) duble.copia.visible = vistos.some(([o]) => o === malha);
    renderer.setRenderTarget(movidos);
    renderer.clear(true, false, false);
    if (vistos.length > 0) renderer.render(soMovidos, camera);
    for (const [o, duble] of vistos) {
      duble.mundo.copy(o.matrixWorld);
      duble.ossos?.image.data.set(o.skeleton.boneMatrices);
      duble.visto = quadro;
    }
    if (quadro % 300 === 0) for (const [malha, duble] of dubles) if (quadro - duble.visto > 300) soltar(malha, duble);
  }

  let recomecar = true;
  const projecao = new Matrix4();
  const projecaoInversa = new Matrix4();
  const mundoParaTela = new Matrix4();
  const antes = new Matrix4();
  const limpa = new Color();

  medirTela();
  return {
    ligado,
    alvo: cena,
    /** Quanto a luz aparece no ar. @type {{value:number}} */
    luzNoAr: compor.uniforms.uForca,
    /** A distorção da imagem perto da Maré. @param {number} dt @param {number} quanto  de 0 a 1 */
    entortar(dt, quanto) {
      const { uEntorta, uTempo, uBuracoNaTela } = saida.uniforms;
      uEntorta.value = quanto;
      if (quanto === 0) return;
      uTempo.value += dt * (0.5 + quanto);
      camera.updateMatrixWorld();
      rumo.copy(AR.uBuraco.value).transformDirection(camera.matrixWorldInverse);
      const e = camera.projectionMatrix.elements;
      const frente = Math.max(-rumo.z, 0.2); // de lado ou de costas, o centro fica fora da tela e a força some
      uBuracoNaTela.value.set(
        (rumo.x * e[0]) / frente * 0.5 + 0.5, (rumo.y * e[5]) / frente * 0.5 + 0.5,
        Math.min(1, Math.max(0, (-rumo.z - 0.1) / 0.5)),
      );
    },
    /** Na queda. @param {number} quanto  de 0 a 1, com a tela inteira preta */
    escurecer(quanto) {
      saida.uniforms.uPreto.value = quanto;
    },
    /** Corte de câmera: nada do quadro anterior serve. */
    cortar() {
      recomecar = true;
    },
    desenhar(dt) {
      medirTela();
      quadro++;
      const { autoClear } = renderer;
      const alfa = renderer.getClearAlpha();
      renderer.getClearColor(limpa);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = false;
      AR.uPasso.value = ligado.serrilhado ? quadro % 64 : 0;

      camera.updateMatrixWorld();
      mundoParaTela.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (recomecar) antes.copy(mundoParaTela);
      telaAgora.value.copy(mundoParaTela);
      telaDeAntes.value.copy(antes);
      comum.uVolta.value.copy(mundoParaTela).invert().premultiply(antes);
      AR.uVistaAntes.value.copy(antes);
      AR.uTelaAntes.value = telas[1].texture;
      AR.uCorAntes.value = historia[1].texture;
      const usaTela = (ligado.oclusao || ligado.contato || ligado.reflexos) && !recomecar;
      AR.uUsaTela.value.set(usaTela ? 1 : 0, usaTela && ligado.reflexos ? 1 : 0);

      // A câmera treme menos de um pixel a cada quadro; o antisserrilhado junta as posições.
      projecao.copy(camera.projectionMatrix);
      projecaoInversa.copy(camera.projectionMatrixInverse);
      if (ligado.serrilhado) {
        const i = (quadro % VOLTA) + 1;
        const e = camera.projectionMatrix.elements;
        e[8] += ((halton(i, 2) - 0.5) * 2) / cena.width;
        e[9] += ((halton(i, 3) - 0.5) * 2) / cena.height;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      const p = camera.projectionMatrix.elements;
      comum.uLente.value.set(p[0], p[5], p[8], p[9]);
      comum.uPertoLonge.value.set(camera.near, camera.far);

      renderer.setRenderTarget(cena);
      renderer.clear();
      renderer.render(scene, camera);
      const autoSombra = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;

      const comVelocidade = ligado.serrilhado || ligado.desfoque;
      if (comVelocidade) desenharMovidos();

      if (ligado.oclusao || ligado.contato || ligado.reflexos) {
        oclusao.uniforms.uContato.value = ligado.contato ? 1 : 0;
        oclusao.uniforms.uLuzNaVista.value.copy(AR.uParaLuz.value).transformDirection(camera.matrixWorldInverse);
        passar(oclusao, cena, telas[0]);
        passar(alisar, telas[0], telas[1]);
      }

      let pronta = cena;
      const mapa = luz.shadow.map?.depthTexture;
      if (ligado.volume && luz.castShadow && mapa) {
        volume.uniforms.uSombra.value = mapa;
        volume.uniforms.uParaSombra.value.copy(luz.shadow.matrix);
        passar(volume, cena, ar);
        compor.uniforms.uVolume.value = ar.texture;
        compor.uniforms.uPixelDoVolume.value.set(1 / ar.width, 1 / ar.height);
        passar(compor, cena, comAr);
        pronta = comAr;
      }

      if (ligado.serrilhado) {
        temporal.uniforms.uPassado.value = historia[1].texture;
        temporal.uniforms.uRecomeca.value = recomecar ? 1 : 0;
        passar(temporal, pronta, historia[0]);
        historia.reverse(); // [1] é sempre a mais nova
        pronta = historia[1];
      }
      // Quem corta a câmera não borra; e o rastro é o de um quadro de 60 por segundo, com a taxa que for.
      if (ligado.desfoque && !recomecar) {
        desfoque.uniforms.uObturador.value = OBTURADOR * Math.min(1, 1 / 60 / Math.max(dt, 1 / 240));
        passar(desfoque, pronta, borrada);
        pronta = borrada;
      }

      if (ligado.bloom) {
        andares.forEach((a, i) => {
          descer.uniforms.uPrimeira.value = i === 0 ? 1 : 0;
          passar(descer, i === 0 ? pronta : andares[i - 1], a);
        });
        for (let i = ANDARES - 2; i >= 0; i--) passar(subir, andares[i + 1], andares[i]);
      }
      saida.uniforms.uBloom.value = andares[0].texture;
      saida.uniforms.uQuantoBloom.value = ligado.bloom ? 0.045 : 0;
      saida.uniforms.uNitidez.value = ligado.serrilhado ? 0.45 : 0;
      passar(saida, pronta, null);

      camera.projectionMatrix.copy(projecao);
      camera.projectionMatrixInverse.copy(projecaoInversa);
      if (AR.uEngole.value < 0.04) { // quem está sendo engolido não tem mais nome
        camera.layers.set(CAMADA_LIVRE);
        renderer.render(scene, camera);
        camera.layers.set(0);
      }

      renderer.shadowMap.autoUpdate = autoSombra;
      renderer.autoClear = autoClear;
      renderer.setClearColor(limpa, alfa);
      antes.copy(mundoParaTela);
      recomecar = false;
    },
  };
}
