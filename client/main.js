// Junta os módulos: entrada, base, expedição, resumo e base de novo. Monta a Visao de cada quadro.
//
// Endereço: ?debug=1 liga o painel e as teclas de teste; ?foto=F1 a F6, com &min= para o minuto do
// planeta, abre uma câmera fixa, sem interface e sem servidor; ?fps=30 baixa o limite de quadros.
// #sala=CODIGO é o convite para uma sala; por vir depois do #, ele não vai para os registros do servidor.
import { WebGLRenderer } from 'three';
import { CONFIG } from '../shared/config.js';
import { aplicarResultado, cancelarExpedicao, iniciarExpedicao } from '../shared/economia.js';
import { lerCodigo, mostrarCodigo } from '../shared/convite.js';
import { altura, centroDaTrilha } from '../shared/terreno.js';
import { lerAparencia, salvarAparencia } from './aparencia.js';
import { criarBase, lerPerfil, salvarPerfil } from './base.js';
import { criarCena } from './cena.js';
import { criarEntidades } from './entidades.js';
import { lerGraficos, nomeDaPlaca, salvarGraficos } from './graficos.js';
import { criarHud } from './hud.js';
import { carregarImagens } from './imagens.js';
import { criarMenu } from './menu.js';
import { criarJogador } from './jogador.js';
import { criarRede } from './rede.js';
import { criarRitmo } from './ritmo.js';
import { criarSom, iniciarNoGesto } from './som.js';
import { quantoEngoliu } from './voo.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */
/** @typedef {import('../shared/contratos.js').Resultado} Resultado */

const parametros = new URLSearchParams(location.search);
const DEPURAR = parametros.get('debug') === '1';
const FOTO = parametros.get('foto');

const CHAVE_DO_NOME = 'horizonte.nome';
const DT_MAXIMO = 0.1;
const FPS = 60; // ou o primeiro ritmo constante acima disso: 72 em 144 Hz. Mais só esquentaria a placa
const EVENTOS_GUARDADOS = 60; // com a aba escondida não há quadros, e eles se acumulariam
const ACELERACAO_DA_NAVE = 5; // m/s², na decolagem
const DESPEDIDA_SEG = { decolagem: 6, mare: 0.3, 'todos-perdidos': 4 }; // da última cena até o resumo

const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
document.querySelector('#cena').append(renderer.domElement);
const cena = criarCena({ renderer, imagens: await carregarImagens() });
const { scene, camera } = cena;
let graficos = lerGraficos(nomeDaPlaca(renderer.getContext()));
cena.qualidade(graficos.nivel, graficos);

function ajustarTamanho() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', ajustarTamanho);
ajustarTamanho();

/** Chama quadro(dt, agora) num ritmo constante, perto do limite de quadros por segundo. */
function repetir(quadro) {
  const pedido = Number(parametros.get('fps'));
  const desenhar = criarRitmo(pedido > 0 ? Math.min(pedido, FPS) : FPS);
  let antes = performance.now();
  renderer.setAnimationLoop(() => {
    const agora = performance.now();
    if (!desenhar(agora)) return;
    quadro(Math.min((agora - antes) / 1000, DT_MAXIMO), agora);
    antes = agora;
  });
}

const verDaCamera = () => ({
  fov: camera.fov,
  x: camera.position.x, y: camera.position.y, z: camera.position.z,
  rotY: camera.rotation.y, rotX: camera.rotation.x, rotZ: camera.rotation.z,
});

if (FOTO) fotografar(FOTO, Number(parametros.get('min') ?? CONFIG.mareMin / 12));
else jogar();

