// Oficina de Agents: ilustración, salas, recorridos y personajes en pixel art.
// Las coordenadas van de 0 a 1 sobre el fondo de 1536 × 1024.
import type { Agent } from "../control";
import { Medidas, trajes } from "./trajes";

export type Sala = "boss" | "meeting" | "cafe" | "desks" | "lounge";
export type Estado = "blocked" | "working" | "done" | "idle";
type Forma = "visor" | "cuernos" | "antena" | "orejas";
type Mira = "frente" | "atras" | "izquierda" | "derecha";
export interface Punto {
  x: number;
  y: number;
  puerta?: boolean;
}
interface Lugar {
  nombre: string;
  rotulo: [number, number];
  centro: Punto;
  /** Cada asiento es [x, y, altura desde la que se llega]. */
  sitios: number[][];
  acceso: Punto[];
  pie?: boolean;
}
/** Lo que necesita el dibujo de quien camina por la oficina. */
interface Andante extends Punto {
  ruta: Punto[];
  sala: Sala;
  mira: Mira;
  traje: string | null;
}
export type Jefe = Andante;
export interface Personaje extends Andante {
  n: number;
  agente: Agent;
  sitio: number;
  llama: boolean;
  enfado: number;
  atento: boolean;
  cargado: boolean;
  temblor: number;
  salto: number;
}

const ICONS: Record<string, string[]> = {
  boss: [
    "..........",
    "#...##...#",
    "##..##..##",
    "##########",
    ".########.",
    ".##.##.##.",
    ".########.",
    "..######..",
    "..........",
  ],
  meeting: [
    "..........",
    ".##.##.##.",
    ".##.##.##.",
    "..........",
    "###.##.###",
    "###....###",
    ".########.",
    "..######..",
    "..........",
  ],
  cafe: [
    "....#.....",
    "..#..#....",
    "...#......",
    ".######...",
    ".##..####.",
    ".##..##.#.",
    ".######.#.",
    "..######..",
    "#########.",
  ],
  desks: [
    "..........",
    ".....##...",
    "..#..#..#.",
    ".#..#....#",
    "#...#.....",
    ".#..#....#",
    "..###...#.",
    "..........",
    "..........",
  ],
  lounge: [
    "..........",
    "..######..",
    ".########.",
    "###.###.##",
    "##...#.###",
    "###.###.##",
    "####..####",
    "###....###",
    "..........",
  ],
  working: [
    "..........",
    "..###.....",
    "..#####...",
    "..#######.",
    "..########",
    "..#######.",
    "..#####...",
    "..###.....",
    "..........",
  ],
  idle: [
    "..........",
    ".###..###.",
    ".###..###.",
    ".###..###.",
    ".###..###.",
    ".###..###.",
    ".###..###.",
    ".###..###.",
    "..........",
  ],
  blocked: [
    "....##....",
    "....##....",
    "...####...",
    "...#..#...",
    "..##..##..",
    "..##..##..",
    ".########.",
    ".###..###.",
    "##########",
  ],
  done: [
    "..........",
    "........##",
    ".......###",
    "......###.",
    ".....###..",
    "##..###...",
    "######....",
    ".####.....",
    "..##......",
  ],
};

export const ROOM_INK: Record<Sala, string> = {
  boss: "#ffca65",
  meeting: "#a8cfff",
  cafe: "#ffd9ab",
  desks: "#b6dfef",
  lounge: "#cdb6ff",
};
export const STATUS_INK: Record<Estado, string> = {
  working: "#60df89",
  idle: "#c0b0fa",
  blocked: "#ffad59",
  done: "#76d6d0",
};

const HEAD = [
  "......hhhhhh......",
  "....hhmmmmmmhh....",
  "...hhmmhhhhmmhh...",
  "...hmmhhhhhhmmh...",
  "..hhmhhhhhhhhmhh..",
  "..hhhhhsssshhhhh..",
  "..hhssllssllsshh..",
  "..hhssosssossshh..",
  "..hpssspssssspah..",
  "...hpspssspsphh...",
  "...hhpphphphhh....",
  "....hhpsssphh.....",
  ".....hhppphh......",
  "......hhhhhh......",
];

