// ESQUELETO: a integração é da T12. Cria todos os módulos e desenha a cena vazia.
import { WebGLRenderer } from 'three';
import { criarBase } from './base.js';
import { criarCena } from './cena.js';
import { criarEntidades } from './entidades.js';
import { criarHud } from './hud.js';
import { criarJogador } from './jogador.js';
import { criarRede } from './rede.js';
import { criarSom } from './som.js';

const renderer = new WebGLRenderer({ antialias: true });
document.querySelector('#cena').append(renderer.domElement);

const rede = criarRede({ aoMensagem() {}, aoStatus() {} });
const { scene, camera } = criarCena({ renderer });
criarEntidades({ scene });
criarJogador({ camera, elemento: renderer.domElement, enviar: rede.enviar });
criarHud({ raiz: document.querySelector('#hud') });
criarBase({ raiz: document.querySelector('#base'), aoEntrar() {}, aoPronto() {} });
criarSom();

function ajustarTamanho() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', ajustarTamanho);
ajustarTamanho();

// Os atualizar() entram na T12, quando houver uma Visao para entregar.
renderer.setAnimationLoop(() => renderer.render(scene, camera));
