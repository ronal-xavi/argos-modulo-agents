// Vestuario de la Oficina: trajes de los robots, temas y decoración.
// Cada traje se dibuja sobre el robot de 40 unidades de ancho.

/** Pinta una pieza rectangular, con esquinas redondeadas si lleva radio. */
export type Pincel = (
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  radio?: number,
) => void;
export interface Medidas {
  /** Lo alto de la cabeza. */
  h: number;
  /** Lo alto del cuerpo. */
  b: number;
  /** Mira al frente. */
  f: boolean;
  /** Tiempo en milisegundos. */
  t: number;
  texto: (
    frase: string,
    x: number,
    y: number,
    color: string,
    cuerpo: number,
  ) => void;
}
export interface Traje {
  nombre: string;
  frase: string;
  detras?: (p: Pincel, m: Medidas) => void;
  encima: (p: Pincel, m: Medidas) => void;
}
export interface Tema {
  nombre: string;
  trajes: string[];
  jefe?: string;
}

const doble = (
  p: Pincel,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  r?: number,
) => {
  p(x, y, w, h, color, r);
  p(40 - x - w, y, w, h, color, r);
};
const bufanda = (p: Pincel, h: number, uno: string, dos: string) => {
  p(8, h + 22, 24, 5, uno, 2);
  for (const x of [11, 18, 25]) p(x, h + 22, 3, 5, dos);
  p(24, h + 26, 6, 9, uno, 1);
  p(24, h + 31, 6, 2, dos);
};
const capa = (
  p: Pincel,
  b: number,
  t: number,
  color: string,
  forro: string,
) => {
  const v = Math.sin(t / 420) * 1.2;
  p(3 - v, b - 2, 34 + v * 2, 17, color, 3);
  p(5 - v, b + 11, 30 + v * 2, 3, forro, 1);
};
const barba = (p: Pincel, h: number, color: string) => {
  p(8, h + 16, 24, 6, color, 3);
  p(12, h + 20, 16, 6, color, 3);
  p(17, h + 18, 6, 1.6, "#b0524a");
};
const estrella = (p: Pincel, x: number, y: number, color: string) => {
  p(x + 1, y, 1.4, 3.4, color);
  p(x, y + 1, 3.4, 1.4, color);
};

