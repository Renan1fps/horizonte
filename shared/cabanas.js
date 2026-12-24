// Os esconderijos: um cômodo com teto, três paredes e a frente aberta. Quem está dentro não é visto do alto.
// Os lugares são fixos, escolhidos longe dos troncos. Não importa terreno.js, que usa este arquivo.

/** Medidas de fora, em metros. A entrada, no meio da frente, deixa passar gente e bicho: abrigo esconde, não tranca. */
export const MEDIDAS = Object.freeze({ largo: 5, fundo: 3.6, altura: 2.6, parede: 0.3, entrada: 2.8 });

/**
 * Cada uma tem o centro em (x, z). `rotY` segue a convenção de todos: 0 olha para -Z, e a entrada fica nessa
 * frente. O piso é o próprio terreno, e o teto fica `MEDIDAS.altura` acima de altura(z) do centro.
 * tipo: 'cabana' de madeira, ou 'casco', um pedaço da nave caída, no Fundo.
 * @type {readonly {id:string, tipo:'cabana'|'casco', x:number, z:number, rotY:number}[]}
 */
export const CABANAS = Object.freeze([
  { id: 'a0', tipo: 'cabana', x: 18, z: 42, rotY: Math.PI / 2 + 0.2 },
  { id: 'a1', tipo: 'cabana', x: -8, z: 100, rotY: -Math.PI / 2 + 0.15 },
  { id: 'a2', tipo: 'cabana', x: -13, z: 146, rotY: -Math.PI / 2 - 0.2 },
  { id: 'a3', tipo: 'cabana', x: 7, z: 205, rotY: Math.PI / 2 - 0.15 },
  { id: 'a4', tipo: 'cabana', x: 13, z: 251.5, rotY: Math.PI / 2 + 0.1 },
  { id: 'a5', tipo: 'cabana', x: 1.5, z: 329.5, rotY: Math.PI / 2 - 0.1 },
  { id: 'a6', tipo: 'casco', x: -3, z: 406, rotY: -Math.PI / 2 + 0.2 },
  { id: 'a7', tipo: 'casco', x: -13, z: 498, rotY: -Math.PI / 2 - 0.15 },
].map(Object.freeze));

/** Do mundo para a cabana: `lado` para a direita de quem olha para fora, `frente` na direção da entrada. */
export function naCabana({ x, z, rotY }, px, pz) {
  const [dx, dz, s, c] = [px - x, pz - z, Math.sin(rotY), Math.cos(rotY)];
  return { lado: dx * c - dz * s, frente: -dx * s - dz * c };
}

/** O contrário de naCabana. */
export function doLado({ x, z, rotY }, lado, frente) {
  const [s, c] = [Math.sin(rotY), Math.cos(rotY)];
  return { x: x + lado * c - frente * s, z: z - lado * s - frente * c };
}

const ALCANCE = Math.hypot(MEDIDAS.largo, MEDIDAS.fundo) / 2;

/** A cabana que cobre esse ponto, com `folga` metros além das paredes, ou null. */
export const cobertoPor = (x, z, folga = 0) => CABANAS.find((cabana) => {
  if (Math.abs(cabana.z - z) > ALCANCE + folga * 1.5) return false;
  const { lado, frente } = naCabana(cabana, x, z);
  return Math.abs(lado) < MEDIDAS.largo / 2 + folga && Math.abs(frente) < MEDIDAS.fundo / 2 + folga;
}) ?? null;

/** As paredes como círculos encostados, do jeito que o resto do vale barra quem passa. `topo` na altura do mundo. */
export function paredes(altura) {
  const raio = MEDIDAS.parede / 2;
  const u = MEDIDAS.largo / 2 - raio;
  const w = MEDIDAS.fundo / 2 - raio;
  const porta = MEDIDAS.entrada / 2 + raio;
  const trechos = [[-u, -w, u, -w], [-u, -w, -u, w], [u, -w, u, w], [-u, w, -porta, w], [porta, w, u, w]];
  return CABANAS.flatMap((cabana) => {
    const topo = altura(cabana.z) + MEDIDAS.altura;
    return trechos.flatMap(([u0, w0, u1, w1]) => {
      const partes = Math.ceil(Math.hypot(u1 - u0, w1 - w0) / 0.35);
      return Array.from({ length: partes + 1 }, (_, i) =>
        Object.freeze({ ...doLado(cabana, u0 + ((u1 - u0) * i) / partes, w0 + ((w1 - w0) * i) / partes), raio, topo }));
    });
  });
}
