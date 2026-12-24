// Jogadores simulados: jogam partida.js direto, sem rede, para medir o equilíbrio. Não medem diversão.
//
//   node ferramentas/robos.js <nome> [--partidas 200] [--seg 45] [--so Juntos/4,Mata/2] [--arma matraca] [--trocar caminho=valor]
//   node ferramentas/robos.js <nome> --tabela
//
// Um processo só, em lotes: cada chamada joga por `--seg` segundos, grava em registros/robos/<nome>.jsonl
// e para; a próxima continua dali. --trocar experimenta um número da configuração sem editar o arquivo.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../shared/config.js';
import { linhaLivre } from '../server/batedor.js';
import { porOndeIr } from '../server/rumo.js';
import { CABANAS } from '../shared/cabanas.js';
import { velocidadeDaPuxada } from '../shared/puxada.js';

export const ESTRATEGIAS = ['Juntos', 'Guincho', 'Mata'];

const DT = 1 / CONFIG.tickHz;
const PENSAR_A_CADA = 5; // passos: 4 decisões por segundo, com o estado de até 250 ms atrás
const LIMITE_SEG = 60 * 60;

// O que uma pessoa percebe. A máquina se ouve a 60 m, mas só se sabe onde está mais perto.
const VE = { sucata: 20, cristal: 32, capsula: 20, municao: 18, maquina: 38, sifao: 22 };
const ERRO_A_CADA_SEG = 75; // em média, por robô
const HESITA_SEG = 3;
const OLHA_A_CADA_SEG = 25; // gente para, olha em volta e escuta: de 2 a 5 s, uns 14% do tempo
const OLHA_SEG = [2, 5];
const REACAO_SEG = 0.6; // entre perceber o perigo e agir
const ERRO_DE_MIRA = 0.05; // rad, desvio de cada tiro da cintura
const RAJADA_SEG = 0.5; // quanto se segura o botão da automática
const ERRO_MIRANDO = 0.025;
const DESVIO_NA_DESCIDA = 13; // m da trilha até onde vale buscar um item no caminho