export const trajes: Record<string, Traje> = {
  noel: {
    nombre: "Papá Noel",
    frase: "¡Jo, jo, jo! Hola, jefe.",
    encima(p, { h, f }) {
      p(8, h - 8, 24, 7, "#d6303a", 3);
      p(12, h - 13, 19, 7, "#d6303a", 3);
      p(20, h - 15, 14, 5, "#b7222d", 2);
      p(31, h - 13, 7, 7, "#fff", 3.5);
      p(5, h - 3, 30, 6, "#fff", 3);
      if (f) barba(p, h, "#fff");
    },
  },
  reno: {
    nombre: "Reno",
    frase: "¡Listo para el trineo, jefe!",
    encima(p, { h, f }) {
      doble(p, 9, h - 10, 3, 11, "#8a5a34", 1);
      doble(p, 4, h - 8, 6, 3, "#8a5a34", 1);
      doble(p, 4, h - 13, 3, 6, "#8a5a34", 1);
      doble(p, 11, h - 13, 4, 3, "#8a5a34", 1);
      doble(p, 1, h + 3, 6, 5, "#a9713f", 2);
      if (f) p(16.5, h + 11, 7, 6, "#ff4038", 3);
      if (f) p(18, h + 12, 2, 1.6, "#ffd0cb");
      bufanda(p, h, "#2f8f55", "#f5e9c8");
    },
  },
  elfo: {
    nombre: "Duende",
    frase: "¡Los regalos van en camino, jefe!",
    encima(p, { h }) {
      p(9, h - 8, 22, 8, "#2f9e58", 3);
      p(14, h - 13, 15, 7, "#2f9e58", 3);
      p(22, h - 16, 10, 5, "#237b43", 2);
      p(31, h - 15, 5, 5, "#ffd34d", 2.5);
      for (let x = 6; x < 34; x += 7)
        p(x, h - 3, 7, 5, x % 2 ? "#d6303a" : "#fff", 1);
      doble(p, 1, h + 7, 5, 4, "#ffd9b0", 2);
      doble(p, 0, h + 5, 3, 3, "#ffd9b0", 1);
      p(9, h + 22, 22, 4, "#d6303a", 2);
      for (const x of [12, 19, 26]) p(x, h + 25, 3, 3, "#ffd34d", 1.5);
    },
  },
  nieve: {
    nombre: "Muñeco de nieve",
    frase: "Qué rico el aire acondicionado, jefe.",
    encima(p, { h, f }) {
      p(6, h - 3, 28, 4, "#22253a", 1);
      p(11, h - 14, 18, 12, "#22253a", 1);
      p(11, h - 6, 18, 3, "#d6303a");
      if (f) p(18, h + 11, 10, 3, "#ff8a2a", 1);
      if (f) p(18, h + 14, 5, 1.4, "#ff8a2a");
      bufanda(p, h, "#3a78d6", "#fff");
    },
  },
  fiesta: {
    nombre: "Fiesta",
    frase: "¡Feliz año, jefe!",
    encima(p, { h, f, t }) {
      p(11, h - 5, 18, 6, "#ff5fa2", 1);
      p(14, h - 10, 12, 5, "#ffd34d", 1);
      p(17, h - 15, 6, 5, "#4cc9f0", 1);
      p(16, h - 19, 8, 5, "#fff", 2.5);
      if (f)
        p(23, h + 14, 6 + Math.abs(Math.sin(t / 500)) * 9, 3, "#ffd34d", 1);
    },
  },
  gala: {
    nombre: "Gala",
    frase: "¡Un brindis por el equipo, jefe!",
    encima(p, { h, b }) {
      p(6, h - 3, 28, 4, "#d9a520", 1);
      p(11, h - 14, 18, 12, "#ffcf45", 1);
      p(11, h - 6, 18, 3, "#22253a");
      p(13, h - 13, 2, 5, "#fff3b8");
      doble(p, 13, h + 23, 6, 5, "#d6303a", 1);
      p(18, h + 24, 4, 3, "#8f1c25");
      p(32, b - 1, 4, 6, "#fff6cf", 1);
      p(33.4, b + 5, 1.4, 5, "#fff6cf");
    },
  },
  anteojos: {
    nombre: "Año nuevo",
    frase: "¡Este año, cero bugs, jefe!",
    encima(p, { h, f, t, texto }) {
      const v = Math.sin(t / 260);
      doble(p, 12, h - 7, 1.6, 8, "#c9cede");
      estrella(p, 10 + v, h - 11, "#ffd34d");
      estrella(p, 26 + v, h - 11, "#ff5fa2");
      p(8, h - 1, 24, 3, "#7a5cff", 1);
      if (!f) return;
      const hoy = new Date();
      texto(
        String(hoy.getFullYear() + (hoy.getMonth() > 5 ? 1 : 0)),
        20,
        h + 13.5,
        "#ffd34d",
        11,
      );
    },
  },
  bruja: {
    nombre: "Bruja",
    frase: "Este código lo arreglo con magia, jefe.",
    encima(p, { h }) {
      p(10, h - 8, 20, 7, "#4a2a78", 2);
      p(14, h - 13, 13, 6, "#4a2a78", 2);
      p(18, h - 17, 11, 5, "#3a2062", 2);
      p(27, h - 17, 6, 3, "#3a2062", 1);
      p(10, h - 5, 20, 3, "#ff8f2e");
      p(17, h - 6, 6, 5, "#ffd34d", 1);
      p(18.5, h - 4.6, 3, 2.2, "#4a2a78");
      p(2, h - 2, 36, 4, "#3a2062", 2);
    },
  },
  calabaza: {
    nombre: "Calabaza",
    frase: "¿Truco o commit, jefe?",
    encima(p, { h, f }) {
      p(18, h - 8, 5, 7, "#4f8a3c", 1);
      p(22, h - 7, 6, 3, "#6fb04f", 1);
      p(5, h - 3, 30, 7, "#f08a24", 4);
      doble(p, 4, h + 1, 5, 20, "#f08a24", 2);
      p(6, h + 17, 28, 6, "#e07a18", 3);
      for (const x of [12, 19.4, 27]) p(x, h - 3, 1.4, 6, "#b95c0d");
      if (f) for (const x of [13, 18, 23]) p(x, h + 14, 4, 2, "#ffd34d");
    },
  },
  vampiro: {
    nombre: "Vampiro",
    frase: "Trabajo mejor de noche, jefe.",
    detras: (p, { b, t }) => capa(p, b, t, "#241431", "#c22e3c"),
    encima(p, { h, f }) {
      p(6, h - 3, 28, 6, "#1d1726", 3);
      if (f) p(17, h + 1, 6, 4, "#1d1726", 1);
      doble(p, 3, h + 18, 6, 9, "#c22e3c", 1);
      if (f) doble(p, 15, h + 14, 2, 3.4, "#fff", 0.6);
    },
  },
  momia: {
    nombre: "Momia",
    frase: "Llevo siglos en esta tarea, jefe.",
    encima(p, { h, b, t }) {
      for (const [y, x] of [
        [-2, 6],
        [1.5, 7],
        [17, 7],
        [20.5, 6],
      ])
        p(x, h + y, 40 - x * 2, 3, "#efe6cf", 1);
      for (const y of [0.6, 4, 19.4]) p(8, h + y, 24, 0.8, "#b9ab8a");
      doble(p, 6, h + 4, 4, 14, "#e2d6b8", 1);
      p(8, b + 4, 24, 3, "#efe6cf", 1);
      p(30, h + 20, 3, 10 + Math.sin(t / 500) * 1.5, "#efe6cf", 1);
    },
  },
  pirata: {
    nombre: "Pirata",
    frase: "¡Arrr, jefe! Rumbo a producción.",
    encima(p, { h, f }) {
      p(12, h - 13, 16, 6, "#1c1e30", 3);
      p(7, h - 9, 26, 8, "#1c1e30", 3);
      p(3, h - 4, 34, 5, "#1c1e30", 2);
      p(4, h - 0.4, 32, 1.4, "#ffcf45");
      p(16.5, h - 10, 7, 5, "#fff", 2);
      p(18, h - 6, 4, 2, "#fff");
      p(18, h - 8.4, 1.4, 1.6, "#1c1e30");
      p(20.8, h - 8.4, 1.4, 1.6, "#1c1e30");
      if (!f) return;
      p(8, h + 5, 24, 1.6, "#05070f");
      p(21, h + 5, 8, 8, "#05070f", 2);
    },
  },
  vaquero: {
    nombre: "Vaquero",
    frase: "Howdy, jefe. Domando este código.",
    encima(p, { h }) {
      p(10, h - 11, 20, 9, "#9a6433", 3);
      p(18, h - 12, 4, 4, "#7c4d24", 1);
      p(10, h - 5, 20, 3, "#5b3516");
      p(1, h - 2, 38, 4, "#9a6433", 2);
      doble(p, 0, h - 5, 5, 5, "#9a6433", 2);
      p(8, h + 22, 24, 4, "#d6303a", 1);
      p(13, h + 26, 14, 3, "#d6303a", 1);
      p(17, h + 29, 6, 2, "#d6303a", 1);
    },
  },
  vikingo: {
    nombre: "Vikingo",
    frase: "¡Por Odín, jefe, a compilar!",
    encima(p, { h, f }) {
      doble(p, 2, h - 6, 6, 5, "#f1e4c3", 1);
      doble(p, 1, h - 12, 4, 7, "#f1e4c3", 1);
      doble(p, 3, h - 14, 2, 3, "#d8c69a", 1);
      p(6, h - 7, 28, 10, "#9aa7bb", 5);
      p(18, h - 8, 4, 11, "#d3b15a", 1);
      p(6, h + 1, 28, 3, "#d3b15a", 1);
      if (f) barba(p, h, "#d9782e");
    },
  },
  ninja: {
    nombre: "Ninja",
    frase: "Usted no me vio, jefe.",
    detras: (p, { b }) => {
      p(31, b - 9, 3, 12, "#c22e3c", 1);
      p(29, b - 1, 7, 2, "#d3b15a");
    },
    encima(p, { h, t }) {
      const v = Math.sin(t / 300) * 1.5;
      p(33, h + 1, 7, 2.4, "#c22e3c", 1);
      p(34, h + 3 + v, 6, 2.4, "#c22e3c", 1);
      p(5, h - 2, 30, 5, "#262b47", 3);
      p(6, h + 1, 28, 3.4, "#c22e3c");
      p(14, h + 0.6, 12, 4, "#cbd3e2", 1);
      p(6, h + 15, 28, 8, "#262b47", 3);
    },
  },
  mago: {
    nombre: "Mago",
    frase: "¡Abracadabra! Compila, jefe.",
    detras(p, { b, t }) {
      p(35, b - 14, 2.4, 29, "#8a5a34", 1);
      p(33.4, b - 18, 6, 6, Math.sin(t / 400) > 0 ? "#7df0ff" : "#4cc9f0", 3);
    },
    encima(p, { h, f }) {
      p(9, h - 8, 22, 8, "#3454c8", 2);
      p(13, h - 13, 14, 6, "#3454c8", 2);
      p(16, h - 18, 9, 6, "#2a43a3", 2);
      p(4, h - 2, 32, 4, "#2a43a3", 2);
      estrella(p, 12, h - 6, "#ffd34d");
      estrella(p, 22, h - 9, "#ffd34d");
      estrella(p, 18, h - 15, "#ffd34d");
      if (f) barba(p, h, "#e8ecf6");
    },
  },
  unicornio: {
    nombre: "Unicornio",
    frase: "¡Hoy todo brilla, jefe!",
    encima(p, { h }) {
      p(17, h - 6, 6, 6, "#ffd34d", 1);
      p(18, h - 11, 4, 5, "#ffe58a", 1);
      p(19, h - 15, 2, 4, "#fff3b8");
      doble(p, 7, h - 5, 5, 6, "#fff", 2);
      doble(p, 8.4, h - 3.6, 2.2, 3, "#ff9ecb", 1);
      [
        "#ff5f6d",
        "#ffb84d",
        "#ffe75a",
        "#5fdc8c",
        "#5ab4ff",
        "#b57bff",
      ].forEach((c, i) => p(30 + (i % 2), h - 2 + i * 4, 6, 5, c, 2));
    },
  },
  rey: {
    nombre: "Realeza",
    frase: "Con su venia, jefe.",
    detras: (p, { b, t }) => capa(p, b, t, "#a3243b", "#fff"),
    encima(p, { h }) {
      p(8, h - 5, 24, 6, "#ffcf45", 1);
      doble(p, 8, h - 10, 4, 6, "#ffcf45", 1);
      p(18, h - 12, 4, 8, "#ffcf45", 1);
      doble(p, 13.4, h - 8, 3, 4, "#ffcf45", 1);
      doble(p, 11, h - 3, 3, 3, "#4cc9f0", 1);
      p(18.5, h - 3, 3, 3, "#ff4f6d", 1);
      p(7, h + 22, 26, 5, "#fff", 2);
      for (const x of [11, 19, 27]) p(x, h + 24, 1.6, 1.6, "#22253a");
    },
  },
  heroe: {
    nombre: "Superhéroe",
    frase: "¡Ningún bug escapará, jefe!",
    detras: (p, { b, t }) => capa(p, b, t, "#e23845", "#b3202d"),
    encima(p, { h, b, f }) {
      p(20, h - 5, 9, 5, "#1d2340", 2);
      p(8, h - 2, 24, 4, "#1d2340", 2);
      if (f) {
        doble(p, 6, h + 5, 5, 8, "#3a6cf0", 2);
        p(18, h + 7, 4, 3, "#3a6cf0", 1);
        p(9, h + 4, 22, 2.4, "#3a6cf0", 1);
      }
      p(14, b + 4, 12, 6, "#ffd34d", 2);
      p(19, b + 5, 3, 4, "#e23845");
    },
  },
  astronauta: {
    nombre: "Astronauta",
    frase: "Houston, todo en orden, jefe.",
    detras: (p, { b }) => {
      p(2, b - 2, 36, 13, "#aab4c8", 3);
      p(4, b, 32, 4, "#dfe5ef", 1);
    },
    encima(p, { h, t }) {
      p(1, h - 5, 38, 33, "#9ed8ff38", 12);
      p(5, h - 1, 5, 12, "#ffffff90", 2);
      p(11, h - 3, 7, 2.4, "#ffffff90", 1);
      p(4, h + 24, 32, 4, "#eef2f9", 2);
      p(33, h - 10, 1.6, 8, "#cfd6e4");
      p(31.8, h - 13, 4, 4, Math.sin(t / 350) > 0 ? "#ff4f4f" : "#7a2230", 2);
    },
  },
  chef: {
    nombre: "Chef",
    frase: "Cocinando el release, jefe.",
    encima(p, { h, f }) {
      doble(p, 4, h - 13, 12, 10, "#fff", 5);
      p(12, h - 16, 16, 12, "#fff", 6);
      p(8, h - 5, 24, 7, "#eef1f7", 1);
      p(8, h, 24, 1.4, "#c3cada");
      if (f) doble(p, 12, h + 14, 8, 2.6, "#3a2418", 1);
      p(13, h + 23, 14, 4, "#d6303a", 1);
      p(17, h + 26, 6, 3, "#d6303a", 1);
    },
  },
  detective: {
    nombre: "Detective",
    frase: "El bug estuvo aquí, jefe…",
    encima(p, { h, b }) {
      p(8, h - 9, 24, 9, "#a5824f", 4);
      p(18, h - 11, 4, 3, "#7d5f36", 1);
      for (const x of [12, 19, 26]) p(x, h - 8, 1.6, 7, "#7d5f36");
      p(8, h - 5, 24, 1.4, "#7d5f36");
      p(4, h - 1, 32, 4, "#8f6e40", 2);
      p(31, b + 6, 2.6, 8, "#5b3516", 1);
      p(27.6, b - 3, 9.6, 9.6, "#d3b15a", 4.8);
      p(29.4, b - 1.2, 6, 6, "#c9efff", 3);
    },
  },
  obra: {
    nombre: "Constructor",
    frase: "Zona en obras, jefe. ¡Casco!",
    encima(p, { h, b }) {
      p(7, h - 8, 26, 10, "#ffc531", 5);
      p(17, h - 9, 6, 10, "#ffdf7a", 2);
      p(3, h, 34, 3, "#e5a70f", 1);
      doble(p, 9, b + 2, 5, 9, "#ff7a21", 1);
      doble(p, 9, b + 6, 5, 1.8, "#f3f7a0");
    },
  },
  playa: {
    nombre: "Playa",
    frase: "Cinco minutos y vuelvo del mar, jefe.",
    encima(p, { h, f }) {
      p(10, h - 9, 20, 8, "#f0cf83", 4);
      p(10, h - 4, 20, 2.4, "#ff5fa2");
      p(1, h - 2, 38, 4, "#e3bb63", 2);
      if (f) {
        doble(p, 10, h + 6, 9, 6.4, "#0a0d18", 2);
        p(18, h + 7, 4, 1.6, "#0a0d18");
        doble(p, 12, h + 7, 2.4, 1.6, "#7de3ff");
      }
      [
        "#ff5fa2",
        "#ffd34d",
        "#5fdc8c",
        "#ff8f2e",
        "#b57bff",
        "#ff5fa2",
      ].forEach((c, i) =>
        p(8 + i * 4, h + 22 + (i > 0 && i < 5 ? 1.6 : 0), 4.4, 4.4, c, 2.2),
      );
    },
  },
};

