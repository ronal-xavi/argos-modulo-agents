// Da formato a lo que el agente escribió como texto corrido: archivos, commits,
// nombres de código, rótulos y estados. No cambia ninguna palabra: el texto copiado es el mismo.

/** Por encima de este tamaño no se busca, para no frenar la conversación. */
const MAX = 60_000;
const EXT =
  "ya?ml|mdx?|tsx?|jsx?|mjs|json|java|kts?|rs|py|go|html?|s?css|sql|xml|gradle|properties|toml|lock|sh|env|csv|pdf|docx?|xlsx?|png|jpe?g|svg|txt|log|proto|tf";
/** Letra, número o guion bajo, con acentos. */
const L = "[\\p{L}\\p{N}_]";
const PARTE = "[\\p{L}\\p{N}_@.-]";
const ruta = [
  // Con extensión, con o sin carpetas y línea: src/main.rs:12
  `(?:~|\\.{1,2})?/?(?:${PARTE}+/)*[\\p{L}\\p{N}_.-]*${L}\\.(?:${EXT})(?!${L}|\\.${L})(?::\\d+)*`,
  // Absoluta o relativa explícita: /Users/x, ~/dev, ./ui
  `(?:~|\\.{1,2})/(?:${PARTE}+/)*${PARTE}*${L}/?`,
  `/(?:${PARTE}+/)+${PARTE}*${L}/?`,
  // Ramas
  `(?:feature|feat|fix|hotfix|bugfix|release|chore|origin|upstream)/(?:${PARTE}+/)*${PARTE}*${L}`,
].join("|");
const codigo = [
  "(?:GET|POST|PUT|PATCH|DELETE) /[^\\s,;)]*[\\p{L}\\p{N}_}/]",
  "git (?:status|diff|log|add|commit|push|pull|fetch|merge|rebase|checkout|switch|branch|stash|tag)(?= |$|[.,;:)])",
  "npm (?:run [\\w:-]+|install|test|ci)",
  // Commits: con letras y números, o solo números si lo dice la palabra anterior.
  "(?=[a-f]*\\d)(?=\\d*[a-f])[0-9a-f]{7,40}(?![\\p{L}\\p{N}_-])",
  "(?<=\\bcommit )\\d{7,40}",
  "--[a-z][\\w-]+",
  "\\$[A-Za-z_]\\w*",
  "\\w+(?:\\.\\w+)*\\(\\)",
  "[A-Za-z]\\w*_\\w+",
  "[a-z]+(?:[A-Z]\\w*)(?:\\.\\w+)*",
  "(?:[A-Z][a-z0-9]+){2,}[A-Z]?(?:\\.\\w+)*",
  "[a-z]{3,}(?:\\.[a-z]\\w{2,})+",
].join("|");
const patron = new RegExp(
  `("[^"\\n]{2,160}"|«[^»\\n]{2,160}»|“[^”\\n]{2,160}”)|(?<![\\p{L}\\p{N}_/.$@-])(?:(${ruta})|(${codigo}))`,
  "gu",
);
/** Nombres propios y dominios que parecen código y no lo son. */
const propios =
  /^(?:github|gitlab|javascript|typescript|opencode|openai|chatgpt|postgresql|mysql|mongodb|macos|ios|iphone|ipad|youtube|linkedin|whatsapp|intellij|webkit|node\.js|vue\.js|next\.js|three\.js|express\.js|power(?:point|shell)|sonarqube|cloud(?:watch|front|formation)|dynamodb|jetbrains|devops)$|\.(?:com|net|org|io|dev|app|es|gt|co)$/i;
const rotulo = /^\s*([A-ZÁÉÍÓÚÑ¿][^:.\n]{0,38}):(?=\s)\s*/;

const estados: [string, RegExp][] = [
  [
    "bien",
    /^(?:✅|✔|✓|☑)?\s*(?:sí|si|ok|yes|hecho|listo|lista|correcto|correcta|completado|completada|aprobado|aprobada|resuelto|resuelta|pasa|activo|activa|publicado|publicada|done|passed|success)$|^[✅✔✓☑]️?$/iu,
  ],
  [
    "mal",
    /^(?:❌|✖|✗)?\s*(?:no|error|falla|falló|fallido|fallida|incorrecto|incorrecta|rechazado|rechazada|bloqueado|bloqueada|crítico|crítica|failed|fail)$|^[❌✖✗]️?$/iu,
  ],
  [
    "espera",
    /^(?:⚠️?|⏳|🟡)?\s*(?:pendiente|pendientes|en curso|en progreso|en revisión|parcial|advertencia|por revisar|pending|warning)$|^(?:⚠️?|⏳)$/iu,
  ],
];