const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Um grupo de robôs numa partida. `mente` guarda o que cada um sabe e pretende. */
export function criarGrupo({ partida, ids, estrategia, sorteio, terreno }) {
  const { centroDaTrilha, resolverColisao } = terreno;
  const { nave: NAVE, nucleo: NUCLEO, guincho: GUINCHO, velocidade: VEL } = CONFIG;
  const FUNDO = CONFIG.camadas[2].zMin;
  const MATA = CONFIG.camadas[1].zMin;
  const mentes = new Map(ids.map((id, i) => [id, {
    id, i, operador: estrategia === 'Guincho' && i === 0, fase: 'desce', segurando: false,
    hesitaAte: 0, correAte: 0, alertaEm: null, atiraEm: 0, iscaEm: -99, parado: { x: 0, z: 0, em: 0 }, contorna: 0, contornaAte: 0,
    pontoDaBusca: 0, esperaDesde: null, x: 0, z: 0, arMinimo: 100, desistiu: new Map(),
  }]));
  let agora = 0;
  let mundo = partida.mundo();
  let e = partida.estado();

  const vivo = (j) => j.estado === 'ativo' || j.estado === 'caido';
  const outros = (j) => e.jogadores.filter((o) => o.id !== j.id && vivo(o));
  const planetaQueFalta = () => CONFIG.mareMin - e.planetaMin;
  const FOLGA = CONFIG.mareMin / 60; // as folgas do plano foram escritas para uma Maré de 60 minutos
  const [, { ritmo: RITMO_MATA }, { ritmo: RITMO_FUNDO }] = CONFIG.camadas;
  const ritmoComNucleo = () => Math.max(CONFIG.nucleo.ritmoMinimo, RITMO_MATA);

  /** Minutos do planeta para levar o Núcleo de `z` à nave, a pé, contando o motor. */
  function custoDaVolta(z) {
    const v = VEL.nucleo * 60;
    const noFundo = (Math.max(0, z - FUNDO) / v) * RITMO_FUNDO;
    const resto = ((Math.min(z, FUNDO) - NAVE.z) / v) * ritmoComNucleo();
    return noFundo + resto + ritmoComNucleo() * 0.6 + 2 * FOLGA;
  }

  /** Vai por perto da trilha quando é longe e direto quando é perto. */
  function rumoA(m, alvo) {
    const dz = alvo.z - m.z;
    if (Math.abs(dz) <= 9) return alvo;
    const z = m.z + Math.sign(dz) * 5;
    const lado = ((m.i % 2) * 2 - 1) * (0.5 + (m.i >> 1) * 0.7);
    return { x: centroDaTrilha(z) + lado, z };
  }

  function segurar(m, sim) {
    if (m.segurando === sim && sim) partida.interagir(m.id, true); // depois de concluir, precisa apertar de novo
    else if (m.segurando !== sim) partida.interagir(m.id, sim);
    m.segurando = sim;
  }

  const parar = (m) => { m.destino = null; };
  function ir(m, alvo, postura = 'pe') {
    m.destino = porOndeIr(m, rumoA(m, alvo));
    m.postura = postura;
  }

  /** Vai até perto e segura E. Devolve true enquanto age. */
  function usar(m, j, lugar, tipo, perto = 1.6) {
    if (distancia(m, lugar) > perto) {
      segurar(m, false);
      ir(m, lugar);
      return false;
    }
    parar(m);
    segurar(m, j.alvo?.tipo === tipo);
    return true;
  }

  // Perigo

  function fugirDaMaquina(m, j) {
    const q = e.maquina;
    const d = distancia(m, q);
    if (q.estado === 'atordoada' || q.estado === 'morta' || d > VE.maquina) {
      m.alertaEm = null;
      return false;
    }
    const caca = q.estado === 'cacar' || q.estado === 'investigar';
    const incomoda = caca ? d < 26 : d < 15;
    if (!incomoda) {
      m.alertaEm = null;
      return false;
    }
    m.alertaEm ??= agora + REACAO_SEG * (0.6 + sorteio() * 0.8);
    if (agora < m.alertaEm) return false;
    segurar(m, false);

    const paraEla = Math.atan2(-(q.x - m.x), -(q.z - m.z));
    const temIsca = e.iscas.length > 0;
    if (caca && !j.nucleo && !temIsca && j.iscas > 0 && agora - m.iscaEm > 6 && d > 5) {
      // Para o lado de lá da máquina ou para a margem, longe do grupo.
      m.iscaEm = agora;
      const lado = m.x > 0 ? 1 : -1;
      partida.lancarIsca(m.id, { rotY: paraEla + lado * (0.9 + sorteio() * 0.5), rotX: 0.35 });
    } else if (q.estado === 'cacar' && d < 22 && !j.nucleo && j.municao + j.reserva > 0) atirarEm(m, j, q, 1.5, d);

    // Afasta-se de lado, agachado; com ela em cima, corre um pouco antes de calar.
    const fx = (m.x - q.x) / (d || 1);
    const fz = (m.z - q.z) / (d || 1);
    const margem = Math.abs(m.x) > 20 ? -Math.sign(m.x) : Math.sign(fx) || 1;
    const alvo = { x: Math.max(-28, Math.min(28, m.x + fx * 4 + margem * 3)), z: Math.max(2, Math.min(557, m.z + fz * 4)) };
    m.destino = alvo;
    m.postura = caca && d < 7 && !temIsca && !j.nucleo ? 'correndo' : 'agachado';
    if (!caca && d > 9) {
      // Vagando ou escutando por perto: espera quieto que ela passe, mas não para sempre.
      m.quietoDesde ??= agora;
      if (agora - m.quietoDesde > 14) return false;
      parar(m);
    } else m.quietoDesde = null;
    return true;
  }

  /** O sifão se mata com dois tiros, de longe. Sem munição, ou com o Núcleo, se foge dele. */
  function cuidarDoSifao(m, j) {
    const sifao = e.sifoes.filter((s) => s.estado !== 'saciado').sort((a, b) => distancia(m, a) - distancia(m, b))[0];
    const d = sifao ? distancia(m, sifao) : Infinity;
    const vem = d < 14 && (sifao.estado === 'seguir' || sifao.estado === 'sugar' || sifao.estado === 'ferido');
    if (!vem || d > VE.sifao) {
      m.viuSifaoEm = null;
      return false;
    }
    m.viuSifaoEm ??= agora + REACAO_SEG * (0.8 + sorteio() * 1.2);
    if (agora < m.viuSifaoEm) return false;
    const maquinaPerto = distancia(e.maquina, m) < 45 && e.maquina.estado !== 'morta';
    if (!j.nucleo && j.municao + j.reserva > 0 && (!maquinaPerto || d < 4)) {
      segurar(m, false);
      parar(m);
      atirarEm(m, j, sifao, CONFIG.sifao.centro, d);
      return true;
    }
    if (j.nucleo || d > 5) return false; // segue o caminho
    segurar(m, false);
    ir(m, m.fase === 'volta' ? NAVE : { x: 0, z: Math.min(557, m.z + 12) }, 'correndo');
    return true;
  }

  /** Denunciado e com um teto por perto, espera embaixo dele até o alarme calar e um pouco mais. */
  function esconder(m, j) {
    if (e.batedores.some((b) => b.quem === m.id)) m.escondeAte = agora + 4;
    if (!(agora < m.escondeAte) || j.nucleo) return false;
    const c = CABANAS.reduce((a, b) => (distancia(m, b) < distancia(m, a) ? b : a));
    if (distancia(m, c) > 18) return false;
    segurar(m, false);
    if (distancia(m, c) < 0.8) parar(m);
    else ir(m, c, 'correndo');
    return true;
  }

  /** A sirene que voa: ao alcance da arma se derruba, senão se segue o caminho. */
  function cuidarDoBatedor(m, j) {
    if (j.nucleo || j.municao + j.reserva === 0) return false;
    const b = e.batedores.filter((v) => v.estado === 'avisar').sort((p, q) => distancia(m, p) - distancia(m, q))[0];
    const d = b ? distancia(m, b) : Infinity;
    if (d > Math.min(34, CONFIG.armas[j.arma].alcance - 4) || !linhaLivre({ x: m.x, y: terreno.altura(m.z) + 1.65, z: m.z }, b)) {
      m.viuBatedorEm = null;
      return false;
    }
    m.viuBatedorEm ??= agora + REACAO_SEG * (1 + sorteio() * 1.5);
    if (agora < m.viuBatedorEm) return false;
    segurar(m, false);
    parar(m);
    atirarEm(m, j, b, b.y - terreno.altura(b.z), d);
    return true;
  }

  function atirarEm(m, j, alvo, centro, d) {
    if (j.armaGuardada) partida.guardarArma(m.id, false);
    if (agora < m.atiraEm || j.recarregaSeg !== null) return;
    if (j.municao === 0) {
      partida.recarregar(m.id);
      return;
    }
    const arma = CONFIG.armas[j.arma];
    m.atiraEm = agora + (arma.automatica ? RAJADA_SEG : arma.cadenciaSeg) + 0.1 + sorteio() * 0.35;
    // De longe e com tempo, a pessoa mira; em cima dela, atira da cintura.
    const mira = d > 5;
    partida.mirar(m.id, mira);
    const erro = () => (sorteio() + sorteio() - 1) * (mira ? ERRO_MIRANDO : ERRO_DE_MIRA) * 2;
    const sobe = Math.atan2(terreno.altura(alvo.z) + centro - terreno.altura(m.z) - 1.65, d);
    const olhar = { rotY: Math.atan2(-(alvo.x - m.x), -(alvo.z - m.z)) + erro(), rotX: sobe + erro() };
    partida.atirar(m.id, olhar);
    if (!arma.automatica) partida.mirar(m.id, false);
    else {
      // Segura o botão e o olhar por um instante: cada bala vai para onde ele estiver.
      partida.gatilho(m.id, true);
      m.rajada = { ate: agora + RAJADA_SEG, olhar };
    }
  }

  // Ajudas

  function socorrer(m, j) {
    if (j.nucleo) return false;
    let melhor = null;
    for (const o of e.jogadores) {
      if (o.estado !== 'caido' || o.id === m.id) continue;
      const d = distancia(m, o);
      if (d / VEL.andar + CONFIG.caido.socorroSeg > o.restaSeg - 1) continue;
      const maisPerto = e.jogadores.some((k) => k.id !== m.id && k.estado === 'ativo' && !k.nucleo && !k.noGuincho && distancia(k, o) < d - 0.5);
      if (maisPerto) continue;
      if (distancia(e.maquina, o) < 8 && !['atordoada', 'morta'].includes(e.maquina.estado)) continue;
      if (!melhor || d < distancia(m, melhor)) melhor = o;
    }
    if (!melhor) return false;
    usar(m, j, melhor, 'socorrer');
    return true;
  }

  function cuidarDoAr(m, j) {
    if (j.alvo?.tipo === 'dividir' && j.ar > 45) {
      parar(m);
      segurar(m, true);
      return true;
    }
    if (j.ar > 68) return false;
    if (j.mochila.includes('capsula')) {
      partida.usarCapsula(m.id);
      return false;
    }
    const c = maisPerto(m, mundo.capsulas, j.ar < 30 ? 30 : VE.capsula);
    if (!c) return false;
    usar(m, j, c, 'capsula');
    return true;
  }

  /** Balas à vista: quanto menos sobra, mais longe se vai por elas. */
  function cuidarDaMunicao(m, j) {
    if (j.nucleo) return false;
    const { municao, porPonto } = CONFIG.armas[j.arma];
    const falta = j.municao + j.reserva < municao * 0.6;
    const b = maisPerto(m, mundo.municoes, falta ? VE.municao : 8, (p) => !e.jogadores.some((o) => o.id !== m.id && o.estado === 'ativo' && o.reserva + porPonto < j.reserva && distancia(o, p) < 12));
    if (!b) return false;
    if (m.balas !== b.id) Object.assign(m, { balas: b.id, balasDesde: agora });
    if (agora - m.balasDesde > 20) m.desistiu.set(b.id, agora + 60);
    usar(m, j, b, 'municao');
    return true;
  }

  function maisPerto(m, lista, ate, serve = () => true) {
    let melhor = null;
    let menor = ate;
    for (const i of lista) {
      const d = distancia(m, i);
      if (d < menor && !(m.desistiu.get(i.id) > agora) && serve(i)) {
        melhor = i;
        menor = d;
      }
    }
    return melhor;
  }

  /** Pega o que vê a até `ate` m, se nenhum amigo está mais perto. */
  function coletar(m, j, ate, serve) {
    if (j.nucleo || j.mochila.length >= j.espacos) return false;
    const item = maisPerto(m, mundo.itens, ate, (i) => distancia(m, i) <= VE[i.tipo] && (!serve || serve(i))
      && !e.jogadores.some((o) => o.id !== m.id && o.estado === 'ativo' && !o.nucleo && distancia(o, i) < distancia(m, i) - 1));
    if (!item) {
      m.item = null;
      return false;
    }
    if (m.item !== item.id) Object.assign(m, { item: item.id, itemDesde: agora });
    if (agora - m.itemDesde > 25) m.desistiu.set(item.id, agora + 60);
    usar(m, j, item, 'coletar');
    return true;
  }

  // Estratégias

  function esperarGrupo(m, folga) {
    // Quem vai à frente espera o mais atrasado, sem parar para sempre.
    const sentido = m.fase === 'volta' ? -1 : 1;
    const atras = e.jogadores.some((o) => o.id !== m.id && o.estado === 'ativo' && !o.noGuincho && !mentes.get(o.id).operador
      && mentes.get(o.id).fase === m.fase && (m.z - o.z) * sentido > folga && (m.z - o.z) * sentido < 80);
    if (!atras) {
      m.esperaDesde = null;
      return false;
    }
    m.esperaDesde ??= agora;
    if (agora - m.esperaDesde > 20) return false;
    parar(m);
    return true;
  }

  function naNave(m, j) {
    const vivos = e.jogadores.filter((o) => o.estado === 'ativo');
    const faltam = vivos.filter((o) => distancia(o, NAVE) > NAVE.raio + 3 && !o.naNave);
    const desespero = planetaQueFalta() < e.ritmo * 1.2 + 1.5 * FOLGA || j.ar < 6;
    if (distancia(m, NAVE) > 2.2 && !(e.motorRestaSeg !== null && distancia(m, NAVE) < NAVE.raio + 1)) {
      segurar(m, false);
      ir(m, NAVE);
      return;
    }
    parar(m);
    if (e.motorRestaSeg !== null) segurar(m, j.alvo?.tipo === 'embarcar');
    else if (j.alvo?.tipo === 'recarregar' && (j.ar < 40 || faltam.length === 0)) segurar(m, true);
    else if (faltam.length === 0 || desespero) segurar(m, j.alvo?.tipo === 'alavanca');
    else segurar(m, false);
  }

  function noFundo(m, j) {
    const nucleoAqui = e.nucleo;
    if (nucleoAqui.ativo) {
      const comAlguem = nucleoAqui.portador !== null;
      if (!comAlguem && !j.nucleo && planetaQueFalta() > custoDaVolta(nucleoAqui.z) - 3 * FOLGA) {
        const eu = distancia(m, nucleoAqui);
        const amigo = e.jogadores.some((o) => o.id !== m.id && o.estado === 'ativo' && distancia(o, nucleoAqui) < eu - 0.3);
        if (!amigo) {
          usar(m, j, nucleoAqui, 'pegarNucleo');
          return;
        }
      }
      if (comAlguem || planetaQueFalta() <= custoDaVolta(nucleoAqui.z) - 3 * FOLGA) m.fase = 'volta';
    } else if (planetaQueFalta() < custoDaVolta(NUCLEO.z) + 2 * FOLGA) {
      m.fase = 'volta'; // não dá mais tempo de tirar e voltar com ele
      return;
    }
    const trabalhando = e.jogadores.some((o) => o.id !== m.id && o.estado === 'ativo' && o.alvo?.tipo === 'tirarNucleo' && o.progresso > 0);
    if (trabalhando || nucleoAqui.ativo) {
      segurar(m, false);
      if (!coletar(m, j, 24)) ir(m, { x: NUCLEO.x + (m.i - 1.5) * 1.5, z: NUCLEO.z - 4 });
      return;
    }
    if (m.z < NUCLEO.z - 14 && coletar(m, j, DESVIO_NA_DESCIDA + 5)) return;
    usar(m, j, NUCLEO, 'tirarNucleo');
  }

  function descerJuntos(m, j) {
    if (m.z > NUCLEO.z - 60) {
      noFundo(m, j);
      return;
    }
    if (planetaQueFalta() < custoDaVolta(NUCLEO.z) + ((NUCLEO.z - Math.max(FUNDO, m.z)) / VEL.andar / 60) * RITMO_FUNDO + 2 * FOLGA) {
      m.fase = 'volta';
      return;
    }
    if (coletar(m, j, DESVIO_NA_DESCIDA)) return;
    segurar(m, false);
    if (!esperarGrupo(m, 12)) ir(m, { x: 0, z: NUCLEO.z });
  }

  function voltar(m, j) {
    if (m.z < NAVE.z + 14) {
      naNave(m, j);
      return;
    }
    segurar(m, false);
    // O Núcleo caído no caminho volta a ser objetivo de quem passa.
    if (e.nucleo.ativo && e.nucleo.portador === null && distancia(m, e.nucleo) < 40 && planetaQueFalta() > custoDaVolta(e.nucleo.z) - 3 * FOLGA) {
      usar(m, j, e.nucleo, 'pegarNucleo');
      return;
    }
    const pressa = planetaQueFalta() < ((m.z - NAVE.z) / VEL.andar / 60) * e.ritmo + 5 * FOLGA || j.ar < 12;
    if (!pressa && coletar(m, j, 9)) return;
    const portador = e.jogadores.find((o) => o.nucleo);
    if (portador && !j.nucleo && !pressa && portador.z - m.z > 14) {
      parar(m);
      return;
    }
    ir(m, NAVE, pressa && !j.nucleo ? 'correndo' : 'pe');
  }

  const topo = { x: GUINCHO.x, z: GUINCHO.zCima };
  const base = { x: GUINCHO.x, z: GUINCHO.zBaixo };
  const alavanca = { x: GUINCHO.x - 1.9, z: GUINCHO.zCima }; // ao lado da cabine, e não dentro dela

  function operar(m, j) {
    const outrosVivos = outros(j);
    const embaixo = outrosVivos.filter((o) => o.z > 380 || o.noGuincho);
    const emCima = outrosVivos.filter((o) => o.z <= 380 && !o.noGuincho);
    if (e.guincho.passageiros.length > 0) m.levou = true;
    if ((m.levou && embaixo.length === 0) || outrosVivos.length === 0) {
      m.fase = 'volta';
      return;
    }
    if (planetaQueFalta() < 6 * FOLGA || (j.ar < 14 && e.guincho.passageiros.length === 0)) {
      m.fase = 'volta';
      return;
    }
    // Isca longe da casa de máquinas, antes de fazer barulho.
    const q = e.maquina;
    if (distancia(q, topo) < 42 && e.iscas.length === 0 && j.iscas > 0 && e.guincho.passageiros.length > 0 && agora - m.iscaEm > 8 && distancia(m, q) > 6) {
      m.iscaEm = agora;
      partida.lancarIsca(m.id, { rotY: Math.atan2(-(-22 - m.x), -(m.z - 18 - m.z)), rotX: 0.35 });
    }
    if (distancia(m, alavanca) > 0.4) {
      segurar(m, false);
      if (!(e.guincho.passageiros.length === 0 && embaixo.length === 0 && coletar(m, j, DESVIO_NA_DESCIDA))) ir(m, alavanca);
      return;
    }
    parar(m);
    const prontos = (lista, lugar) => lista.length > 0 && lista.filter((o) => o.estado === 'ativo').every((o) => distancia(o, lugar) <= GUINCHO.raio);
    const andando = e.guincho.passageiros.length > 0 || (e.guincho.pos > 0 && e.guincho.pos < 1);
    const algumEsperando = embaixo.some((o) => o.estado === 'ativo' && !o.noGuincho && distancia(o, base) <= GUINCHO.raio);
    segurar(m, j.alvo?.tipo === 'guincho' && (andando || (!m.levou ? prontos(emCima, topo) : prontos(embaixo, base) || (algumEsperando && planetaQueFalta() < 18 * FOLGA))));
  }

  function descerPeloGuincho(m, j) {
    if (j.noGuincho) {
      parar(m);
      return;
    }
    if (m.z > 400) {
      noFundo(m, j);
      return;
    }
    const operador = e.jogadores.find((o) => mentes.get(o.id).operador);
    if (operador.estado === 'morto' || mentes.get(operador.id).fase === 'volta') {
      descerJuntos(m, j);
      return;
    }
    if (planetaQueFalta() < 30 * FOLGA) {
      m.fase = 'volta';
      return;
    }
    if (coletar(m, j, DESVIO_NA_DESCIDA)) return;
    segurar(m, false);
    if (distancia(m, topo) > 2.2) ir(m, topo);
    else parar(m);
  }

  /** Sem ninguém na alavanca: chama a cabine se preciso, espera e sobe com um toque em E. */
  function subirSemOperador(m, j) {
    if (m.z < 400) return false;
    segurar(m, false);
    if (distancia(m, base) > 0.6) {
      ir(m, base);
      return true;
    }
    parar(m);
    if (j.alvo?.tipo === 'cabine') segurar(m, true);
    return true;
  }

  function subirPeloGuincho(m, j) {
    const operador = e.jogadores.find((o) => mentes.get(o.id).operador);
    const serve = m.z > 400 && operador?.estado === 'ativo' && mentes.get(operador.id).fase === 'desce';
    if (!serve || m.cansouDeEsperar) return subirSemOperador(m, j);
    segurar(m, false);
    if (distancia(m, base) > 2.2) {
      if (!(planetaQueFalta() > 16 * FOLGA && coletar(m, j, 8))) ir(m, base);
      return true;
    }
    parar(m);
    m.esperaDaCabine ??= agora;
    if (agora - m.esperaDaCabine > 45) m.cansouDeEsperar = true;
    return true;
  }

  /** Ninguém vai ao Fundo: cada um varre uma faixa da Mata em zigue-zague. */
  function varrerMata(m, j) {
    const n = ids.length;
    const de = MATA - 30;
    const faixa = (CONFIG.itens.sucata.zMax - de) / n;
    const PASSO = 14;
    const pontos = Math.ceil(faixa / PASSO);
    const aPe = (m.z - NAVE.z) / VEL.andar / 60;
    if (j.mochila.length >= j.espacos || m.pontoDaBusca >= pontos || planetaQueFalta() < aPe * RITMO_MATA + 6 * FOLGA || j.ar < aPe * 5 + 14) {
      m.fase = 'volta';
      return;
    }
    if (coletar(m, j, 20)) return;
    segurar(m, false);
    const z = de + faixa * m.i + (m.pontoDaBusca + 0.5) * PASSO;
    const ponto = { x: m.pontoDaBusca % 2 ? 15 : -15, z };
    m.pontoDesde ??= agora;
    if (distancia(m, ponto) < 3 || (Math.abs(m.z - z) < 12 && agora - m.pontoDesde > 40)) {
      m.pontoDaBusca++;
      m.pontoDesde = null;
    }
    if (Math.abs(m.z - z) > 12) m.pontoDesde = agora;
    ir(m, ponto);
  }

  function pensar(j) {
    const m = mentes.get(j.id);
    if (j.estado === 'ativo') m.arMinimo = Math.min(m.arMinimo, j.ar);
    if (j.estado !== 'ativo' || j.naNave) {
      parar(m);
      m.segurando = false;
      return;
    }
    if (j.noGuincho) {
      parar(m);
      m.segurando = false;
      // Cabine parada no caminho: espera um pouco e segue com um toque em E.
      if (e.guincho.destino !== null) m.cabineParada = null;
      else if (agora - (m.cabineParada ??= agora) > 2) {
        m.cabineParada = null;
        partida.interagir(m.id, true);
      }
      return;
    }
    // Arma na cintura para andar mais rápido, e na mão quando a máquina se aproxima.
    const temPerigo = (e.maquina.estado !== 'morta' && distancia(e.maquina, m) < CONFIG.maquina.raioSilencio)
      || e.sifoes.some((s) => distancia(s, m) < VE.sifao);
    if (!temPerigo && !j.armaGuardada && j.recarregaSeg !== null) return parar(m); // troca o pente antes de guardar
    if (!temPerigo && !j.armaGuardada && j.reserva > 0 && j.municao < CONFIG.armas[j.arma].pente / 2) return partida.recarregar(m.id);
    if (j.armaGuardada === temPerigo) partida.guardarArma(m.id, !temPerigo);
    if (agora < m.hesitaAte) {
      parar(m);
      return;
    }
    if (sorteio() < (PENSAR_A_CADA * DT) / ERRO_A_CADA_SEG) {
      if (sorteio() < 0.5) m.hesitaAte = agora + HESITA_SEG;
      else m.correAte = agora + 2.5;
    }
    if (e.motorRestaSeg === null && sorteio() < (PENSAR_A_CADA * DT) / OLHA_A_CADA_SEG) {
      m.olhaAte = agora + OLHA_SEG[0] + sorteio() * (OLHA_SEG[1] - OLHA_SEG[0]);
    }
    const naNaveJa = m.fase === 'volta' && m.z < NAVE.z + 6;
    if (!naNaveJa && fugirDaMaquina(m, j)) return;
    if (!naNaveJa && cuidarDoSifao(m, j)) return;
    if (!naNaveJa && (cuidarDoBatedor(m, j) || esconder(m, j))) return;
    if (socorrer(m, j)) return;
    if (agora < (m.olhaAte ?? 0) && !m.segurando) {
      parar(m);
      return;
    }
    if (cuidarDoAr(m, j)) return;
    if (cuidarDaMunicao(m, j)) return;
    if (estrategia !== 'Mata' && m.fase === 'desce' && j.ar < 22 && !m.operador) m.fase = 'volta';
    if (m.fase === 'desce') {
      if (estrategia === 'Mata') varrerMata(m, j);
      else if (m.operador) operar(m, j);
      else if (estrategia === 'Guincho') descerPeloGuincho(m, j);
      else descerJuntos(m, j);
    }
    if (m.fase === 'volta' && !(estrategia === 'Guincho' && subirPeloGuincho(m, j))) voltar(m, j);
    if (agora < m.correAte && m.destino) m.postura = 'correndo';
  }

  function mexer(j) {
    const m = mentes.get(j.id);
    if (j.estado !== 'ativo' || j.noGuincho || j.naNave) return;
    const puxa = velocidadeDaPuxada(e.planetaMin, m) * DT;
    if (puxa > 0) {
      // Parada ou andando, a pessoa é arrastada.
      const levado = resolverColisao(m.x, m.z + puxa, 0.4);
      Object.assign(m, partida.mover(m.id, { ...levado, rotY: j.rotY, rotX: 0, postura: 'pe' }) ?? levado);
    }
    if (m.rajada) {
      if (agora < m.rajada.ate) {
        Object.assign(m, partida.mover(m.id, { x: m.x, z: m.z, ...m.rajada.olhar, postura: 'pe' }) ?? {});
        return;
      }
      m.rajada = null;
      partida.gatilho(m.id, false);
      partida.mirar(m.id, false);
    }
    if (!m.destino) return;
    const pes = terreno.altura(m.z) + (j.salto ?? 0);
    let dx = m.destino.x - m.x;
    let dz = m.destino.z - m.z;
    const falta = Math.hypot(dx, dz);
    if (falta < 0.05) return;
    // Preso num tronco: anda de lado por um instante.
    if (agora - m.parado.em > 0.6) {
      if (falta > 1 && Math.hypot(m.x - m.parado.x, m.z - m.parado.z) < 0.3) {
        m.contorna = sorteio() < 0.5 ? 1.3 : -1.3;
        m.contornaAte = agora + 0.9;
      }
      m.parado = { x: m.x, z: m.z, em: agora };
    }
    if (agora < m.contornaAte) {
      const [c, s] = [Math.cos(m.contorna), Math.sin(m.contorna)];
      [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
    }
    let v = { pe: VEL.andar, correndo: VEL.correr, agachado: VEL.agachar }[m.postura];
    if (j.armaGuardada && m.postura !== 'agachado') v *= CONFIG.arma.guardadaMult;
    if (j.nucleo) v = Math.min(v, VEL.nucleo);
    if (j.ar <= 0) v = VEL.semAr;
    const passo = Math.min(v * DT, falta);
    const livre = resolverColisao(m.x + (dx / falta) * passo, m.z + (dz / falta) * passo, 0.4, pes);
    const corrige = partida.mover(m.id, { ...livre, rotY: Math.atan2(-dx, -dz), rotX: 0, postura: m.postura });
    Object.assign(m, corrige ?? livre);
  }

  let passos = 0;
  return {
    /** Decide, anda e avança a partida um passo. */
    passo() {
      if (passos % PENSAR_A_CADA === 0) {
        e = partida.estado();
        const novo = partida.mundo();
        if (novo.versao !== mundo.versao) mundo = novo;
        for (const j of e.jogadores) Object.assign(mentes.get(j.id), { x: j.x, z: j.z });
        for (const j of e.jogadores) pensar(j);
      }
      for (const j of e.jogadores) mexer(j);
      partida.passo(DT);
      partida.drenarEventos();
      passos++;
      agora += DT;
    },
    mentes,
  };
}

/** Joga uma partida até o fim. Os módulos vêm prontos, para poder trocar a configuração antes. */
export function jogar({ criarPartida, terreno }, { estrategia, quantos, semente, arma, aCadaPasso }) {
  const ids = ['a', 'b', 'c', 'd'].slice(0, quantos);
  const equipamento = { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 }, arma };
  const partida = criarPartida({
    partidaId: `robo-${semente}`, semente, jogadores: ids.map((id, cor) => ({ id, nome: id, cor, equipamento })),
  });
  const grupo = criarGrupo({ partida, ids, estrategia, sorteio: terreno.gerador(semente * 7919 + 13), terreno });
  for (let t = 0; !partida.resultado() && t < LIMITE_SEG; t += DT) {
    grupo.passo();
    aCadaPasso?.(partida, grupo);
  }
  const r = partida.resultado();
  const s = partida.resumo();
  return {
    estrategia, quantos, semente,
    motivo: r?.motivo ?? 'sem-fim', durou: r?.duracaoSeg ?? LIMITE_SEG, planeta: r?.planetaMin ?? 0,
    pontos: r?.jogadores.reduce((soma, j) => soma + j.ganho, 0) ?? 0,
    extraidos: r?.jogadores.filter((j) => j.extraido).length ?? 0,
    nucleo: r?.nucleoExtraido ?? false, tirou: s.nucleoTiradoSeg !== null,
    arDoOperador: Math.min(...[...grupo.mentes.values()].filter((m) => m.operador).map((m) => m.arMinimo), 101),
    quedasMaquina: s.quedasPorMaquina, quedasAr: s.quedasPorAr, socorros: s.socorros, mortes: s.mortes,
    maquinasMortas: s.maquinasMortas, sifoesMortos: s.sifoesMortos, arSugado: s.arSugado,
  };
}