const COAT = [
  ".....cccssccc.....",
  "....cbbwwwwbbc....",
  "...cbbbbwwbbbbc...",
  "..cbbddbwbddbbc...",
  "..cbdddbbdddbbc...",
  "..cppddbbddppc...",
];

const PALETTE: Record<string, string> = {
  h: "#2a1b22",
  m: "#634030",
  s: "#e9a16d",
  l: "#f8cb93",
  p: "#bd6f52",
  a: "#ed9f71",
  o: "#251d2c",
  c: "#252537",
  b: "#566585",
  d: "#394459",
  w: "#e5dfe0",
};

function runs(rows: string[], colors: Record<string, string>) {
  return rows.flatMap((row, y) => {
    const segments: [number, number, number, string][] = [];
    for (let x = 0; x < row.length;) {
      const ink = row[x];
      let end = x + 1;
      while (row[end] === ink) end++;
      if (colors[ink]) segments.push([x, y, end - x, colors[ink]]);
      x = end;
    }
    return segments;
  });
}

const bossPixels = runs([...HEAD, ...COAT], PALETTE);
export const iconPixels = Object.fromEntries(
  Object.entries(ICONS).map(([key, rows]) => [key, runs(rows, { "#": "#" })]),
);

export const MW = 1536;
export const MH = 1024;
const PASILLO = 0.686;
/** Margen vacío de arriba de la ilustración, que la vista recorta. */
export const RECORTE = 0.022;
const COLUMNAS = [0.183, 0.327, 0.471, 0.615];
const p = (x: number, y: number): Punto => ({ x, y });
const ENTRADA = [
  p(0.12, 0.451),
  p(0.12, 0.525),
  p(0.079, 0.548),
  p(0.079, PASILLO),
];
const PUERTA = { x: 199, y: 890, w: 181, h: 86 };
export const CALLE = p(-0.046, 0.966);
const ACERA = p(0.188, 0.966);
const UMBRAL: Punto[] = [
  { ...p(0.188, 0.957), puerta: true },
  { ...p(0.188, 0.866), puerta: true },
];
const HALL = [p(0.079, 0.865), ENTRADA[ENTRADA.length - 1]];
export const salas: Record<Sala, Lugar> = {
  boss: {
    nombre: "Tu oficina",
    rotulo: [0.185, 0.071],
    centro: p(0.345, 0.368),
    sitios: [0.2, 0.252, 0.304, 0.148, 0.096].map((x) => [x, 0.368, 0.368]),
    acceso: [p(0.137, 0.451), p(0.137, 0.367)],
    pie: true,
  },
  meeting: {
    nombre: "Sala de reuniones",
    rotulo: [0.519, 0.071],
    centro: p(0.518, 0.369),
    sitios: [
      [0.464, 0.313, 0.36],
      [0.579, 0.314, 0.36],
      [0.461, 0.228, 0.216],
      [0.522, 0.219, 0.207],
      [0.583, 0.228, 0.216],
    ],
    acceso: [p(0.516, 0.451), p(0.516, 0.369)],
  },
  cafe: {
    nombre: "Cafetería",
    rotulo: [0.822, 0.071],
    centro: p(0.776, 0.36),
    sitios: [
      [0.834, 0.324, 0.36],
      [0.727, 0.296, 0.352],
      [0.908, 0.325, 0.361],
      [0.756, 0.296, 0.352],
    ],
    acceso: [p(0.699, 0.451), p(0.699, 0.366), p(0.748, 0.366)],
  },
  desks: {
    nombre: "Programadores",
    rotulo: [0.271, 0.437],
    centro: p(0.371, PASILLO),
    sitios: [0.639, 0.754].flatMap((y) => COLUMNAS.map((x) => [x, y, PASILLO])),
    acceso: ENTRADA,
  },
  lounge: {
    nombre: "Descanso",
    rotulo: [0.835, 0.817],
    centro: p(0.79, 0.775),
    sitios: [
      [0.81, 0.704, 0.747],
      [0.875, 0.704, 0.747],
      [0.926, 0.75, 0.782],
    ],
    acceso: [
      ...ENTRADA,
      p(0.685, PASILLO),
      p(0.685, 0.725),
      p(0.756, 0.725),
      p(0.768, 0.743),
    ],
  },
};
export const JEFE = p(0.202, 0.263);
const AL_ESCRITORIO = [p(0.124, 0.365), p(0.124, 0.255), p(0.179, 0.25)];
/** Camino del jefe a la sala de reuniones o de vuelta a su escritorio. */
export function rutaJefe(aReunion: boolean) {
  const aca = salas.boss.acceso,
    alla = salas.meeting.acceso;
  return aReunion
    ? [
        ...[...AL_ESCRITORIO].reverse(),
        ...[...aca].reverse(),
        ...alla,
        p(0.522, 0.369),
      ]
    : [...[...alla].reverse(), ...aca, ...AL_ESCRITORIO, JEFE];
}

