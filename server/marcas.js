// O que a pessoa está apontando. Puro: recebe o olhar e o que existe, devolve um alvo. Não avisa bicho nenhum.
import { MEDIDAS, cobertoPor } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { OBSTACULOS, altura } from '../shared/terreno.js';

const { marca: MARCA, vale: VALE } = CONFIG;
const PASSO = 0.5;
const ATRAS_DO_CHAO = 1.5; // quem mira num item no chão quase sempre acerta o chão antes

/** Metros até a reta entrar num tronco, numa pedra ou numa parede, ou Infinity. */
function ateObstaculo(olho, dir) {
  const a = dir.x ** 2 + dir.z ** 2;
  if (a < 1e-9) return Infinity;
  let menor = Infinity;
  for (const o of OBSTACULOS) {
    const [ox, oz] = [olho.x - o.x, olho.z - o.z];
    const b = ox * dir.x + oz * dir.z;
    const delta = b * b - a * (ox * ox + oz * oz - o.raio * o.raio);
    if (delta < 0) continue;
    const t = (-b - Math.sqrt(delta)) / a;
    if (t >= 0 && t < menor && olho.y + dir.y * t < (o.topo ?? Infinity)) menor = t;
  }
  return menor;
}

/** Metros até o chão, um telhado ou a encosta do lado, ou Infinity. */
function ateChao(olho, dir, limite) {
  const bate = (t) => {
    const [x, y, z] = [olho.x + dir.x * t, olho.y + dir.y * t, olho.z + dir.z * t];
    if (Math.abs(x) > VALE.meiaLargura + 1) return true;
    const acima = y - altura(z);
    return acima <= 0 || (acima < MEDIDAS.altura && cobertoPor(x, z) !== null);
  };
  if (bate(0)) return Infinity; // já debaixo de um teto: só valem as coisas e as paredes
  for (let t = PASSO; t <= limite; t += PASSO) {
    if (!bate(t)) continue;
    let [de, ate] = [t - PASSO, t];
    for (let i = 0; i < 6; i++) {
      const meio = (de + ate) / 2;
      if (bate(meio)) ate = meio;
      else de = meio;
    }
    return ate;
  }
  return Infinity;
}

/** De dentro da cabana a conta do teto não serve: só o chão, fora do telhado. */
function ateChaoDeDentro(olho, dir) {
  if (dir.y >= 0) return Infinity;
  for (let t = PASSO / 2; t <= MARCA.alcance; t += PASSO / 2) {
    if (olho.y + dir.y * t <= altura(olho.z + dir.z * t)) return t;
  }
  return Infinity;
}

/**
 * @param {{x:number,y:number,z:number}} olho
 * @param {{rotY:number, rotX:number}} olhar
 * @param {{tipo:string, alvo?:string, x:number, y:number, z:number, raio:number}[]} coisas  y: o meio, no mundo
 * @returns {{tipo:string, alvo?:string, x:number, y:number, z:number}|null} null se só há céu
 */
export function apontar(olho, { rotY, rotX }, coisas) {
  const reto = Math.cos(rotX);
  const dir = { x: -Math.sin(rotY) * reto, y: Math.sin(rotX), z: -Math.cos(rotY) * reto };
  const dentro = cobertoPor(olho.x, olho.z) !== null;
  const parede = Math.min(MARCA.alcance, ateObstaculo(olho, dir));
  const chao = dentro ? ateChaoDeDentro(olho, dir) : ateChao(olho, dir, parede);
  const fim = Math.min(parede, chao);

  let melhor = null;
  let menorDesvio = Infinity;
  for (const c of coisas) {
    const [dx, dy, dz] = [c.x - olho.x, c.y - olho.y, c.z - olho.z];
    const ao = dx * dir.x + dy * dir.y + dz * dir.z;
    if (ao <= 0 || ao > fim + c.raio + (chao < parede ? ATRAS_DO_CHAO : 0)) continue;
    const erro = Math.hypot(dx - dir.x * ao, dy - dir.y * ao, dz - dir.z * ao) - c.raio;
    if (erro > MARCA.folga + MARCA.folgaPorM * ao) continue;
    const desvio = Math.max(0, erro) / ao + ao * 1e-6; // empatou, vale a mais perto
    if (desvio < menorDesvio) [melhor, menorDesvio] = [c, desvio];
  }
  if (melhor) return melhor;
  if (fim >= MARCA.alcance) return null;

  const [x, y, z] = [olho.x + dir.x * fim, olho.y + dir.y * fim, olho.z + dir.z * fim];
  const cabana = cobertoPor(x, z, 0.6);
  if (cabana && !dentro) return { tipo: 'cabana', alvo: cabana.id, x: cabana.x, y: altura(cabana.z) + MEDIDAS.altura, z: cabana.z };
  return { tipo: 'chao', x, y: Math.max(y, altura(z)), z };
}