const media = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const parte = (l, p) => l.toSorted((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))];

/** Uma linha por combinação. */
export function resumir(partidas) {
  const linhas = [];
  for (const quantos of [1, 2, 3, 4]) {
    for (const estrategia of ESTRATEGIAS) {
      const l = partidas.filter((p) => p.quantos === quantos && p.estrategia === estrategia);
      if (l.length === 0) continue;
      const soma = (f) => l.reduce((a, p) => a + f(p), 0);
      const por100 = (f) => Math.round((100 * soma(f)) / l.length);
      linhas.push({
        grupo: `${estrategia}/${quantos}`, partidas: l.length,
        'extração %': Math.round((100 * soma((p) => p.extraidos)) / (l.length * quantos)),
        'Núcleo salvo %': por100((p) => +p.nucleo), 'pontos/partida': +media(l.map((p) => p.pontos)).toFixed(1),
        'pontos/pessoa': +(media(l.map((p) => p.pontos)) / quantos).toFixed(1),
        'min (mediana)': +(parte(l.map((p) => p.durou), 0.5) / 60).toFixed(1), 'planeta min': Math.round(media(l.map((p) => p.planeta))),
        'ar op. (mediana)': estrategia === 'Guincho' ? Math.round(parte(l.map((p) => p.arDoOperador), 0.5)) : '-',
        'quedas máq.': +media(l.map((p) => p.quedasMaquina)).toFixed(2), 'quedas ar': +media(l.map((p) => p.quedasAr)).toFixed(2),
        'mortas máq./sif.': `${media(l.map((p) => p.maquinasMortas ?? 0)).toFixed(2)}/${media(l.map((p) => p.sifoesMortos ?? 0)).toFixed(1)}`,
        'ar sugado': Math.round(media(l.map((p) => p.arSugado ?? 0)) / quantos),
        'decolou/maré/perdidos %': [['decolagem'], ['mare'], ['todos-perdidos']].map(([m]) => por100((p) => +(p.motivo === m))).join('/'),
      });
    }
  }
  return linhas;
}

