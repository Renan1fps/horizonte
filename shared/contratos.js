/** @typedef {'Crista'|'Mata'|'Fundo'} Camada */
/** @typedef {'ativo'|'caido'|'morto'|'ausente'|'extraido'|'perdido'} EstadoJogador */
/** @typedef {'vagar'|'escutar'|'investigar'|'cacar'|'vigiar'|'atordoada'|'morta'} EstadoMaquina */
/** @typedef {'vagar'|'seguir'|'sugar'|'saciado'|'ferido'} EstadoSifao */
/** @typedef {'lancadora'|'matraca'|'agulha'} Arma  as chaves de CONFIG.armas */
/** @typedef {'pente'|'silenciador'|'mira'} Peca  as chaves de CONFIG.pecas */
/** @typedef {'sucata'|'cristal'|'capsula'} TipoItem */
/** @typedef {{x:number, z:number, alcance:number, tipo:string, autor:string|null}} Ruido */
/** @typedef {{x:number, z:number, raio:number, altura:number}} Tronco */

/** @typedef {Object} Perfil
 *  @property {1} versao
 *  @property {number} pontos
 *  @property {{tanque:number, mochila:number, coldre:number}} niveis  0 a 3
 *  @property {Record<Arma, Peca[]>} pecas  as compradas para cada arma, com comprarPeca(); todas valem sempre
 *  @property {string[]} partidasAplicadas  últimos 20 ids, para não somar duas vezes
 *  @property {{custo:number}|null} emExpedicao  extras pagos; devolvidos se a expedição sumir */

/** @typedef {Object} Equipamento  o que entra na expedição
 *  @property {{tanque:number, mochila:number, coldre:number}} niveis
 *  @property {{municao:number, iscas:number}} extras  0 a 5
 *  @property {Arma} arma
 *  @property {Peca[]} pecas  as da arma escolhida */

/** @typedef {{corpo:number, capacete:number, cor:number, detalhe:number}} Aparencia  índices de 0 a 7; só desenho */

/** @typedef {Object} JogadorEstado
 *  @property {string} id
 *  @property {string} nome
 *  @property {number} cor                 0 a 3
 *  @property {Aparencia} aparencia
 *  @property {number} x @property {number} z
 *  @property {number} rotY @property {number} rotX
 *  @property {'pe'|'agachado'|'correndo'} postura
 *  @property {number} salto               altura dos pés acima do chão, em metros
 *  @property {Camada} camada
 *  @property {number} ritmo @property {number} fator
 *  @property {number} ar                  0 a 100
 *  @property {EstadoJogador} estado
 *  @property {number} restaSeg            queda, falta de ar ou ausência
 *  @property {TipoItem[]} mochila @property {number} espacos
 *  @property {number} municao  no pente @property {number} reserva
 *  @property {number|null} recarregaSeg  quanto falta para o pente novo
 *  @property {number} iscas
 *  @property {Arma} arma                 a escolhida na base; não muda até o fim
 *  @property {Peca[]} pecas              as da arma dela
 *  @property {boolean} armaGuardada       anda mais rápido e não atira
 *  @property {boolean} mirando            botão direito: anda devagar e atira reto
 *  @property {boolean} nucleo             está carregando
 *  @property {boolean} noGuincho
 *  @property {boolean} naNave             entrou na nave e não anda; G desce
 *  @property {{tipo:string, id:string, texto:string}|null} alvo
 *  @property {number} progresso           0 a 1 */

