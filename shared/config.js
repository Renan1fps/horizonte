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

  arma: { acertosParaAtordoar: 3, janelaSeg: 5, atordoarSeg: 4,
          // Guardada, anda e corre mais rápido; ainda abaixo da velocidade da máquina caçando.
          guardadaMult: 1.15, sacarSeg: 0.5,
          mirandoMult: 0.5 }, // da velocidade de quem anda
  // A escolha de cada um na base. dano: em acertos de `maquina.vida` e de `sifao.vida`; com
  // `tirosNaMaquina`, bastam esses acertos em qualquer tamanho de grupo. dispersao: rad que o tiro pode fugir do
  // olhar, da cintura e mirando. municao: a do coldre no nível 0, já com a do pente. coice: rad que cada tiro levanta o olhar.
  // automatica: segurar o botão continua atirando, depois de `seguraSeg`, para um clique ser sempre um tiro só. ruidoCadaSeg: no fogo contínuo, um barulho a cada tanto.
  // vista: graus de abertura ao mirar.
  armas: {
    lancadora: { nome: 'Lançadora', pente: 4, municao: 8, porColdre: 2, porExtra: 1, porPonto: 3, recarregarSeg: 2, cadenciaSeg: 0.6, ruido: 240, alcance: 40, vista: 42,
                 dano: { maquina: 1, sifao: 1 }, dispersao: { cintura: 0.035, mirando: 0 }, coice: 0 },
    matraca:   { nome: 'Matraca', pente: 10, municao: 50, porColdre: 10, porExtra: 5, porPonto: 20, recarregarSeg: 1.8,
                 automatica: true, seguraSeg: 0.2, cadenciaSeg: 0.1, ruido: 250, ruidoCadaSeg: 0.75,
                 alcance: 40, vista: 42,
                 dano: { maquina: 0.2, sifao: 0.4 }, dispersao: { cintura: 0.06, mirando: 0.012 }, coice: 0.011 },
    agulha:    { nome: 'Agulha', pente: 2, municao: 4, porColdre: 1, porExtra: 1, porPonto: 1, recarregarSeg: 2.8, cadenciaSeg: 2, ruido: 400, alcance: 150, vista: 13, luneta: true,
                 tirosNaMaquina: 2, dano: { sifao: 2 }, dispersao: { cintura: 0.12, mirando: 0 }, coice: 0.05 },
  },
  // Peças compradas na base, uma vez, para cada arma. O pente maior não traz mais balas, só troca menos.
  pecas: {
    pente:       { nome: 'Pente maior', custo: 20, texto: 'Metade a mais de tiros antes de recarregar.', penteMult: 1.5 },
    silenciador: { nome: 'Silenciador', custo: 30, texto: 'O tiro se ouve de bem menos longe, mas alcança um pouco menos.', ruidoMult: 0.65, alcanceMult: 0.85 },
    mira:        { nome: 'Mira', custo: 15, texto: 'Da cintura o tiro foge menos, e a arma pula menos.', dispersaoMult: 0.6, coiceMult: 0.6 },
  },
  // Balas pelo chão, com 1 a 4 jogadores. Vão direto para a reserva; quantas, está em porPonto de cada arma.
  // Cada agulha no grupo tira algumas caixas: em quatro, com bala de sobra, ela deixava a partida fácil demais.
  municoes: { pontos: [17, 18, 19, 21], menosPorAgulha: [0, 0, 0, 2], zMin: 75, zMax: 530 },
  // Apontar para os amigos. folga: quanto a mira pode errar o alvo, em metros e por metro de distância.
  marca: { alcance: 120, duraSeg: 8, cadaSeg: 0.25, folga: 0.35, folgaPorM: 0.02 },
  isca: { alcance: 20, duracaoSeg: 8, pulsoSeg: 1, impulso: 13.5, angulo: 0.2 }, // m/s, e rad acima do olhar

  // No começo, nenhum bicho nasce nem ronda acima disto. Um tiro ou uma correria ainda os chama.
  respiro: { seg: 90, zMin: 170 },

  maquina: {
    inicio: { zMin: 185, zMax: 215 },
    // Ela ronda em volta de alguém do grupo, sem saber onde a pessoa está, e se apressa se estiver longe.
    ronda: { chance: 0.6, de: 22, ate: 60, zMin: 75, longe: 70, pressa: 3.6 },
    // Acertos para morrer, com 1, 2, 3 e 4 jogadores. Morta, fica no chão, e outra chega longe.
    vida: [3, 4, 7, 10], renasceSeg: 100, nasceLonge: 90,
    vagar: 1.5, investigar: 3, cacar: 6.5,
    escutarSeg: 4, cacarSeg: 12, vigiarSeg: 10,
    sonsParaCacar: 3, janelaSonsSeg: 6,
    raioAtaque: 2, raioCorpo: 1.2,
    // A cabeça vai à frente do corpo e também não entra em árvore. olha: até onde ela procura caminho.
    cabeca: { aFrente: 1.8, raio: 0.45 }, folga: 1.25, olha: 7,
     raioSilencio: 40,
    fome: [{ ate: 1 / 3, mult: 0.8 }, { ate: 2 / 3, mult: 1 }, { ate: 1, mult: 1.3 }], // partes da Maré
  },

  // Pequeno, surdo e atraído por quem respira: suga o ar de perto, até se fartar. Não derruba ninguém.
  sifao: {
    // Sorteados a cada partida, de tanto a tanto, com 1 a 4 jogadores. O total limita os corpos.
    vivos: [[5, 7], [6, 8], [9, 12], [11, 14]], total: [[14, 18], [18, 24], [24, 30], [28, 36]],
    vida: 2, renasceSeg: [20, 70], emBando: 0.2, bandoA: 7, mudaDeNinho: 0.25, nasceLonge: 70, zMin: 115, zMax: 530, territorio: 28,
    faro: { agachado: 6, pe: 15, correndo: 24 }, esqueceSeg: 4, chamadoSeg: 14,
    // Mais lento que quem anda e mais rápido que quem leva o Núcleo.
    vagar: 1.1, seguir: 2.8, fugir: 3.6,
    sugaA: 2.6, soltaA: 4, arPorSeg: 2.5, refeicao: 12, saciadoSeg: 25, feridoSeg: 0.7,
    raioCorpo: 0.55, folga: 0.75, olha: 4, centro: 0.75, recuoDaNave: 9,
  },
  // Voa alto e enxerga. Não ataca: quando vê alguém, para no ar e a sirene chama os outros para lá.
  batedor: {
    vivos: [1, 1, 2, 2], total: [2, 3, 4, 5], renasceSeg: [[150, 220], [60, 100], [60, 100], [60, 100]], nasceLonge: 70, zMin: 110, zMax: 520,
    voa: 11, voo: 3.6, giro: 1.3, raioCorpo: 1.5, vida: 2, folga: 1.3, ronda: 60,
    // Com 1 a 4 jogadores: quanto ele procura o grupo, e de até onde a sirene traz a máquina. Sozinho não há quem socorra.
    pertoDoGrupo: [0, 0.6, 0.6, 0.6], ouvidaPelaMaquina: [25, 70, 70, 70],
    // Até onde vê, em metros pelo chão, e meia abertura do olhar, em rad: por trás e de lado não vê.
    ve: { agachado: 15, pe: 27, correndo: 33 }, cone: 0.85, longeDaNave: 14,
    // Precisa ver por um instante para denunciar. Sem ver, cala logo, e demora a poder denunciar de novo.
    reparaSeg: 0.9, esqueceSeg: 1.5, folegoSeg: 10, descansaSeg: 12,
    // A sirene: a primeira chamada dá tempo de se esconder. Até onde os outros a ouvem.
    chamaDepoisSeg: 1.5, chamaCadaSeg: 2.5, ouvidaPeloSifao: 45,
  },
  corposMax: 14,

  // No máximo um por partida, sorteado no começo. Avisa antes, e não começa com o motor da nave ligado.
  surpresas: {
    chance: 0.7, entre: [130, 300], avisoSeg: 20,
    // O vento cobre os sons e cega o batedor, mas ao relento o ar vai mais depressa. Debaixo de teto, não.
    tempestade: { duraSeg: 60, somMult: 0.6, arMult: 1.4, batedorVe: 12 },
    // Cada pedaço mostra onde vai cair. Acertar tira ar, não derruba. O que sobra no chão é de quem pegar.
    destrocos: { quantos: 7, duraSeg: 18, marcaSeg: 3.5, espalha: [4, 14], raio: 2.5, tiraAr: 25, ruido: 90, cristais: 2 },
    // Sifões em volta do prêmio, com 1 a 4 jogadores. vivosMax: o que a cena aguenta; acima disso, vêm os de longe.
    ninho: { sifoes: [3, 4, 5, 6], cristais: [2, 3, 4, 4], raio: 6, zMin: 230, zMax: 500, longe: 60, vivosMax: 14 },
  },

  // No último sexto do tempo, em m/s na direção do Fundo. O passo mais lento é 1,5.
  puxada: { comeca: 5 / 6, velocidade: 0.6 },

  // No último minuto do planeta os bichos perdem o chão: não caçam mais, sobem e são levados para o Fundo.
  // ergue: metros acima do chão na Maré. leva: metros ao todo, para continuarem à vista.
  soltos: { minutos: 1, maquinaErgue: 2.5, sifaoErgue: 4, leva: 20, giro: 1.1 },

  perfil: {
    mochila: 6, iscas: 2, compraExtra: 3, extraMax: 5,
    custoMelhoria: [10, 25, 50],
    tanquePorNivel: 0.1, mochilaPorNivel: 2,
  },
  alcanceInteracao: 2.5,
  ausenteSeg: 120,
  toleranciaVelocidade: 1.5,
};
