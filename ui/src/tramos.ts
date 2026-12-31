import { colorear, escapar, lenguajeDe } from "./codigo";

/** Más filas de un solo archivo frenan el panel: se avisa y se corta. */
const MAX_FILAS = 1500;
/** Una línea más larga se muestra sin colorear. */
const MAX_LINEA = 2000;

interface Celda {
  n: number;
  html: string;
  clase: "" | "mas" | "menos";
}
type Fila = [Celda | null, Celda | null];

/** Rodea con <mark> el texto entre dos posiciones de un HTML ya coloreado, sin cruzar etiquetas. */
export function resaltar(html: string, desde: number, hasta: number) {
  if (hasta <= desde) return html;
  let i = 0,
    abierta = false,
    salida = "";
  for (const [x] of html.matchAll(/<[^>]*>|&[^;\s]+;|[^]/g)) {
    const etiqueta = x.length > 1 && x[0] === "<";
    const dentro = !etiqueta && i >= desde && i < hasta;
    if (dentro !== abierta) salida += dentro ? "<mark>" : "</mark>";
    abierta = dentro;
    salida += x;
    if (!etiqueta) i++;
  }
  return salida + (abierta ? "</mark>" : "");
}

/** Lo que cambia entre dos líneas: caracteres iguales al principio y al final. */
export function comunes(a: string, b: string): [number, number] | null {
  const max = Math.min(a.length, b.length);
  let i = 0,
    j = 0;
  while (i < max && a[i] === b[i]) i++;
  while (j < max - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  // Un emoji ocupa dos posiciones: no se parte por la mitad.
  if (i && /[\ud800-\udbff]/.test(a[i - 1])) i--;
  if (j && /[\udc00-\udfff]/.test(a.at(-j)!)) j--;
  // Si casi todo es distinto, la marca no aclara nada.
  const iguales = a.slice(0, i).trim().length + a.slice(a.length - j).trim().length;
  return iguales < Math.max(a.trim().length, b.trim().length) * 0.4
    ? null
    : [i, j];
}

const celda = (c: Celda | null, signo: boolean) =>
  c
    ? `<span class="cx-n ${c.clase}">${c.n}</span><span class="cx-t ${c.clase}">${
        signo ? `<i>${{ mas: "+", menos: "−", "": " " }[c.clase]}</i>` : ""
      }${c.html || " "}</span>`
    : '<span class="cx-n vacio"></span><span class="cx-t vacio"></span>';

/** Los tramos de un diff como filas, en dos columnas (antes y después) o en una. */
export function comparar(diff: string, ruta: string, dos: boolean) {
  const lenguaje = lenguajeDe(ruta);
  const pintar = (t: string) =>
    lenguaje && t.length <= MAX_LINEA ? colorear(t, lenguaje) : escapar(t);
  // Los finales de línea de Windows no se ven, pero ocuparían sitio al comparar.
  const lineas = diff.replace(/\n$/, "").split(/\r?\n/);
  let salida = "",
    filas = 0,
    finA = 1,
    finB = 1,
    i = 0;
  while (i < lineas.length && filas < MAX_FILAS) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(lineas[i++]);
    if (!m) continue;
    let faltanA = +(m[2] ?? 1),
      faltanB = +(m[4] ?? 1);
    // Con cero líneas, Git indica la anterior al cambio.
    let a = +m[1] + (faltanA ? 0 : 1),
      b = +m[3] + (faltanB ? 0 : 1);
    const quietas = a - finA;
    // Si las dos cuentas no coinciden son ediciones sucesivas, y el número engañaría.
    if (quietas > 0 && quietas === b - finB)
      salida += `<div class="cx-salto">${quietas === 1 ? "1 línea sin cambios" : quietas + " líneas sin cambios"}</div>`;
    else if (salida) salida += '<div class="cx-salto">Otra parte del archivo</div>';

    const lista: Fila[] = [];
    let menos: string[] = [],
      mas: string[] = [];
    const cerrar = () => {
      for (let k = 0; k < Math.max(menos.length, mas.length); k++) {
        const x = menos[k],
          y = mas[k];
        let hx = x === undefined ? "" : pintar(x),
          hy = y === undefined ? "" : pintar(y);
        const c =
          x !== undefined && y !== undefined && Math.max(x.length, y.length) <= MAX_LINEA
            ? comunes(x, y)
            : null;
        if (c) {
          hx = resaltar(hx, c[0], x.length - c[1]);
          hy = resaltar(hy, c[0], y.length - c[1]);
        }
        lista.push([
          x === undefined ? null : { n: a++, html: hx, clase: "menos" },
          y === undefined ? null : { n: b++, html: hy, clase: "mas" },
        ]);
      }
      menos = [];
      mas = [];
    };
    while (i < lineas.length && (faltanA > 0 || faltanB > 0) && filas + lista.length < MAX_FILAS) {
      const l = lineas[i++];
      if (l[0] === "-") {
        menos.push(l.slice(1));
        faltanA--;
      } else if (l[0] === "+") {
        mas.push(l.slice(1));
        faltanB--;
      } else if (l[0] !== "\\") {
        cerrar();
        const html = pintar(l.slice(1));
        lista.push([{ n: a++, html, clase: "" }, { n: b++, html, clase: "" }]);
        faltanA--;
        faltanB--;
      }
      // Un bloque enorme de altas o bajas también cuenta para el límite.
      if (menos.length + mas.length >= MAX_FILAS) break;
    }
    cerrar();
    filas += lista.length;
    finA = a;
    finB = b;
    if (dos) {
      for (const [x, y] of lista) salida += celda(x, false) + celda(y, false);
      continue;
    }
    // En una columna, lo quitado va junto y antes de lo añadido.
    let altas = "";
    for (const [x, y] of lista) {
      if (y && !y.clase) {
        salida += altas + celda(y, true);
        altas = "";
        continue;
      }
      if (x) salida += celda(x, true);
      if (y) altas += celda(y, true);
    }
    salida += altas;
  }
  if (filas >= MAX_FILAS)
    salida += '<div class="cx-salto">El archivo tiene más cambios de los que se muestran aquí</div>';
  return salida;
}