function jogar() {
  const elemento = renderer.domElement;
  const hud = criarHud({
    raiz: document.querySelector('#hud'), aoAgir: (tipo, dados) => rede.enviar(tipo, dados),
  });
  const raizDaBase = document.querySelector('#base');
  const som = criarSom();
  const menu = criarMenu({ cena });
  const base = criarBase({
    raiz: raizDaBase, aoCriar, aoEntrar, aoPronto, aoSair, graficos,
    aoMissao: (id) => rede.enviar('missao', { id }),
    aoGraficos(novos) {
      graficos = novos;
      salvarGraficos(novos);
      cena.qualidade(novos.nivel, novos);
    },
    volume: som.volume,
    aoFundo(vista) {
      menu.mostrar(vista);
      if (!vista && !expedicao) renderer.clear();
    },
    aoGirar: menu.girar,
    aoAparencia(nova) {
      salvarAparencia(nova);
      menu.vestir(nova);
      if (sala) rede.enviar('aparencia', { aparencia: nova });
    },
  });
  const rede = criarRede({ aoMensagem, aoStatus });
  const raizDoHud = document.querySelector('#hud');
  raizDoHud.hidden = true;

  let nome = lerNome();
  let codigo = lerCodigo(location.hash) || rede.lugar();
  let meuId = null;
  let temSala = false; // entrou, ou recarregou a página de uma sala em que estava
  let sala = null;
  let status = 'conectando';
  // O pronto saiu, mas a sala ainda não confirmou: até lá, ela me mostrar sem ele não é perda.
  let prontoNoAr = false;
  /** @type {null | {partidaId:string, jogador:ReturnType<typeof criarJogador>,
   *   entidades:ReturnType<typeof criarEntidades>, mundo:object|null, eventos:object[],
   *   decolouSeg:number|null, realinhar:boolean, visao:Visao|null, fim:null|{resultado:Resultado, restaSeg:number}}} */
  let expedicao = null;
  let cenaPronta = false;

  function lerNome() {
    try {
      return localStorage.getItem(CHAVE_DO_NOME) ?? '';
    } catch {
      return '';
    }
  }

  // Telas

  function mostrarBase() {
    const eu = sala?.jogadores.find(({ id }) => id === meuId);
    if (eu) menu.vestir(lerAparencia(), eu.cor);
    if (sala) base.mostrar('base', { meuId, jogadores: sala.jogadores, codigo, missoes: sala.missoes });
  }

  function mensagem(texto, botao, aoClicar) {
    base.mostrar('mensagem', { texto, botao, aoClicar });
  }

  function guardarNome(novo) {
    som.iniciar();
    nome = novo;
    try {
      localStorage.setItem(CHAVE_DO_NOME, nome);
    } catch {
      // Sem armazenamento, a pessoa digita o nome de novo na próxima vez.
    }
  }

  function aoCriar(novo) {
    guardarNome(novo);
    codigo = '';
    mensagem('Criando a sala');
    rede.enviar('criar', { nome, aparencia: lerAparencia() });
  }

  function tentarEntrar() {
    mensagem('Entrando');
    rede.enviar('entrar', { nome, codigo, aparencia: lerAparencia() });
  }

  function aoEntrar(novo, novoCodigo) {
    guardarNome(novo);
    codigo = novoCodigo;
    tentarEntrar();
  }

  function aoSair() {
    rede.enviar('sair');
    history.replaceState(null, '', location.pathname + location.search);
    location.reload();
  }

  /** De volta à tela inicial, com o motivo ao lado do código. */
  function recusar(motivo) {
    encerrar();
    const estavaNaSala = temSala;
    temSala = false;
    meuId = null;
    sala = null;
    prontoNoAr = false;
    const qual = codigo && mostrarCodigo(codigo);
    const textos = {
      codigo: estavaNaSala
        ? `A sala ${qual} não existe mais. Crie outra ou peça um código novo.`
        : `Não existe sala com o código ${qual}. Confira com quem chamou você.`,
      cheia: `A sala ${qual} já tem ${CONFIG.maxJogadores} pessoas.`,
      'em-andamento': `O grupo da sala ${qual} já está no vale. Entre quando a expedição terminar.`,
      'sem-salas': 'Todas as salas estão ocupadas agora. Tente de novo em alguns minutos.',
      espera: 'Foram tentativas demais em pouco tempo. Espere alguns minutos e tente de novo.',
    };
    // Sem a sala, a expedição paga não volta: os extras viram pontos de novo.
    const perfil = lerPerfil();
    const devolver = estavaNaSala && motivo === 'codigo' && perfil.emExpedicao?.custo > 0;
    if (devolver) salvarPerfil(cancelarExpedicao(perfil));
    if (estavaNaSala && motivo === 'codigo') {
      codigo = '';
      history.replaceState(null, '', location.pathname + location.search);
    }
    base.mostrar('entrada', {
      nome, codigo, erro: textos[motivo] + (devolver ? ' Os extras que você comprou voltaram como pontos.' : ''),
    });
  }

  function aoPronto(extras, arma) {
    som.iniciar();
    const inicio = iniciarExpedicao(lerPerfil(), extras, arma);
    if (!inicio) {
      // Os pontos mudaram, por exemplo em outra aba. A base relê o perfil.
      base.esconder();
      mostrarBase();
      return;
    }
    salvarPerfil(inicio.perfil);
    prontoNoAr = true;
    rede.enviar('pronto', { equipamento: inicio.equipamento });
  }

  // Expedição

  function comecar(partidaId) {
    if (expedicao?.partidaId === partidaId) {
      // Voltou de uma queda da conexão: continua de onde o servidor guardou.
      expedicao.realinhar = true;
      return;
    }
    encerrar();
    prontoNoAr = false;
    base.esconder();
    hud.reiniciar();
    raizDoHud.hidden = false;
    raizDoHud.style.opacity = 1;
    cena.cortar();
    expedicao = {
      partidaId,
      jogador: criarJogador({ camera, elemento, enviar: rede.enviar }),
      entidades: criarEntidades({ scene }),
      mundo: null, eventos: [], realinhar: false, visao: null, fim: null, decolouSeg: null,
    };
    som.musica(false);
    hud.aviso('Clique na tela para controlar. Esc solta o mouse.');
  }

  function encerrar() {
    if (!expedicao) return;
    const { jogador, entidades } = expedicao;
    expedicao = null;
    jogador.destruir();
    entidades.destruir();
    som.silenciar();
    som.musica(true);
    raizDoHud.hidden = true;
    renderer.clear();
  }

  function mostrarResumo(resultado) {
    encerrar();
    base.mostrar('resumo', { meuId, resultado });
    mostrarBase(); // só entra quando a pessoa sair do resumo
  }

  /** @param {Resultado} resultado */
  function terminar(resultado) {
    salvarPerfil(aplicarResultado(lerPerfil(), resultado, meuId));
    prontoNoAr = false;
    if (expedicao?.visao) expedicao.fim = { resultado, restaSeg: DESPEDIDA_SEG[resultado.motivo] };
    else mostrarResumo(resultado);
  }

  /** O servidor não conhece mais a expedição: os extras pagos voltam como pontos. */
  function perderExpedicao() {
    const perfil = lerPerfil();
    if (perfil.emExpedicao) salvarPerfil(cancelarExpedicao(perfil));
    if (!expedicao) return false;
    encerrar();
    mensagem('A expedição se perdeu com o servidor. Os extras que você comprou voltaram como pontos.', 'Voltar à base', mostrarBase);
    return true;
  }

  // Rede

  function aoStatus(novo, motivo) {
    status = novo;
    if (novo === 'recusado' && motivo === 'substituida') {
      encerrar();
      som.musica(false); // na outra aba ela já toca
      mensagem('O jogo foi aberto em outra aba, e o seu lugar agora é lá.');
    } else if (novo === 'reconectando' && !expedicao && meuId && !raizDaBase.querySelector('.tela-resumo')) {
      mensagem('Sem conexão com o servidor. Tentando de novo a cada 2 segundos.');
    }
  }

  function aoSala(msg) {
    sala = msg;
    if (msg.fase === 'expedicao') return; // comecou vem logo atrás
    const eu = msg.jogadores.find(({ id }) => id === meuId);
    if (eu?.pronto) prontoNoAr = false;
    else if (!prontoNoAr && !expedicao?.fim && perderExpedicao()) return;
    if (!expedicao) mostrarBase();
  }

  function aoMensagem(msg) {
    switch (msg.tipo) {
      case 'bemvindo':
        meuId = msg.id;
        temSala = true;
        // Fica no endereço: recarregar não pede de novo, e o link copiado já serve aos amigos.
        codigo = msg.codigo;
        history.replaceState(null, '', `#${new URLSearchParams({ sala: codigo })}`);
        if (prontoNoAr) base.esconder(); // o pronto se perdeu no caminho
        prontoNoAr = false;
        break;
      case 'recusado':
        recusar(msg.motivo);
        break;
      case 'sala':
        aoSala(msg);
        break;
      case 'comecou':
        comecar(msg.partidaId);
        break;
      case 'mundo':
        if (expedicao) expedicao.mundo = msg;
        break;
      case 'evento':
        if (!expedicao) break;
        expedicao.eventos.push(msg);
        if (expedicao.eventos.length > EVENTOS_GUARDADOS) expedicao.eventos.shift();
        break;
      case 'estado': {
        if (!expedicao?.realinhar) break;
        expedicao.realinhar = false;
        const eu = msg.jogadores.find(({ id }) => id === meuId);
        if (eu) expedicao.jogador.corrigir(eu.x, eu.z);
        break;
      }
      case 'corrigir':
        expedicao?.jogador.corrigir(msg.x, msg.z);
        break;
      case 'fim': {
        const { tipo, ...resultado } = msg;
        terminar(resultado);
        break;
      }
    }
  }

  // Quadro

  function andar(dt, agora) {
    const { jogador, entidades, mundo, fim } = expedicao;
    const estado = rede.estadoEm(agora) ?? expedicao.visao?.estado;
    const noServidor = estado?.jogadores.find(({ id }) => id === meuId);
    if (!mundo || !noServidor) return;

    /** @type {Visao} */
    const visao = {
      meuId, estado, mundo, eventos: expedicao.eventos.splice(0), eu: noServidor,
      camera: verDaCamera(), distMaquina: Infinity, naveSubiu: 0,
    };
    if (visao.eventos.some((e) => e.nome === 'decolou')) expedicao.decolouSeg = 0;
    if (expedicao.decolouSeg !== null) {
      expedicao.decolouSeg += dt;
      visao.naveSubiu = (ACELERACAO_DA_NAVE / 2) * expedicao.decolouSeg ** 2;
    }
    // A câmera anda primeiro: todo o resto é desenhado e ouvido a partir dela.
    jogador.atualizar(dt, visao);
    visao.camera = verDaCamera();
    visao.inventario = jogador.inventarioAberto();
    visao.passos = jogador.passos();
    Object.assign(visao, jogador.maos());
    if (noServidor.estado === 'ativo' || noServidor.estado === 'caido') {
      visao.eu = { ...noServidor, ...jogador.posicao() };
    } else if (noServidor.estado === 'extraido') {
      visao.eu = { ...noServidor, naNave: true }; // quem esperava na rampa também sobe
    }
    const ouvido = noServidor.estado === 'morto' ? visao.camera : visao.eu;
    visao.distMaquina = Math.hypot(estado.maquina.x - ouvido.x, estado.maquina.z - ouvido.z);
    expedicao.visao = visao;

    cena.atualizar(dt, visao);
    entidades.atualizar(dt, visao);
    som.atualizar(dt, visao);
    hud.conexao(status, rede.atrasoMs());
    hud.atualizar(dt, visao);
    raizDoHud.style.opacity = Math.max(0, 1 - quantoEngoliu(estado) * 6); // no fim, só o buraco negro
    cena.desenhar(dt);

    if (fim) {
      fim.restaSeg -= dt;
      if (fim.restaSeg <= 0) mostrarResumo(fim.resultado);
    }
  }

  repetir((dt, agora) => {
    if (expedicao) andar(dt, agora);
    else if (cenaPronta) menu.quadro(dt); // só desenha com o menu aberto: as outras telas cobrem tudo
  });

  iniciarNoGesto(globalThis, () => som.iniciar());
  som.musica(true); // no menu e na base; comecar() a cala e encerrar() a traz de volta

  if (DEPURAR) {
    const camada = (i) => () => ({ cmd: 'camada', arg: { id: meuId, camada: CONFIG.camadas[i].nome } });
    const atalhos = {
      Digit1: camada(0),
      Digit2: camada(1),
      Digit3: camada(2),
      Digit4: () => ({ cmd: 'ar', arg: { id: meuId } }),
      Digit5: () => ({ cmd: 'maquina', arg: { id: meuId } }),
      Digit6: () => ({ cmd: 'motor' }),
      Digit7: () => ({ cmd: 'mare', arg: { faltaSeg: 15 } }),
    };
    addEventListener('keydown', (e) => {
      if (expedicao && !e.repeat && atalhos[e.code]) rede.enviar('depurar', atalhos[e.code]());
    });
    globalThis.horizonte = { renderer, scene, camera, cena, menu, som, rede, visao: () => expedicao?.visao ?? null };
  }

  // Recarregar a página volta ao mesmo lugar: rede.js guardou o token desta aba.
  if (codigo && codigo === rede.lugar() && nome) {
    temSala = true;
    tentarEntrar();
  } else base.mostrar('entrada', { nome, codigo });

  // Compila os materiais sem travar os botões; o vale aparece atrás do menu quando estiver pronto.
  cena.compilar().then(() => {
    cenaPronta = true;
    requestAnimationFrame(() => document.querySelector('#cena').classList.add('pronta'));
  });

  // Colar outro convite nesta mesma aba não recarrega a página sozinho.
  addEventListener('hashchange', () => {
    const novo = lerCodigo(location.hash);
    if (novo && novo !== codigo) location.reload();
  });
}