export const temas: Record<string, Tema> = {
  clasico: { nombre: "Clásico", trajes: [] },
  navidad: {
    nombre: "Navidad",
    trajes: ["noel", "reno", "elfo", "nieve"],
    jefe: "noel",
  },
  nuevo: {
    nombre: "Año nuevo",
    trajes: ["fiesta", "anteojos", "gala"],
    jefe: "gala",
  },
  halloween: {
    nombre: "Halloween",
    trajes: ["calabaza", "bruja", "vampiro", "momia"],
    jefe: "bruja",
  },
  aventura: {
    nombre: "Aventureros",
    trajes: ["pirata", "vaquero", "vikingo", "ninja"],
    jefe: "pirata",
  },
  fantasia: {
    nombre: "Fantasía",
    trajes: ["mago", "unicornio", "rey", "heroe"],
    jefe: "rey",
  },
  oficios: {
    nombre: "Oficios",
    trajes: ["astronauta", "chef", "detective", "obra"],
  },
  playa: { nombre: "Playa", trajes: ["playa"], jefe: "playa" },
};
temas.fiesta = {
  nombre: "Fiesta de disfraces",
  trajes: [
    "pirata",
    "mago",
    "astronauta",
    "vikingo",
    "unicornio",
    "chef",
    "ninja",
    "heroe",
    "detective",
  ],
  jefe: "rey",
};