// Sin asiento libre, espera de pie cerca del centro de la sala.
export const lugar = (sala: Sala, sitio: number, n: number) => {
  const s = salas[sala].sitios[sitio];
  if (s) return p(s[0], s[1]);
  const { x, y } = salas[sala].centro;
  return p(x + ((n % 3) - 1) * 0.03, y);
};
function acercarse(sala: Sala, sitio: number): Punto[] {
  const s = salas[sala].sitios[sitio];
  if (!s) return [];
  const [x, , y] = s;
  if (sala === "meeting" && sitio >= 2) {
    const lado = sitio === 4 ? 0.605 : 0.432;
    return [p(lado, 0.36), p(lado, y), p(x, y)];
  }
  return [p(x, y)];
}
export const entrarA = (sala: Sala, sitio: number, n: number) => [
  ...acercarse(sala, sitio),
  lugar(sala, sitio, n),
];
export function ruta(
  de: Sala,
  sitioDe: number,
  a: Sala,
  sitioA: number,
  n: number,
) {
  const salir = acercarse(de, sitioDe).reverse();
  if (de === a) return [...salir, ...entrarA(a, sitioA, n)];
  const ida = salas[de].acceso,
    vuelta = salas[a].acceso;
  let comun = 0;
  while (ida[comun] && ida[comun] === vuelta[comun]) comun++;
  return [
    ...salir,
    ...ida.slice(Math.max(0, comun - 1)).reverse(),
    ...vuelta.slice(comun),
    ...entrarA(a, sitioA, n),
  ];
}
export const llegar = (sala: Sala, sitio: number, n: number) => [
  ACERA,
  ...UMBRAL,
  ...HALL,
  ...(sala === "desks"
    ? entrarA(sala, sitio, n)
    : ruta("desks", -1, sala, sitio, n)),
];
export const marcharse = (sala: Sala, sitio: number, n: number) => [
  ...(sala === "desks"
    ? acercarse(sala, sitio).reverse()
    : ruta(sala, sitio, "desks", -1, n).slice(0, -1)),
  ...[...HALL].reverse(),
  ...[...UMBRAL].reverse(),
  ACERA,
  CALLE,
];

const aspectos: Record<
  Agent,
  { placa: string; luz: string; sombra: string; forma: Forma }
