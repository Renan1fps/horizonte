# Créditos das texturas e dos sons gravados

Todas são CC0 1.0 (domínio público: uso livre, inclusive comercial, sem obrigação de citar o autor). A licença foi conferida na página de cada uma em 23/12/2026.

| Uso no jogo | Nome | Autor | Página | Licença |
|---|---|---|---|---|
| Casca das árvores | Bark Brown 02 | Rob Tuytel (Poly Haven) | https://polyhaven.com/a/bark_brown_02 | [CC0](https://polyhaven.com/license) |
| Folhas caídas no chão | Leaves Forest Ground | Dario Barresi e Dimitrios Savva (Poly Haven) | https://polyhaven.com/a/leaves_forest_ground | [CC0](https://polyhaven.com/license) |
| Terra, musgo e galhinhos | Forest Ground 01 | Rob Tuytel (Poly Haven) | https://polyhaven.com/a/forrest_ground_01 | [CC0](https://polyhaven.com/license) |
| Folhas das copas | Leaf Set 024 | ambientCG | https://ambientcg.com/a/LeafSet024 | [CC0](https://docs.ambientcg.com/license/) |

Os arquivos em `client/imagens/` são versões reduzidas dessas, feitas por `ferramentas/texturas.js` a partir dos JPG de 1K. Todo o resto (modelos, céu, os outros sons) é gerado pelo próprio jogo.

## Tiros

Da **The Free Firearm Sound Library**, gravada por Ben Jaszczak, Brian Nelson, Kevin Heras e Matthew Nanney: https://opengameart.org/content/the-free-firearm-sound-library. A página diz CC0, e os autores escrevem "CC0 NO RIGHTS RESERVED"; conferido em 23/12/2026.

| Uso no jogo | Gravação | Licença |
|---|---|---|
| Lançadora | espingarda Model 12, `K_17P.wav` | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Matraca | AK-47, `C_31P.wav` | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Agulha | Mosin Nagant, `M_26P.wav` | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

Os arquivos em `client/audio/` são recortes dessas, com mais grave e com o estampido calculado do jogo por baixo, feitos por `ferramentas/tiros.js` e comprimidos em Opus por `ferramentas/comprimir-tiros.js`. O jogo baixa a versão comprimida, e o recorte inteiro, em WAV, só no navegador que não a abrir. Se não carregarem, o jogo usa só o calculado.
