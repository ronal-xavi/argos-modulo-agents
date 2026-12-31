import hljs from "highlight.js/lib/core";

/** Por encima de este tamaño no se colorea, para no frenar la conversación. */
const MAX_COLOR = 60_000;
/** Más líneas de un solo archivo no se leen: se avisa y se corta. */
const MAX_LINEAS = 1500;
const EXTENSIONES: Record<string, string> = {
  yml: "yaml",
  mjs: "javascript",
  cjs: "javascript",
  jsonc: "json",
  toml: "ini",
  env: "ini",
  lock: "ini",
  svg: "xml",
  sh: "bash",
  zsh: "bash",
  shell: "bash",
  console: "bash",
};

export const escapar = (t: string) =>
  t
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/** Lenguaje registrado para un nombre, extensión o archivo. */
export function lenguajeDe(nombre: string) {
  const x = nombre.split(/[/.]/).at(-1)!.toLowerCase();
  const l = EXTENSIONES[x] ?? x;
  return hljs.getLanguage(l) ? l : "";
}
export function colorear(texto: string, lenguaje: string) {
  if (texto.length > MAX_COLOR) return escapar(texto);
  if (lenguaje)
    return hljs.highlight(texto, { language: lenguaje, ignoreIllegals: true })
      .value;
  // Sin lenguaje indicado solo se colorea si el parecido es claro.
  if (texto.length > 6000) return escapar(texto);
  const r = hljs.highlightAuto(texto);
  return r.relevance >= 8 ? r.value : escapar(texto);
}

const copiar = (que: string) =>
  `<button type="button" data-copiar title="Copiar ${que}" aria-label="Copiar ${que}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg></button>`;
export function nombreRuta(ruta: string) {
  const i = ruta.lastIndexOf("/") + 1;
  return `<span class="md-archivo" title="${escapar(ruta)}"><span>${escapar(ruta.slice(0, i))}</span><b>${escapar(ruta.slice(i))}</b></span>`;
}

const esDiff = (t: string) =>
  /^@@ -\d+(?:,\d+)? \+\d+/m.test(t) || /^diff --git /m.test(t);