/** As câmeras da seção 11 da TECH-SPEC. dx é medido da trilha; rotY π olha para o Fundo. */
function fotografar(qual, minuto) {
  const { nucleo } = CONFIG;
  const CAMERAS = {
    F1: { z: 50, dx: 2, rotX: -0.13 },
    F2: { z: 125, rotX: -0.03 },
    F3: { z: 220, rotX: 0.02 },
    F4: { z: 285, x: 9, rotX: -0.05 },
    F5: { z: 450, dx: -8, rotX: 0.03, olhar: nucleo },
    F6: { z: 220, rotX: -0.01, maquina: { x: centroDaTrilha(245) + 1, z: 245, rotY: 0.5, estado: 'escutar' } },
    F7: { z: 220, rotX: -0.12, perto: true },
  };
  const { z, dx = 0, x = centroDaTrilha(z) + dx, rotX, olhar, maquina, perto } = CAMERAS[qual] ?? CAMERAS.F1;
  const rotY = olhar ? Math.atan2(x - olhar.x, z - olhar.z) : Math.PI;
  camera.rotation.order = 'YXZ';
  camera.position.set(x, altura(z) + 1.65, z);
  camera.rotation.set(rotX, rotY, 0);

  const camada = CONFIG.camadas.findLast(({ zMin }) => z >= zMin);
  const eu = {
    id: 'foto', nome: '', cor: 0, x, z, rotY, rotX, postura: 'pe', camada: camada.nome,
    ritmo: camada.ritmo, fator: 1, ar: 100, estado: 'ativo', restaSeg: 0, mochila: [], espacos: 0,
    municao: 0, reserva: 0, recarregaSeg: null, iscas: 0, nucleo: false, noGuincho: false, alvo: null, progresso: 0,
  };
  const visao = {
    meuId: eu.id, eu, eventos: [], camera: verDaCamera(),
    mundo: {
      versao: 1, itens: [], capsulas: [], recargasDaNave: 0,
      corpos: perto ? [{ id: 'c', tipo: 'sifao', x: x - 2.2, z: z + 4.2, rotY: 1, em: -99 }, { id: 'm', tipo: 'maquina', x: x + 3, z: z + 13, rotY: 2.2, em: -99 }] : [],
    },
    distMaquina: maquina ? Math.hypot(maquina.x - x, maquina.z - z) : CONFIG.vale.zMax,
    estado: {
      seq: 0, tSeg: 0, planetaMin: minuto, ritmo: 1, motorRestaSeg: null, jogadores: [eu], iscas: [],
      sifoes: perto ? [{ id: 's', x: x - 0.9, z: z + 3.1, rotY: 0.75, estado: 'vagar' }, { id: 't', x: x + 1.4, z: z + 3.4, rotY: -0.4, estado: 'sugar' }] : [],
      maquina: maquina ?? { x: 0, z: 0, rotY: 0, estado: 'vagar' },
      guincho: { pos: 0, operador: null, passageiros: [], destino: null },
      nucleo: { x: nucleo.x, z: nucleo.z, ativo: false, portador: null },
    },
  };
  const entidades = criarEntidades({ scene });
  // A luz e a neblina chegam ao lugar aos poucos: adianta 3 s antes da primeira imagem.
  for (let i = 0; i < 30; i++) {
    cena.atualizar(0.1, visao);
    entidades.atualizar(0.1, visao);
  }
  // A imagem é parada: desenha só até o antisserrilhado juntar os quadros, e de novo se a janela mudar.
  const desenhar = () => {
    cena.cortar();
    for (let i = 0; i < 40; i++) cena.desenhar(1 / 60);
  };
  addEventListener('resize', desenhar);
  desenhar();
  requestAnimationFrame(() => {
    document.documentElement.dataset.foto = 'pronta'; // para as capturas
  });
  if (DEPURAR) globalThis.horizonte = { renderer, scene, camera, cena, visao: () => visao };
}