async function principal(args) {
  const nome = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--')) ?? 'base';
  const valor = (opcao, padrao) => (args.includes(opcao) ? args[args.indexOf(opcao) + 1] : padrao);
  const pasta = fileURLToPath(new URL('../registros/robos/', import.meta.url));
  const arquivo = `${pasta}${nome}.jsonl`;
  mkdirSync(pasta, { recursive: true });
  const feitas = existsSync(arquivo) ? readFileSync(arquivo, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  if (args.includes('--tabela')) {
    console.table(resumir(feitas));
    return;
  }
  // Antes de carregar as regras, que leem a configuração uma vez só.
  args.forEach((a, i) => {
    if (a !== '--trocar') return;
    const [caminho, novo] = args[i + 1].split('=');
    const partes = caminho.split('.');
    const ultima = partes.pop();
    const dono = partes.reduce((o, p) => o[p], CONFIG);
    if (!(ultima in dono)) throw new Error(`Não existe ${caminho}`);
    dono[ultima] = JSON.parse(novo);
  });
  const modulos = { ...(await import('../server/partida.js')), terreno: await import('../shared/terreno.js') };

  const arma = valor('--arma', 'lancadora');
  const quantas = Number(valor('--partidas', 200));
  const combinacoes = valor('--so', [4, 3, 2, 1].flatMap((n) => ESTRATEGIAS.filter((e) => n > 1 || e !== 'Guincho').map((e) => `${e}/${n}`)).join(',')).split(',');
  const jaFeitas = new Set(feitas.map((p) => `${p.estrategia}/${p.quantos}/${p.semente}`));
  const fim = performance.now() + Number(valor('--seg', 45)) * 1000;
  let novas = 0;
  let faltam = 0;
  for (let semente = 1; semente <= quantas; semente++) {
    for (const c of combinacoes) {
      if (jaFeitas.has(`${c}/${semente}`)) continue;
      if (performance.now() > fim) {
        faltam++;
        continue;
      }
      const [estrategia, n] = c.split('/');
      const p = jogar(modulos, { estrategia, quantos: Number(n), semente, arma });
      appendFileSync(arquivo, `${JSON.stringify(p)}\n`);
      feitas.push(p);
      novas++;
    }
  }
  console.log(`${novas} partidas novas, faltam ${faltam}`);
  if (faltam === 0) console.table(resumir(feitas.filter((p) => combinacoes.includes(`${p.estrategia}/${p.quantos}`))));
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  await principal(process.argv.slice(2));
}