/** Bloque de código con su cabecera. `lang` puede traer también el archivo. */
export function bloque(texto: string, lang = "") {
  const [primero = "", ...resto] = lang.trim().split(/[\s:]+/);
  if (esDiff(texto) && (!primero || /^(?:diff|patch)$/i.test(primero)))
    return diferencias(texto);
  const archivo =
    [primero, ...resto]
      .map((x) => x.replace(/^(?:title|file|filename)=|["'{}]/g, ""))
      .find((x) => /[/.]\w/.test(x)) ?? "";
  const lenguaje = lenguajeDe(primero) || lenguajeDe(archivo);
  const cabecera = archivo
    ? nombreRuta(archivo)
    : `<span>${escapar(primero || "código")}</span>`;
  const cuerpo =
    lenguaje === "diff"
      ? texto
          .split("\n")
          .map((l) => {
            const clase = l[0] === "+" ? " mas" : l[0] === "-" ? " menos" : "";
            return `<span class="md-linea${clase}">${escapar(l)}\n</span>`;
          })
          .join("")
      : colorear(texto, lenguaje);
  return `<div class="md-codigo${lenguaje === "diff" ? " md-diff" : ""}"><div class="md-lenguaje">${cabecera}</div>${copiar("código")}<pre><code>${cuerpo}</code></pre></div>`;
}

/** Un diff de Git como tarjetas, una por archivo, con sus líneas numeradas. */
export function diferencias(texto: string) {
  const archivos: string[][] = [];
  for (const l of texto.replace(/\n$/, "").split("\n")) {
    if (l.startsWith("diff --git ") || !archivos.length) archivos.push([]);
    archivos.at(-1)!.push(l);
  }
  return archivos.map(archivoDiff).join("");
}
function archivoDiff(lineas: string[]) {
  let ruta = "",
    estado = "",
    mas = 0,
    menos = 0,
    a = 0,
    b = 0,
    // Líneas que faltan del tramo: una línea «--- x» dentro de él es contenido.
    faltanA = 0,
    faltanB = 0;
  const salida: string[] = [];
  const limpia = (r: string) =>
    r
      .replace(/\t.*$/, "")
      .replace(/^"|"$/g, "")
      .replace(/^[ab]\//, "");
  const linea = (clase: string, na: string, nb: string, html: string) =>
    salida.push(
      `<span class="md-linea ${clase}" data-a="${na}" data-b="${nb}">${html}\n</span>`,
    );
  let lenguaje = "";
  for (const l of lineas) {
    const tramo = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(l);
    if (tramo && faltanA <= 0 && faltanB <= 0) {
      a = +tramo[1];
      b = +tramo[3];
      faltanA = +(tramo[2] ?? 1);
      faltanB = +(tramo[4] ?? 1);
      lenguaje = lenguajeDe(ruta);
      linea("tramo", "", "", escapar(l));
    } else if (faltanA > 0 || faltanB > 0) {
      const resto = lenguaje
        ? colorear(l.slice(1), lenguaje)
        : escapar(l.slice(1));
      if (l[0] === "+") {
        mas++;
        faltanB--;
        linea("mas", "", String(b++), "+" + resto);
      } else if (l[0] === "-") {
        menos++;
        faltanA--;
        linea("menos", String(a++), "", "-" + resto);
      } else if (l[0] === "\\") linea("tramo", "", "", escapar(l));
      else {
        faltanA--;
        faltanB--;
        linea("", String(a++), String(b++), " " + resto);
      }
    } else if (l.startsWith("diff --git "))
      ruta = limpia(/ (b\/.+)$/.exec(l)?.[1] ?? "");
    else if (l.startsWith("+++ ")) {
      if (!l.includes("/dev/null")) ruta = limpia(l.slice(4));
    } else if (l.startsWith("--- ")) ruta ||= limpia(l.slice(4));
    else if (l.startsWith("new file")) estado = "Nuevo";
    else if (l.startsWith("deleted file")) estado = "Eliminado";
    else if (l.startsWith("rename from")) estado = "Renombrado";
    else if (l.startsWith("Binary files"))
      linea("tramo", "", "", "Archivo binario");
    else if (
      l.trim() &&
      !/^(?:index|similarity|rename|old mode|new mode|\\)/.test(l)
    )
      linea("", "", "", escapar(l));
  }
  const sobran = salida.length - MAX_LINEAS;
  if (sobran > 0) {
    salida.length = MAX_LINEAS;
    linea("tramo", "", "", `… ${sobran} líneas más`);
  }
  return `<div class="md-codigo md-diff"><div class="md-lenguaje">${
    ruta ? nombreRuta(ruta) : "<span>Cambios</span>"
  }${estado ? `<span class="md-estado ${estado === "Eliminado" ? "mal" : "bien"}">${estado}</span>` : ""}<span class="md-cuenta"><span class="mas">+${mas}</span> <span class="menos">−${menos}</span></span></div>${copiar("cambios")}<pre><code>${salida.join("")}</code></pre></div>`;
}

const ESTADOS: Record<string, [string, string]> = {
  "?": ["Nuevo", "bien"],
  A: ["Nuevo", "bien"],
  M: ["Modificado", "espera"],
  D: ["Eliminado", "mal"],
  R: ["Renombrado", "espera"],
  U: ["En conflicto", "mal"],
};
/** Salida de «cambios»: `git status --short` seguido de los diffs. */
export function cambiosHtml(texto: string) {
  const i = texto.search(/^diff --git /m);
  const resumen = i < 0 ? texto : texto.slice(0, i);
  const filas = resumen
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      const m = /^([ MADRCU?!]{2}) (.+)$/.exec(l);
      if (!m) return `<p>${escapar(l)}</p>`;
      const [nombre, clase] = ESTADOS[m[1].trim()[0]] ?? ["Cambiado", "espera"];
      const ruta = m[2].replace(/^"|"$/g, "");
      return `<div class="md-fila"><span class="md-estado ${clase}">${nombre}</span>${nombreRuta(ruta)}</div>`;
    });
  return (
    (filas.length ? `<div class="md-resumen">${filas.join("")}</div>` : "") +
    (i < 0 ? "" : diferencias(texto.slice(i)))
  );
}

/** Un paso de la actividad: qué hizo y sobre qué archivo o comando. */
export function pasoHtml(paso: string) {
  const i = paso.indexOf(" · ");
  if (i < 0) return escapar(paso);
  const que = paso.slice(0, i);
  const resto = paso.slice(i + 3);
  // Conversaciones guardadas con la lista de archivos en JSON.
  const rutas = resto.startsWith("[{")
    ? [...resto.matchAll(/"path":"([^"]+)"/g)].map((m) => m[1])
    : /^(?:Modificó|Leyó|Creó)$/.test(que)
      ? resto.split(", ")
      : null;
  const detalle = rutas?.length
    ? rutas
        .map((r) => `<code class="md-ruta">${nombreRuta(r)}</code>`)
        .join(" ")
    : /^(?:Herramienta|MCP)$/.test(que)
      ? `<b>${escapar(resto)}</b>`
      : `<code class="md-orden">${colorear(resto, "bash")}</code>`;
  return `<span class="md-que">${escapar(rutas?.length && resto[0] === "[" ? "Modificó" : que)}</span> ${detalle}`;
}
