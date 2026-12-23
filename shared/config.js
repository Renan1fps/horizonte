export const CONFIG = {
  maxJogadores: 4,
  tickHz: 20,
  camadas: [
    { nome: 'Crista', zMin: 0,   ritmo: 1 },
    { nome: 'Mata',   zMin: 110, ritmo: 2 },
    { nome: 'Fundo',  zMin: 365, ritmo: 4 },
  ],
  // A Maré, em minutos do planeta. Tudo que acompanha esse relógio é uma parte dele, de 0 a 1.
  mareMin: 30,
  avisosDaMare: [1 / 6, 1 / 20], // quanto falta, arredondado para minutos inteiros
  colapsoSeg: 10, // tempo real entre a Maré e o resumo, com o buraco negro engolindo tudo

  vale: {
    meiaLargura: 30, zMax: 560,
    perfil: [[0, 105], [53, 105], [56, 103.8], [84, 73], [110, 67], [290, 50], [440, 5], [560, 5]],
    trilhaLivre: 2.5,
    troncos: { quantidade: 220, raioMin: 0.5, raioMax: 1.6, semente: 7 },
  },

  ar: {
    gastoPorMin: 5, capsula: 30, quantasCapsulas: 8,
    recargasDaNave: 2, recargaSeg: 5, recargaAbaixoDe: 95,
    dividir: 15, dividirSeg: 5, dividirAmigoAbaixoDe: 30, dividirMinimoProprio: 20,
    semArSeg: 30,
  },
  caido: { limiteSeg: 60, socorroSeg: 4, arMinimoAoLevantar: 15 },

  velocidade: { andar: 3.2, correr: 5.5, agachar: 1.5, nucleo: 2.4, semAr: 1.5 },
  // No último minuto a gravidade cai 55%: o pulo passa de 0,6 m para 1,3 m e dura o dobro.
  pulo: { impulso: 3.4, gravidade: 9.8, alivioNoFim: 0.55 },
  folegoSeg: 8, folegoRecuperaSeg: 12,

  ruido: { agachado: 2, correndo: 25,
           // Com 1, 2, 3 e 4 jogadores. Acima de 10 m, para ela investigar antes de caçar.
           andando: [15.75, 16.5, 19.5, 20], coletar: 8, isca: 130, // o do tiro está em `armas`
           guincho: 45, guinchoDeDentro: 45, motor: 1000, intervaloPassoSeg: 0.5 }, // para ela, o mesmo em qualquer postura
  // Metros entre um pé e o outro, no som e no balanço da câmera: correndo são 3 passos por segundo, andando 2.
  passadaM: { agachado: 1.05, pe: 1.6, correndo: 1.8 },

  nucleo: { x: 0, z: 540, retirarSeg: 12, ritmoMinimo: 2, raio: 10, valor: 20 },
  itens: {
    sucata:  { valor: 1, quantidade: 24, zMin: 70,  zMax: 360 },
    cristal: { valor: 3, quantidade: 8,  zMin: 400, zMax: 550 },
    capsula: { valor: 0 }, // ocupa um espaço, mas não rende pontos
    coletarSeg: 1,
  },

  guincho: { x: 12, zCima: 290, zBaixo: 440, viagemSeg: 12, raio: 3,
             // De dentro da cabine, sem ninguém na alavanca: mais lento, com o mesmo barulho.
             viagemDeDentroSeg: 22, raioDaCabine: 1.4 },
  nave: { x: 0, z: 15, raio: 5, alavancaSeg: 5, motorSeg: 60, embarcarSeg: 0.4, todosABordoSeg: 10 },

  arma: { alcance: 40, acertosParaAtordoar: 3, janelaSeg: 5, atordoarSeg: 4,
          // Guardada, anda e corre mais rápido; ainda abaixo da velocidade da máquina caçando.
          guardadaMult: 1.15, sacarSeg: 0.5,
          mirandoMult: 0.5 }, // da velocidade de quem anda
  // A escolha de cada um na base. dano: em acertos de `maquina.vida` e de `sifao.vida`. dispersao: rad que o tiro
  // pode fugir do olhar, da cintura e mirando. municao: a do coldre no nível 0; carga: tiros por ponto do
  // coldre ou por extra comprado. coice: rad que cada tiro levanta o olhar.
  armas: {
    lancadora: { nome: 'Lançadora', municao: 8, carga: 1, rajada: 1, intervaloSeg: 0, cadenciaSeg: 0.6, ruido: 240,
                 dano: { maquina: 1, sifao: 1 }, dispersao: { cintura: 0.035, mirando: 0 }, coice: 0 },
    matraca:   { nome: 'Matraca', municao: 50, carga: 5, rajada: 5, intervaloSeg: 0.1, cadenciaSeg: 0.75, ruido: 300,
                 dano: { maquina: 0.2, sifao: 0.4 }, dispersao: { cintura: 0.06, mirando: 0.012 }, coice: 0.011 },
  },
  isca: { alcance: 20, duracaoSeg: 8, pulsoSeg: 1, impulso: 13.5, angulo: 0.2 }, // m/s, e rad acima do olhar

  maquina: {
    inicio: { zMin: 120, zMax: 205 },
    // Ela ronda em volta de alguém do grupo, sem saber onde a pessoa está, e se apressa se estiver longe.
    ronda: { chance: 0.75, de: 22, ate: 60, zMin: 75, longe: 70, pressa: 3.6 },
    // Acertos para morrer, com 1, 2, 3 e 4 jogadores. Morta, fica no chão, e outra chega longe.
    vida: [6, 9, 12, 16], renasceSeg: 60, nasceLonge: 90,
    vagar: 1.5, investigar: 3, cacar: 6.5,
    escutarSeg: 4, cacarSeg: 12, vigiarSeg: 10,
    sonsParaCacar: 3, janelaSonsSeg: 6,
    raioAtaque: 2, raioCorpo: 1.2, raioSilencio: 40,
    fome: [{ ate: 1 / 3, mult: 0.8 }, { ate: 2 / 3, mult: 1 }, { ate: 1, mult: 1.3 }], // partes da Maré
  },

  // Pequeno, surdo e atraído por quem respira: suga o ar de perto, até se fartar. Não derruba ninguém.
  sifao: {
    vivos: [1, 2, 2, 3], total: [4, 6, 8, 10], // com 1 a 4 jogadores; o total limita os corpos
    vida: 2, renasceSeg: 45, nasceLonge: 70, zMin: 125, zMax: 530, territorio: 28,
    faro: { agachado: 6, pe: 15, correndo: 24 }, esqueceSeg: 4,
    // Mais lento que quem anda e mais rápido que quem leva o Núcleo.
    vagar: 1.1, seguir: 2.8, fugir: 3.6,
    sugaA: 2.6, soltaA: 4, arPorSeg: 2.5, refeicao: 15, saciadoSeg: 25, feridoSeg: 0.7,
    raioCorpo: 0.55, centro: 0.75, recuoDaNave: 9,
  },
  corposMax: 14,

  // No último sexto do tempo, em m/s na direção do Fundo. O passo mais lento é 1,5.
  puxada: { comeca: 5 / 6, velocidade: 0.6 },

  perfil: {
    mochila: 6, iscas: 2, compraExtra: 3, extraMax: 5,
    custoMelhoria: [10, 25, 50],
    tanquePorNivel: 0.1, mochilaPorNivel: 2, coldrePorNivel: 2,
  },
  alcanceInteracao: 2.5,
  ausenteSeg: 120,
  toleranciaVelocidade: 1.5,
};
