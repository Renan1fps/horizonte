# Horizonte

Jogo cooperativo online para 1 a 4 pessoas, em primeira pessoa, no navegador. O grupo desce um vale ao lado de um buraco negro, junta o que vale algo e decola antes da Maré. Quanto mais fundo alguém está, mais devagar o tempo passa para essa pessoa, e quem ficou em cima paga a diferença em ar. Uma máquina cega caça pelo som, e sifões, menores e surdos, seguem quem respira e sugam o ar. No alto ronda o batedor, que não ataca: se enxerga alguém, para no ar e o alarme guia os outros até lá, até a pessoa sumir debaixo de um teto ou alguém derrubá-lo. O que se mata não levanta mais, mas outro chega de longe. Em boa parte das partidas acontece uma surpresa, sempre com 20 s de aviso: uma tempestade, destroços que caem do céu ou um ninho de sifões com cristais no meio.

## Jogar com os amigos

1. Abra https://horizonte-production-75029ac6.up.railway.app. Não precisa instalar nada.
2. Escreva seu nome e clique em **Criar sala**.
3. Mande o convite ou o código de 6 números. Quem recebe abre o convite, ou escreve o código na página inicial e clica em **Entrar**.
4. Abram uma chamada de voz, porque o jogo não tem voz. Use fone: é pelo som que se percebe a máquina.
5. Quando todos clicarem em **Pronto**, a expedição começa. Ninguém entra no meio.

Quem cair da conexão tem 2 minutos para voltar, na mesma aba. As melhorias ficam salvas no navegador de cada um.

O link público pode estar numa versão mais antiga que a desta pasta.

## Controles

| Tecla | O que faz |
|---|---|
| `W` `A` `S` `D` | andar |
| `Shift` | correr, com barulho |
| `C` | agachar, quase sem som |
| `Espaço` | pular; a queda faz barulho |
| `E` | interagir; algumas ações pedem para segurar |
| `G` | largar o Núcleo, sair do guincho ou da nave |
| `I` | abrir a mochila e largar itens |
| `R` | recarregar a arma |
| `V` | respirar uma cápsula de ar da mochila |
| `F` | guardar ou sacar a arma; sem ela, anda mais rápido |
| Botão esquerdo | atirar |
| Botão esquerdo, segurado | com a matraca, atira sem parar até o pente acabar |
| Botão direito | segurar para mirar: o tiro vai reto e a pessoa anda devagar |
| T | pôr a isca na mão, com o arco à vista; o botão esquerdo lança e T guarda |
| `Q` | acenar |
| Botão do meio ou `X` | marcar para os amigos o que está na mira, por 8 s |
| `B` | ligar ou desligar o tremor e o balanço da câmera; desligado, a imagem também entorta bem menos perto da Maré |
| `-` e `=` | sensibilidade do mouse |
| `Esc` | soltar o mouse |

## Rodar neste computador

Precisa do Node.js 24. No PowerShell, dentro desta pasta:

```powershell
npm install
npm run build
npm start
```

Abra http://127.0.0.1:47311. Assim, o jogo só existe neste computador. `Ctrl+C` encerra.

Para mexer no código, use `npm run dev` e abra http://127.0.0.1:47310. A página se atualiza sozinha, mas mudanças em `server/` ou `shared/` pedem para reiniciar o comando. Com `?debug=1` no endereço aparecem as medidas e os atalhos `1` a `7`, só para teste; o `7` traz a Maré para daqui a no máximo 15 segundos.

`npm test` roda os testes.

## Rede local

Para jogar com outro computador da mesma casa, sem internet:

1. Compile e abra o jogo para a rede:

   ```powershell
   npm run build
   $env:HOST = '0.0.0.0'; npm start
   ```

2. O Windows pode perguntar se o Node.js pode usar a rede. Permita só em **redes privadas**.
3. Descubra o endereço deste computador. É o número parecido com `192.168.0.12`:

   ```powershell
   ipconfig | Select-String IPv4
   ```

4. No outro computador, abra `http://ENDEREÇO:47311`, com o número do passo 3.
5. Ao terminar, use `Ctrl+C` e feche a janela do PowerShell. O jogo volta a existir só neste computador.

Não abra portas no roteador. Para quem está em outra casa, use o link público.

## Publicar uma versão nova

O link público fica no Railway, no projeto `horizonte`. Ele **não** se atualiza sozinho, e cada publicação depende do OK de Renan.

1. Confira que `npm test` e `npm run build` passam.
2. Espere não haver ninguém jogando: publicar derruba as partidas, porque as salas só existem na memória.
3. Use uma cópia limpa do commit, sem `node_modules`, `fotos` e `registros`, ligada ao projeto e ao serviço `horizonte`, e rode `railway up` nela.
4. Abra o link, crie uma sala e comece uma partida.