/** @typedef {Object} Estado  enviado a 20 Hz
 *  @property {number} seq
 *  @property {number} tSeg                tempo real da expedição
 *  @property {number} planetaMin @property {number} ritmo
 *  @property {number|null} motorRestaSeg
 *  @property {number|null} colapsoRestaSeg  da Maré ao resumo, de CONFIG.colapsoSeg a 0; antes dela, nulo. Nesse
 *    tempo o mundo do servidor fica parado, ninguém controla nada e o estado de cada um é o do momento da Maré
 *  @property {JogadorEstado[]} jogadores
 *  @property {{x:number,z:number,rotY:number,estado:EstadoMaquina,vida:number,
 *    solto:number,ergue:number}} maquina  vida de 0 a 1; solto: quanto já perdeu o chão, de 0 a 1; ergue: metros acima dele (os dois só no fim);
 *    'morta' até a próxima chegar: o corpo dela está em Mundo.corpos
 *  @property {{id:string,x:number,z:number,rotY:number,estado:EstadoSifao,solto:number,ergue:number}[]} sifoes  só os vivos
 *  @property {EstadoBatedor[]} batedores  só os vivos
 *  @property {{pos:number, operador:string|null, passageiros:string[], destino:0|1|null}} guincho  pos 0 em
 *    cima, 1 embaixo; destino é nulo com a cabine parada
 *  @property {{x:number,z:number,ativo:boolean,portador:string|null}} nucleo
 *  @property {{id:string,x:number,z:number,restaSeg:number}[]} iscas
 *  @property {MissaoEstado|null} missao   nulo se desceram sem missão
 *  @property {Marca[]} marcas              no máximo uma por pessoa
 *  @property {Surpresa|null} surpresa */

/** O evento surpresa, do aviso ao fim; antes e depois, nulo. restaSeg: até começar em 'aviso', até acabar em 'agora'.
 *  'tempestade' vale no vale todo. 'destrocos': `alvos` são os pontos onde vai cair, cada um com o que falta para bater.
 *  'ninho': x e z são o centro, já no aviso; restaSeg é nulo em 'agora', e ele acaba quando os sifões do ninho morrem ou
 *  quando levam tudo o que havia nele ('surpresaAcabou' vem com recolhido: true).
 *  O prêmio dos dois últimos são itens comuns, em Mundo.itens e Mundo.capsulas.
 *  @typedef {{tipo:'tempestade'|'destrocos'|'ninho',fase:'aviso'|'agora',restaSeg:number|null,x?:number,z?:number,
 *    sifoes?:string[],alvos?:{id:string,x:number,z:number,restaSeg:number}[]}} Surpresa  sifoes: os ids dos vivos do ninho */

/** Na sala, antes de descer. A mensagem `sala` traz `missoes: { oferta: MissaoOferecida[], escolhida: string|null,
 *  quem: string|null }`; quem: o id de quem escolheu por último. Só vale na fase 'base'.
 *  Escolher: `{ tipo: 'missao', id }`, com o id de uma da oferta, ou null para descer sem. Qualquer um troca.
 *  dificuldade: 1 a 3. premio: pontos para cada um que sair na nave. meta: quanto falta fazer, já para o tamanho do grupo.
 *  @typedef {{id:string,titulo:string,texto:string,dificuldade:1|2|3,premio:number,meta:number}} MissaoOferecida */

/** pronta: já fizeram o que pede; o prêmio só vem para quem sair. falhou: não dá mais para cumprir.
 *  @typedef {{id:string,feito:number,meta:number,pronta:boolean,falhou:boolean}} MissaoEstado */

/** O que alguém apontou, por CONFIG.marca.duraSeg. Pedido: `{ tipo: 'marcar', rotY, rotX }`; o servidor acha o alvo.
 *  quem: id da pessoa, e a marca tem a cor dela. alvo: id do bicho ou da coisa; não vem em 'chao' nem 'nucleo'. y: altura no mundo
 *  onde a marca fica, já acima do alvo. Em bicho, x, y e z o acompanham; some se ele morre ou se alguém pega a coisa.
 *  @typedef {{quem:string,tipo:'maquina'|'sifao'|'batedor'|'sucata'|'cristal'|'capsula'|'municao'|'nucleo'|'cabana'|'chao',
 *    alvo?:string,x:number,y:number,z:number,restaSeg:number}} Marca */