/** Tema de la temporada. */
export function temaDelDia(d = new Date()) {
  const dia = (d.getMonth() + 1) * 100 + d.getDate();
  if (dia === 1231 || dia <= 102) return "nuevo";
  if (dia >= 1201 || dia <= 106) return "navidad";
  return dia >= 1015 && dia <= 1102 ? "halloween" : "clasico";
}

const ruido = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const LUCES = ["#ff5148", "#ffd34d", "#4fdc7c", "#4cb8ff", "#ff7ad1"];
function guirnalda(
  p: Pincel,
  x1: number,
  x2: number,
  y: number,
  t: number,
  colores: string[],
) {
  for (let x = x1, i = 0; x < x2; x += 17, i++) {
    const cae = Math.sin((((x - x1) % 136) / 136) * Math.PI) * 9;
    p(x, y + cae, 17, 1.6, "#1d2a24");
    const viva = (Math.floor(t / 650) + i) % 3 !== 0;
    if (viva)
      p(x + 2, y + cae - 1, 12, 13, colores[i % colores.length] + "40", 6);
    p(
      x + 5,
      y + cae + 2,
      6,
      7,
      colores[i % colores.length] + (viva ? "" : "70"),
      3,
    );
  }
}
/** Decoración pegada a las paredes, detrás de los personajes. */
export function decorar(
  c: CanvasRenderingContext2D,
  p: Pincel,
  tema: string,
  t: number,
) {
  if (tema === "navidad") {
    guirnalda(p, 30, 1500, 46, t, LUCES);
    guirnalda(p, 262, 1060, 524, t, LUCES);
  }
  if (tema === "halloween") {
    guirnalda(p, 30, 1500, 46, t, ["#ff8f2e", "#a05bff"]);
    guirnalda(p, 262, 1060, 524, t, ["#ff8f2e", "#a05bff"]);
  }
  if (tema === "nuevo" || tema === "fiesta" || tema === "playa") {
    for (const [x1, x2, y] of [
      [30, 1500, 44],
      [262, 1060, 522],
    ])
      for (let x = x1, i = 0; x < x2; x += 26, i++) {
        p(x, y, 26, 2, "#fff6cf");
        for (let k = 0; k < 4; k++)
          p(x + 4 + k * 2.4, y + 2 + k * 4, 18 - k * 4.8, 4, LUCES[i % 5]);
      }
  }
  // Lo que pasa tras la ventana del jefe
  c.save();
  c.beginPath();
  c.rect(214, 66, 206, 108);
  c.clip();
  if (tema === "navidad")
    for (let i = 0; i < 46; i++) {
      const y = (ruido(i) * 120 + t * (0.012 + ruido(i + 9) * 0.014)) % 120;
      const lado = 2 + ruido(i + 3) * 2.6;
      p(
        214 + ((ruido(i + 5) * 206 + Math.sin(t / 900 + i) * 7 + 206) % 206),
        60 + y,
        lado,
        lado,
        "#fff",
        lado / 2,
      );
    }
  if (tema === "halloween")
    for (let i = 0; i < 4; i++) {
      const x = 200 + ((ruido(i) * 240 + t * (0.02 + i * 0.006)) % 240),
        y = 84 + i * 17 + Math.sin(t / 400 + i) * 7,
        ala = Math.sin(t / 90 + i) * 4;
      p(x, y, 7, 6, "#160c22", 2);
      p(x - 9, y - 2 + ala, 10, 4, "#160c22", 1);
      p(x + 6, y - 2 + ala, 10, 4, "#160c22", 1);
    }
  if (tema === "nuevo" || tema === "fiesta")
    for (let i = 0; i < 3; i++) {
      const ciclo = t / 1900 + i / 3,
        n = Math.floor(ciclo) * 7 + i,
        k = ciclo % 1;
      const x = 235 + ruido(n) * 165,
        y = 84 + ruido(n + 2) * 45;
      c.globalAlpha = 1 - k;
      for (let r = 0; r < 14; r++) {
        const g = (r / 14) * Math.PI * 2,
          d = Math.sqrt(k) * (r % 2 ? 32 : 20);
        p(
          x + Math.cos(g) * d,
          y + Math.sin(g) * d + k * k * 12,
          3.4,
          3.4,
          LUCES[n % 5 < 0 ? 0 : n % 5],
        );
      }
      c.globalAlpha = 1;
    }
  c.restore();
}
/** Adornos de pie: se ordenan con los personajes. */
export function adornos(
  tema: string,
): { y: number; ver: (p: Pincel, t: number) => void }[] {
  if (tema === "navidad")
    return [
      {
        y: 0.503,
        ver(p, t) {
          const x = 1440,
            y = 515;
          p(x - 36, y - 5, 72, 9, "#1a132480", 4);
          p(x - 7, y - 18, 14, 18, "#7a4a26", 1);
          for (const [w, d] of [
            [78, 24],
            [66, 38],
            [54, 52],
            [42, 66],
            [30, 80],
            [18, 92],
            [8, 100],
          ]) {
            p(x - w / 2, y - d - 6, w, 16, "#1f7a45", 3);
            p(x - w / 2 + 4, y - d - 6, w - 8, 5, "#2f9e58", 2);
          }
          [
            [-26, 26],
            [8, 30],
            [24, 24],
            [-12, 42],
            [16, 46],
            [-20, 52],
            [2, 60],
            [-8, 74],
            [9, 78],
          ].forEach(([dx, d], i) =>
            p(x + dx, y - d, 6, 6, LUCES[(i + Math.floor(t / 700)) % 5], 3),
          );
          p(x - 3, y - 122, 6, 18, "#ffd34d", 1);
          p(x - 9, y - 116, 18, 6, "#ffd34d", 1);
          for (const [dx, w, color, cinta] of [
            [-46, 22, "#d6303a", "#ffd34d"],
            [22, 26, "#3a78d6", "#fff"],
            [-20, 16, "#8e4fd6", "#7de3ff"],
          ] as const) {
            p(x + dx, y - 15, w, 17, color, 1);
            p(x + dx + w / 2 - 2, y - 15, 4, 17, cinta);
            p(x + dx, y - 9, w, 3, cinta);
            p(x + dx + w / 2 - 5, y - 19, 10, 5, cinta, 2);
          }
        },
      },
    ];
  if (tema === "halloween")
    return [
      [1440, 515, 1.25],
      [1392, 520, 0.8],
      [186, 880, 0.95],
      [402, 880, 0.95],
    ].map(([x, y, k]) => ({
      y: y / 1024,
      ver(p, t) {
        const q = (
          dx: number,
          dy: number,
          w: number,
          h: number,
          color: string,
          r?: number,
        ) => p(x + dx * k, y + dy * k, w * k, h * k, color, r);
        const brillo = Math.sin(t / 170 + x) > -0.4 ? "#ffe26a" : "#ffb52e";
        q(-26, -4, 52, 8, "#1a132480", 4);
        q(-4, -46, 8, 12, "#4f8a3c", 2);
        q(-27, -37, 54, 38, "#e07a18", 14);
        q(-14, -37, 28, 38, "#f59a35", 12);
        q(-15, -25, 9, 8, brillo, 1);
        q(6, -25, 9, 8, brillo, 1);
        q(-15, -12, 30, 6, brillo, 1);
        q(-7, -12, 5, 3, "#e07a18");
        q(3, -9, 5, 3, "#e07a18");
      },
    }));
  if (tema === "nuevo" || tema === "fiesta")
    return [1405, 1437, 1468].map((x, i) => ({
      y: 0.5 + i / 1000,
      ver(p, t) {
        const s = Math.sin(t / 900 + i * 2) * 4,
          y = 440 - (i % 2) * 22;
        p(x + 13, y + 34, 1.6, 512 - y - 34, "#ffffff90");
        p(x + s, y, 28, 34, ["#ff5fa2", "#ffd34d", "#4cb8ff"][i], 14);
        p(x + s + 6, y + 6, 5, 9, "#ffffff90", 2);
        p(x + s + 11, y + 33, 6, 4, ["#ff5fa2", "#ffd34d", "#4cb8ff"][i], 1);
      },
    }));
  return [];
}
/** Lo que cae por delante de todos. */
export function caer(p: Pincel, tema: string, t: number) {
  if (tema !== "nuevo" && tema !== "fiesta") return;
  for (let i = 0; i < 70; i++) {
    const y = (ruido(i) * 1000 + t * (0.03 + ruido(i + 4) * 0.03)) % 1000,
      gira = Math.abs(Math.sin(t / 260 + i));
    p(
      ruido(i + 8) * 1536 + Math.sin(t / 800 + i) * 16,
      y,
      2 + gira * 6,
      5,
      LUCES[i % 5] + "d0",
    );
  }
}