O servidor lê de fora a porta (`PORT`) e o endereço (`HOST`), que já estão definidos lá.

## Registros das partidas

Cada partida terminada neste computador grava um arquivo em `registros/`, sem nome, endereço ou identificação de ninguém. As pessoas são `J1` a `J4`. Os campos mais úteis:

| Campo | O que diz |
|---|---|
| `motivo` | `decolagem`, `mare` ou `todos-perdidos` |
| `duracaoSeg`, `planetaMin` | quanto durou para o grupo e quanto passou no planeta |
| `nucleoExtraido` | se o Núcleo saiu na nave |
| `jogadores[].segPorCamada`, `arGasto` | onde cada um passou o tempo e quanto ar gastou |
| `resumo.grupo` | segundos com o grupo junto e separado |
| `resumo.quedasPorMaquina`, `quedasPorAr`, `socorros` | o que derrubou as pessoas e quantas foram levantadas |

Os do link público ficam no servidor de lá e somem a cada publicação.

`node ferramentas/robos.js teste --partidas 20` simula partidas com robôs e mostra uma tabela. Serve para medir dificuldade, não diversão.

## Problemas comuns

| O que acontece | O que fazer |
|---|---|
| "Não encontrado. Se for a página inicial..." | Rode `npm run build` antes de `npm start`. |
| `EADDRINUSE` | O jogo já está aberto em outra janela. Feche a outra ou use `$env:PORT = '47320'; npm start`. |
| O outro computador não abre a página | Confira se os dois estão na mesma rede e se a rede está como **Privada** no Windows. Veja também se o Node.js está permitido em Firewall do Windows, Permitir um aplicativo. |
| O código não entra | A sala some depois de 5 minutos vazia, e também quando o servidor reinicia. Crie outra. |
| "O grupo já está no vale" | A expedição já começou. Dá para entrar quando o grupo voltar à base. |
| Sem som | Clique na página uma vez: o navegador só libera o som depois de um clique ou tecla. |
| Imagem lenta | Feche outras abas pesadas e veja se a aceleração de hardware do navegador está ligada. |
| O mouse não gira a câmera | Clique na tela do jogo. Logo depois do `Esc`, o navegador pode levar um segundo para aceitar. |

## Armas

Na base, cada um escolhe a sua, sem custo: a **lançadora**, de 8 tiros pesados em pentes de 4; a **matraca**, automática, com 50 balas em pentes de 10; ou a **agulha**, de precisão e com luneta, com 4 balas em pentes de 2, em que duas matam a máquina e uma mata um sifão, em qualquer tamanho de grupo. O pente vazio troca sozinho, e `R` troca antes. Pelo vale há caixas de munição, em lugares que mudam a cada partida: `E` põe as balas direto na reserva da arma na mão (`municoes` e `porPonto`). Os números das três estão em `armas`, em `shared/config.js`. Para medir com robôs: `node ferramentas/robos.js <nome> --arma matraca`.

## Gráficos

A tela de entrada e a base têm três níveis (Baixo, Médio e Alto) e a opção de desligar o desfoque de movimento. A escolha fica no navegador de cada um. Se o jogo engasgar, desça um nível.

O caminho da imagem está em `client/pos.js`, a luz do céu em `client/ambiente.js` e os níveis em `client/graficos.js`. Para medir a placa: `node ferramentas/fotos.js <pasta> F3@2.5 --medir`, com `--baixa` ou `--media` para os outros níveis e `--tecnicas` para o custo de cada técnica.

No último quarto do tempo até a Maré, o cenário se desfaz: a curva está em `client/desfazer.js`, as árvores que se soltam em `client/shaders/atmosfera.js` (`SOLTA`), os pedaços das paredes em `client/puxao.js` e a distorção da imagem em `client/shaders/pos.js` (`entortar`). É só aparência: o chão e as colisões não mudam. `--filme` grava 15 s até a Maré e `--sem-balanco` mostra a tecla B desligada.

As texturas de casca, chão e folhas são fotos CC0, com origem e licença em `CREDITOS.md`. Quem as lê ao abrir é `client/imagens.js`; para refazer os arquivos, `node ferramentas/texturas.js <pasta com os originais>`. Somam 1,1 MB e ficam guardadas no navegador depois da primeira visita.

## Missões

Na base, o grupo pode escolher uma de três missões sorteadas, ou descer sem. O progresso é do grupo, e o prêmio vai para cada um que decolar. As oito, com metas por tamanho de grupo e prêmios, estão em `shared/missoes.js`.