/** O bicho voador. y: altura no mundo, no meio do corpo. quem: o id de quem ele está vendo, só em 'avisar'.
 *  Morto, sai desta lista e vira um corpo no chão, no mesmo passo.
 *  @typedef {{id:string,x:number,y:number,z:number,rotY:number,estado:'rondar'|'avisar',quem?:string}} EstadoBatedor */

/** @typedef {Object} Mundo  enviado ao entrar e quando muda
 *  @property {number} versao
 *  @property {{id:string,tipo:TipoItem,x:number,z:number,de?:string}[]} itens   de: quem largou
 *  @property {{id:string,x:number,z:number,de?:string}[]} capsulas
 *  @property {{id:string,x:number,z:number}[]} municoes
 *  @property {{id:string,tipo:'maquina'|'sifao'|'batedor',x:number,z:number,rotY:number,em:number,caiDe?:number}[]} corpos   em: tSeg
 *    da morte; ficam até o fim. caiDe: de quantos metros acima do chão o batedor caiu
 *  @property {number} recargasDaNave */

/** @typedef {Object} Resultado
 *  @property {string} partidaId
 *  @property {'decolagem'|'mare'|'todos-perdidos'} motivo
 *  @property {number} duracaoSeg @property {number} planetaMin
 *  @property {boolean} nucleoExtraido
 *  @property {(MissaoOferecida & {feito:number,cumprida:boolean})|null} missao
 *  @property {{id:string,nome:string,extraido:boolean,ganho:number,premio:number,
 *    extrasDevolvidos:number,segPorCamada:Record<Camada,number>,arGasto:number}[]} jogadores  premio: o da missão, já somado em ganho */

/** Nomes de evento: 'passo' (dados: postura; pulo, se é a batida de quem cai) 'coleta' 'largouItem' 'capsula' 'recarga' 'tiro' (dados: rotY, rotX, arma, e silenciado se for; um por bala) 'acerto' (dados: tipo, id)
 *  'iscaLancada' (dados: rotY, rotX, y) 'isca' (caiu) 'monstroMorreu' (dados: tipo, id) 'maquinaChegou'
 *  'sifaoSuga' (autor: de quem)
 *  'batedorViu' (autor: quem ele viu; dados: id) 'batedorPerdeu' (dados: id)
 *  'atordoada' 'caiu' 'socorrido' 'morreu' 'arDividido' 'nucleoSolto' 'nucleoLargado'
 *  'mudouCamada' 'guinchoAndou' 'guinchoParou' 'motorLigou' 'mareProxima'
 *  'mareChegou' (o vale se perdeu; o resumo vem CONFIG.colapsoSeg depois)
 *  'missaoPronta' 'missaoFalhou' (dados: id) 'marcou' (autor; dados: tipo, alvo)
 *  'surpresaAviso' 'surpresaComecou' 'surpresaAcabou' (dados: tipo) 'destrocoCaiu' (onde bateu; dados: id) 'atingido' (autor: em quem)
 *  'maquinaEstado' 'maquinaOuviu' (dados: som, e autor de quem o fez) 'aceno' 'decolou'
 *  @typedef {{nome:string, x?:number, z?:number, autor?:string, dados?:object}} Evento */

/** Visão que main.js entrega aos módulos do cliente a cada quadro
 *  @typedef {Object} Visao
 *  @property {string} meuId
 *  @property {Estado} estado              já interpolado
 *  @property {Mundo} mundo
 *  @property {Evento[]} eventos           novos neste quadro
 *  @property {JogadorEstado} eu
 *  @property {{x:number,y:number,z:number,rotY:number,rotX:number}} camera
 *  @property {number} distMaquina
 *  @property {('pe'|'agachado'|'correndo')[]} [passos]  os meus pés que tocaram o chão neste quadro
 *  @property {boolean} [inventario]       a mochila está aberta
 *  @property {number} [naveSubiu]         metros acima do chão, depois do evento 'decolou' */

// Só para o arquivo ser um módulo, e os tipos poderem ser usados com import().
export {};