function crear(etiqueta: string, clase: string, ...hijos: (Node | string)[]) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  e.append(...hijos);
  return e;
}
function etiquetaRuta(texto: string) {
  const corte = texto.replace(/\/$/, "").lastIndexOf("/") + 1;
  const carpeta = texto.slice(0, corte);
  const c = crear("code", "md-ruta");
  c.title = texto + "\nClic para copiar";
  // Lo que sobra de una ruta larga no se ve, pero sigue ahí al copiar.
  const partes = carpeta.split("/");
  if (texto.length > 60 && partes.length > 4) {
    const visible = partes.slice(-3).join("/");
    c.append(
      crear("span", "md-corte", carpeta.slice(0, -visible.length)),
      visible,
    );
  } else c.append(carpeta);
  c.append(crear("b", "", texto.slice(corte)));
  return c;
}

function resaltar(raiz: HTMLElement) {
  const paseo = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nodos: Text[] = [];
  while (paseo.nextNode()) {
    const n = paseo.currentNode as Text;
    if (!n.parentElement?.closest("code, a, .md-codigo")) nodos.push(n);
  }
  for (const n of nodos) {
    const partes: (Node | string)[] = [];
    let i = 0;
    for (const m of n.data.matchAll(patron)) {
      const t = m[0];
      if (!m[1] && propios.test(t)) continue;
      partes.push(
        n.data.slice(i, m.index),
        m[1]
          ? crear("q", "", t)
          : m[2]
            ? etiquetaRuta(t)
            : crear("code", "", t),
      );
      i = m.index + t.length;
    }
    if (i) n.replaceWith(...partes, n.data.slice(i));
  }
}

const primerTexto = (n: Node | undefined | null) =>
  n?.nodeType === Node.TEXT_NODE ? (n as Text) : null;
/** Separa «Nombre: » del principio y devuelve el nombre. */
function separar(t: Text | null) {
  const m = t && rotulo.exec(t.data);
  if (!m || m[1].trim().split(/\s+/).length > 5) return "";
  t.data = t.data.slice(m[0].length);
  return m[1];
}
function rotular(e: Element) {
  const nombre = separar(primerTexto(e.firstChild));
  if (nombre) e.prepend(crear("strong", "", nombre + ":"), " ");
}

/** Dos o más líneas seguidas «Nombre: valor» pasan a un cuadro de datos. */
function datos(p: Element) {
  const lineas: Node[][] = [[]];
  for (const n of p.childNodes)
    if (n.nodeName === "BR") lineas.push([]);
    else lineas.at(-1)!.push(n);
  const vale = (l: Node[]) => {
    const t = primerTexto(l[0]);
    const m = t && rotulo.exec(t.data);
    return (
      !!m &&
      m[1].trim().split(/\s+/).length <= 5 &&
      (l.length > 1 || t.data.length > m[0].length)
    );
  };
  if (lineas.length < 2 || !lineas.every(vale)) return false;
  const dl = document.createElement("dl");
  for (const l of lineas) {
    const nombre = separar(primerTexto(l[0]));
    dl.append(crear("dt", "", nombre + ":"), crear("dd", "", ...l));
  }
  p.replaceWith(dl);
  return true;
}

function tabla(t: Element) {
  for (const td of t.querySelectorAll("td")) {
    const texto = td.textContent!.trim();
    const estado = estados.find(([, r]) => r.test(texto))?.[0];
    if (estado) {
      const s = crear("span", "md-estado " + estado);
      s.append(...td.childNodes);
      td.append(s);
    } else if (/^[-+]?[$Q€]?\s?\d[\d.,\s]*(?:%|ms|s|KB|MB|GB)?$/.test(texto))
      td.classList.add("md-numero");
  }
}

/** Recibe HTML ya saneado. Solo crea nodos con texto, nunca HTML nuevo. */
export function adornar(raiz: HTMLElement) {
  if (raiz.textContent!.length > MAX) return;
  resaltar(raiz);
  for (const p of raiz.querySelectorAll("p")) {
    if (p.closest("blockquote")) continue;
    if (p.parentElement === raiz) {
      if (datos(p)) continue;
      if (
        /^(?:UL|OL|TABLE|DIV)$/.test(p.nextElementSibling?.tagName ?? "") &&
        !p.querySelector("br") &&
        p.textContent!.length < 110 &&
        /:\s*$/.test(p.textContent!)
      ) {
        p.classList.add("md-seccion");
        continue;
      }
    }
    rotular(p);
  }
  for (const li of raiz.querySelectorAll("li")) {
    if (/^\s*[☑☐]/.test(li.textContent!)) li.classList.add("md-tarea");
    rotular(li);
  }
  for (const ol of raiz.querySelectorAll("ol"))
    if (ol.start !== 1) ol.style.counterReset = `paso ${ol.start - 1}`;
  raiz.querySelectorAll("table").forEach(tabla);
}
