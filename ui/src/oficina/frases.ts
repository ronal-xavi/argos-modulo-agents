import type { Sala } from "./dibujo";

export const alguna = <T>(lista: readonly T[]): T =>
  lista[Math.floor(Math.random() * lista.length)];

export type Motivo = "permiso" | "informe" | "fallo";

/** Saludo al pasar el puntero. {t} es el nombre de la conversación. */
export const saludos: Record<Sala | Motivo | "nuevo", string[]> = {
  desks: [
    "Hola jefe, estoy trabajando en «{t}».",
    "Todo bajo control, jefe.",
    "Aquí, dándole a «{t}».",
    "Hola jefe, ya casi lo tengo.",
  ],
  lounge: [
    "Hola jefe, estoy descansando.",
    "Cinco minutitos más, jefe…",
    "Recargando baterías.",
    "¿Eh? ¡No estaba durmiendo!",
  ],
  cafe: [
    "Hola jefe, ¿un cafecito?",
    "Pausa para el café, jefe.",
    "Este café está buenísimo.",
  ],
  meeting: [
    "Hola jefe, estamos en reunión.",
    "Compartiendo ideas, jefe.",
    "Esto pudo ser un correo…",
  ],
  boss: ["Aquí estoy, jefe.", "¿Me llamó, jefe?"],
  permiso: [
    "Jefe, necesito su permiso.",
    "¿Me da luz verde, jefe?",
    "Sin su permiso no puedo seguir.",
  ],
  informe: ["Jefe, le traigo el informe.", "Ya terminé. ¿Lo revisa, jefe?"],
  fallo: ["Jefe, algo salió mal.", "Me trabé, jefe. ¿Me ayuda?"],
  nuevo: ["Hola jefe, ¿qué hacemos hoy?", "Recién llego. ¿Por dónde empiezo?"],
};
/** Comentarios sueltos. No afirman nada sobre el trabajo real. */
export const ocurrencias: Partial<Record<Sala, string[]>> = {
  desks: [
    "¿Quién escribió esto? Ah, fui yo.",
    "Compila, compila…",
    "Un paso a la vez.",
  ],
  lounge: ["Zzz… punto y coma… zzz", "Qué cómodo este sofá."],
  cafe: ["Mmm, recién hecho.", "¿Alguien quiere galletas?"],
  meeting: ["Yo voto por refactorizar.", "¿Se ve mi pantalla?"],
};
/** Cada clic seguido sube un nivel; en el último se va a otra sala. */
export const quejas = [
  ["¿Sí, jefe?", "Dígame, jefe."],
  ["¡Jaja, eso hace cosquillas!", "Je, je… ¿necesita algo?"],
  ["Jefe, me desconcentra…", "Así no avanzo, jefe."],
  ["¡Ya, jefe, en serio!", "¡Deje de picarme!"],
  ["¡GRRR! ¡Una más y me voy!", "¡Último aviso, jefe!"],
];
