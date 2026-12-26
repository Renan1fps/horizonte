# Teste com amigos

O objetivo é saber se o jogo prende, e não se está bonito. Joguem 3 partidas com o mesmo grupo, de 2 a 4 pessoas, em chamada de voz. Leva perto de 1 hora.

## Antes de começar

- Cada um com fone, num computador próprio. Os controles aparecem na página inicial.
- Renan cria a sala e manda o convite.
- Não expliquem as regras. Se alguém perguntar, respondam só: "a máquina é cega e escuta, e o tempo passa diferente em cada altura do vale".
- Anotem as frases que o grupo disser em voz alta. Elas valem mais do que a nota.

## As 3 partidas

**Partida 1: descobrir.** Joguem sem plano. Depois, antes de qualquer explicação, façam a pergunta 2.

**Partida 2: buscar o Núcleo.** Ele fica no fim do vale e vale 20 pontos para cada um que voltar. Decidam sozinhos quem desce e quem fica em cima.

**Partida 3: livre.** Não sugiram nada. Reparem se o grupo muda o plano.

| | Partida 1 | Partida 2 | Partida 3 |
|---|---|---|---|
| Quantos jogaram | | | |
| Quantos voltaram na nave | | | |
| Trouxeram o Núcleo? | | | |
| Quanto durou | | | |
| O que derrubou alguém | | | |
| Melhor momento | | | |

## As 5 perguntas

Marquem depois da terceira partida. **O jogo passa com 4 respostas boas em 5.**

| | Pergunta | Resposta boa | Foi boa? | O que aconteceu |
|---|---|---|---|---|
| 1 | Discutiram quem desce e quem fica? | Sim, na maioria das partidas | | |
| 2 | Entenderam por que o ar caiu? | Explicam sem ajuda | | |
| 3 | Ficar em cima teve graça? | Teve decisão e urgência | | |
| 4 | Mudaram de estratégia entre partidas? | Testaram outra divisão | | |
| 5 | Quiseram "só mais uma"? | Pediram | | |

Se não passar, mudem um ou dois números da tabela abaixo e repitam, no máximo 2 vezes. Depois disso, o que precisa mudar é a regra.

## Sintoma e número a ajustar

Os números ficam em `shared/config.js`. Mudem um de cada vez.

| O que sentiram | Número | Para que lado |
|---|---|---|
| A máquina aparece demais | `ruido.andando`, o valor do tamanho do grupo de vocês | diminuir 2, sem passar de 11 para baixo |
| A máquina quase não aparece | `ruido.andando`, o mesmo valor | aumentar 2 |
| Ela aparece, mas não dá para fugir | `maquina.cacar` | de 6,5 para 6 |
| A isca não ajuda | `isca.duracaoSeg` | de 8 para 11 |
| Atirar não vale a pena | `arma.atordoarSeg` | de 4 para 6 |
| A matraca é forte ou fraca demais | `armas.matraca.dano.maquina` | de 0,2 para 0,15, ou para 0,25 |
| A agulha resolve tudo | `armas.agulha.municao` | de 4 para 3 |
| Os sifões estão sempre no mesmo lugar | `sifao.mudaDeNinho` e `sifao.emBando` | aumentar 0,1 |
| A máquina morre fácil demais | `maquina.vida`, o valor do tamanho do grupo | aumentar 2 |
| Matar a máquina parece impossível | `maquina.vida`, o mesmo valor | diminuir 2 |
| Os sifões enchem a paciência | `sifao.vivos`, os dois números do tamanho do grupo | diminuir 1 em cada |
| Sobra ou falta bala | `armas.<arma>.porPonto` e `municoes.pontos` | mudar 1 ponto, ou um quarto das balas |
| Ninguém nota os sifões | `sifao.arPorSeg` | de 2,5 para 4 |
| O batedor vê longe demais | `batedor.ve`, em metros | diminuir 4 em cada |
| Ninguém nota o batedor | `batedor.pertoDoGrupo` | aumentar 0,2 |
| O alarme dele não acaba nunca | `batedor.folegoSeg` | de 10 para 6 |
| As surpresas aparecem demais ou de menos | `surpresas.chance` | de 0,7 para 0,5, ou para 1 |
| A tempestade castiga demais | `surpresas.tempestade.arMult` | de 1,4 para 1,2 |
| Ninguém vai ao ninho | `surpresas.ninho.cristais` | aumentar 1 em cada |
| As peças de arma demoram a vir | `pecas.<peça>.custo` | diminuir um terço |
| O silenciador deixa fácil demais | `pecas.silenciador.ruidoMult` | de 0,65 para 0,8 |
| O começo é parado demais | `respiro.seg` | de 90 para 45 |
| No fim, o buraco negro puxa pouco ou demais | `puxada.velocidade` | de 0,6 para até 1, ou para 0,3 |
| O ar acaba antes de decidir algo | `ar.gastoPorMin` | de 5 para 4 |
| Ninguém se preocupa com o ar | `ar.gastoPorMin` | de 5 para 6 |
| A Maré chega cedo demais | `mareMin` | de 30 para 35; muda o jogo inteiro, deixem por último |
| Ficar em cima é chato | `guincho.viagemDeDentroSeg` | aumentar, para o operador fazer mais falta |
| Ninguém busca o Núcleo | `nucleo.valor` | de 20 para 30 |
| Esperar o motor cansa | `nave.motorSeg` | de 60 para 45 |
| As melhorias demoram a vir | `perfil.custoMelhoria` | diminuir os três |

## O que mandar de volta

As duas tabelas preenchidas, e uma frase de cada pessoa: "eu jogaria de novo se...".