> = {
  Codex: {
    placa: "#dae6ff",
    luz: "#60b7ff",
    sombra: "#6479ad",
    forma: "visor",
  },
  Claude: {
    placa: "#ffd9ab",
    luz: "#ffa063",
    sombra: "#a75659",
    forma: "cuernos",
  },
  OpenCode: {
    placa: "#baf6dc",
    luz: "#56dfad",
    sombra: "#458d79",
    forma: "antena",
  },
  Gemini: {
    placa: "#ead4ff",
    luz: "#bc8bff",
    sombra: "#765da7",
    forma: "orejas",
  },
};
// Oscila entre a y b con el periodo dado.
const vaiven = (t: number, periodo: number, a: number, b: number) =>
  a + ((b - a) * (1 - Math.cos((t / periodo) * Math.PI * 2))) / 2;
const TALLA = 1.62;

export function pieza(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  radio = 0,
) {
  c.fillStyle = color;
  if (!radio) {
    c.fillRect(x, y, w, h);
    return;
  }
  c.beginPath();
  c.roundRect(x, y, w, h, radio);
  c.fill();
}
/** Dibuja una capa del traje: 'detras' del cuerpo o 'encima' de la cabeza. */
function vestir(
  c: CanvasRenderingContext2D,
  id: string | null,
  capa: "detras" | "encima",
  datos: Omit<Medidas, "texto">,
) {
  const traje = id ? trajes[id] : undefined;
  traje?.[capa]?.((...x) => pieza(c, ...x), {
    ...datos,
    texto(frase, x, y, color, cuerpo) {
      c.font = `900 ${cuerpo}px system-ui`;
      c.textAlign = "center";
      c.lineWidth = 2;
      c.strokeStyle = "#18233c";
      c.strokeText(frase, x, y);
      c.fillStyle = color;
      c.fillText(frase, x, y);
    },
  });
}
/** Robot de 40 × 42 unidades con los pies en el origen. */
export function robot(c: CanvasRenderingContext2D, a: Personaje, t: number) {
  const { placa, luz, sombra, forma } = aspectos[a.agente];
  const enCamino = a.ruta.length > 0,
    andando = a.cargado || (enCamino && !a.atento),
    furioso = a.enfado >= 4;
  const sentado =
    !andando &&
    !enCamino &&
    !!salas[a.sala].sitios[a.sitio] &&
    !salas[a.sala].pie;
  const teclea = sentado && a.sala === "desks" && !a.atento && !a.enfado;
  const mira = a.cargado
    ? "frente"
    : andando
      ? a.mira
      : teclea && a.sitio < 4
        ? "atras"
        : "frente";
  const lado = mira === "izquierda" || mira === "derecha",
    frente = mira === "frente";
  const duerme = sentado && a.sala === "lounge" && !a.atento && !a.enfado;
  const alerta = a.llama && !andando;
  const saluda = alerta || (a.atento && !a.enfado) || t < a.salto;
  const cara = "#18233c";
  const paso = t + a.n * 90;
  c.save();
  c.translate(a.x * MW, a.y * MH + 3);
  c.scale(TALLA, TALLA);
  c.translate(-20, -42);
  pieza(c, 5, 38, 30, 4, "#1a132480", 2);
  if (t < a.temblor) c.translate(Math.sin(t / 16) * 1.8, 0);
  if (t < a.salto) c.translate(0, -Math.abs(Math.sin(t / 120)) * 7);
  if (andando) c.translate(0, vaiven(paso, 365, 0, -3));
  else if (!teclea) c.translate(0, vaiven(paso, 2600, 0, -0.8));
  const alto = sentado ? 9 : 3,
    cuerpo = sentado ? 25 : 23;
  const ropa = { h: alto, b: cuerpo, f: frente, t: paso };
  vestir(c, a.traje, "detras", ropa);
  pieza(c, 7, cuerpo - 1, 26, sentado ? 11 : 13, cara, 4);
  pieza(c, 8, cuerpo, 24, sentado ? 9 : 11, sombra, 3);
  if (!sentado || frente) pieza(c, 16, cuerpo + 4, 8, 3, luz, 1);
  pieza(c, 5, cuerpo + 3, 6, 5, placa, 1);
  pieza(
    c,
    29,
    saluda ? vaiven(paso, 880, cuerpo + 3, 14) : cuerpo + 3,
    6,
    5,
    placa,
    1,
  );
  if (sentado) {
    pieza(c, 10, 32, 8, 5, placa, 1);
    pieza(c, 22, 32, 8, 5, placa, 1);
  } else {
    pieza(c, 10, andando ? vaiven(paso, 365, 29, 35) : 32, 7, 7, placa, 1);
    pieza(c, 23, andando ? vaiven(paso, 365, 35, 29) : 32, 7, 7, placa, 1);
  }
  if (teclea) {
    pieza(c, 2, vaiven(paso, 420, 23, 28), 9, 5, placa, 1);
    pieza(c, 29, vaiven(paso, 420, 28, 23), 9, 5, placa, 1);
    c.globalAlpha = vaiven(paso, 420, 0.1, 1);
    pieza(c, 3, 21, 6, 2, luz);
    c.globalAlpha = 1.1 - c.globalAlpha;
    pieza(c, 31, 21, 6, 2, luz);
    c.globalAlpha = 1;
  }
  const adorno: Record<Forma, number[][]> = {
    visor: [
      [4, alto + 6, 4, 10],
      [32, alto + 6, 4, 10],
    ],
    cuernos: [
      [9, alto - 4, 5, 8],
      [26, alto - 4, 5, 8],
    ],
    antena: [
      [19, alto - 4, 2, 7],
      [16, alto - 5, 8, 3],
    ],
    orejas: [
      [6, alto - 3, 5, 9],
      [29, alto - 3, 5, 9],
    ],
  };
  for (const [x, y, w, h] of adorno[forma]) {
    pieza(c, x - 1, y - 1, w + 2, h + 2, cara, 1);
    pieza(c, x, y, w, h, luz, 1);
  }
  pieza(c, 5, alto - 1, 30, 25, cara, 5);
  pieza(c, 7, alto, 26, 21, placa, 4);
  pieza(c, 9, alto + 1, 16, 1.5, "#ffffffb0", 1);
  pieza(c, 8, alto + 18.5, 24, 2.5, sombra + "66", 1);
  const cx = mira === "izquierda" ? 7 : mira === "derecha" ? 17 : 10;
  pieza(c, cx, alto + 4, lado ? 16 : 20, 13, frente || lado ? cara : sombra, 3);
  if (frente) {
    const cierra = duerme || (paso / 100) % 41 < 1.4;
    const w = cierra || forma === "visor" ? 6 : 4,
      h = cierra ? 2 : alerta ? 6 : 4;
    for (const x of [13, 23])
      pieza(
        c,
        x - (w - 4) / 2,
        alto + 8 + (cierra ? 1 : 0),
        w,
        h,
        furioso ? "#ff5b4a" : luz,
        0.6,
      );
    if (furioso) {
      // Cejas fruncidas
      for (const [x, y] of [
        [12, 5],
        [14, 6],
        [16, 7],
        [26, 5],
        [24, 6],
        [22, 7],
      ])
        pieza(c, x, alto + y, 2, 1.6, "#ff5b4a");
      pieza(c, 17, alto + 14, 6, 1.6, "#ff5b4a");
    }
    if (!andando && a.sala === "meeting")
      pieza(
        c,
        20 - vaiven(paso, 590, 1, 3.5),
        alto + 14,
        vaiven(paso, 590, 2, 7),
        1.6,
        luz,
      );
  } else pieza(c, lado ? cx + 5 : 17, alto + 8, 6, 3, luz, 0.6);
  vestir(c, a.traje, "encima", ropa);
  if (teclea && !frente) {
    pieza(c, 9, 29, 22, 10, "#2f1d2a", 3);
    pieza(c, 10, 30, 20, 8, "#543646", 3);
    pieza(c, 12, 30, 16, 5, "#98654e", 2);
  }
  if (sentado && a.sala === "cafe") {
    const y = vaiven(paso, 2600, 28, 17);
    pieza(c, 29, y, 10, 9, cara, 2);
    pieza(c, 30, y + 1, 8, 7, "#fff2c9", 2);
    pieza(c, 38, y + 2, 2.5, 4, "#f3bd7a", 1);
    c.globalAlpha = vaiven(paso, 1100, 0.1, 0.9);
    pieza(c, 33, y - 6, 2, 4, "#fff7dc");
    c.globalAlpha = 1;
  }
  if (furioso)
    for (const [x, d] of [
      [3, 0],
      [33, 350],
    ]) {
      const sube = ((t + d) % 700) / 700;
      c.globalAlpha = 1 - sube;
      pieza(
        c,
        x,
        alto - 4 - sube * 11,
        4 + sube * 3,
        4 + sube * 3,
        "#fff1ec",
        2,
      );
      c.globalAlpha = 1;
    }
  c.textAlign = "center";
  // Globos de expresión
  if (alerta || duerme || (sentado && a.sala === "meeting" && !a.enfado)) {
    const y = duerme ? vaiven(paso, 2600, 2, -6) : -2;
    const texto = alerta
      ? "!"
      : duerme
        ? "Zz"
        : ["·", "··", "···"][Math.floor(paso / 300) % 3];
    c.globalAlpha = alerta ? vaiven(paso, 950, 0.75, 1) : 1;
    pieza(c, 34, y, alerta ? 8 : 14, 10, alerta ? "#c44132" : "#dceaff", 4);
    c.fillStyle = alerta ? "#fff5d7" : "#294066";
    c.font = "700 8px system-ui";
    c.fillText(texto, alerta ? 38 : 41, y + 7.8);
    c.globalAlpha = 1;
  }
  c.restore();
}
export function dibujarJefe(
  c: CanvasRenderingContext2D,
  j: Jefe,
  t: number,
  fondo: HTMLImageElement,
) {
  const u = 3,
    andando = j.ruta.length > 0,
    sentado = !andando && j.sala === "boss";
  c.save();
  c.translate(j.x * MW - 9 * u, j.y * MH - (sentado ? 20 : 25) * u + 3);
  if (andando) c.translate(0, vaiven(t, 365, 0, -3));
  if (!sentado) {
    pieza(c, 3 * u, 24 * u, 12 * u, u, "#30213699", 2);
    pieza(
      c,
      5 * u,
      (andando ? vaiven(t, 365, 18, 20) : 19) * u,
      3 * u,
      5 * u,
      "#293148",
    );
    pieza(
      c,
      10 * u,
      (andando ? vaiven(t, 365, 20, 18) : 19) * u,
      3 * u,
      5 * u,
      "#35425c",
    );
  }
  for (const [x, y, w, color] of bossPixels)
    pieza(c, x * u, y * u, w * u + 0.3, u + 0.3, color);
  if (j.traje) {
    // La cabeza del jefe es algo menor que la de un robot; solo lleva el sombrero.
    c.translate(9 * u, u);
    c.scale(1.25, 1.25);
    c.translate(-20, 0);
    vestir(c, j.traje, "encima", { h: 2, b: 90, f: false, t });
  }
  c.restore();
  // Sus monitores quedan por delante.
  if (sentado) c.drawImage(fondo, 264, 250, 98, 40, 264, 250, 98, 40);
}
export function puertaAbierta(
  c: CanvasRenderingContext2D,
  fondo: HTMLImageElement,
  abre: number,
) {
  if (abre < 0.02) return;
  const { x, y, w, h } = PUERTA,
    medio = w / 2;
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#a77f86");
  g.addColorStop(1, "#4a3c69");
  c.fillStyle = g;
  c.fillRect(x + 6, y + 6, w - 12, h - 8);
  const hoja = medio * (1 - 0.72 * abre);
  c.drawImage(fondo, x, y, medio, h, x, y, hoja, h);
  c.drawImage(fondo, x + medio, y, medio, h, x + w - hoja, y, hoja, h);
}
