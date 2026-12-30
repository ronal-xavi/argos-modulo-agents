import {
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { ARGOS } from "@argos/ui";
import DOMPurify from "dompurify";
import { Marked } from "marked";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import go from "highlight.js/lib/languages/go";
import gradle from "highlight.js/lib/languages/gradle";
import ini from "highlight.js/lib/languages/ini";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import markdown from "highlight.js/lib/languages/markdown";
import properties from "highlight.js/lib/languages/properties";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import scss from "highlight.js/lib/languages/scss";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

for (const [nombre, lenguaje] of Object.entries({
  bash,
  css,
  diff,
  dockerfile,
  go,
  gradle,
  ini,
  java,
  javascript,
  json,
  kotlin,
  markdown,
  properties,
  python,
  rust,
  scss,
  sql,
  typescript,
  xml,
  yaml,
}))
  hljs.registerLanguage(nombre, lenguaje);
/** Por encima de este tamaño no se colorea, para no frenar la conversación. */
const MAX_COLOR = 60_000;

const escapar = (t: string) =>
  t
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const marked = new Marked({
  gfm: true,
  // Los agentes usan saltos simples con intención (listas de rutas, /delegar…).
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const lenguaje = lang?.trim().split(/\s+/)[0] || "";
      const codigo =
        hljs.getLanguage(lenguaje) && text.length < MAX_COLOR
          ? hljs.highlight(text, { language: lenguaje, ignoreIllegals: true })
              .value
          : escapar(text);
      const copiar = `<button type="button" data-copiar title="Copiar código" aria-label="Copiar código"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg></button>`;
      return `<div class="md-codigo">${copiar}${lenguaje ? `<span class="md-lenguaje">${escapar(lenguaje)}</span>` : ""}<pre><code>${codigo}</code></pre></div>`;
    },
    // Solo se muestran como texto: así la respuesta no introduce HTML propio.
    html({ text }) {
      return escapar(text);
    },
    image({ href, text }) {
      return `<code>${escapar(text || href)}</code>`;
    },
    checkbox({ checked }) {
      return checked ? "☑ " : "☐ ";
    },
    table(token) {
      const fila = (celdas: typeof token.header, tag: string) =>
        `<tr>${celdas
          .map(
            (c) =>
              `<${tag}${c.align ? ` align="${c.align}"` : ""}>${this.parser.parseInline(c.tokens)}</${tag}>`,
          )
          .join("")}</tr>`;
      return `<div class="md-tabla"><table><thead>${fila(token.header, "th")}</thead><tbody>${token.rows
        .map((r) => fila(r, "td"))
        .join("")}</tbody></table></div>`;
    },
  },
});

/** Markdown de un agente convertido en HTML saneado. */
export function renderizar(texto: string) {
  return DOMPurify.sanitize(marked.parse(texto, { async: false }), {
    FORBID_TAGS: ["style", "form", "input", "img"],
    FORBID_ATTR: ["style", "id"],
  });
}

/** Una línea sin marcas de Markdown, para resúmenes y listas. */
export function plano(texto: string) {
  return texto
    .replace(/```\w*/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

@Component({
  selector: "ag-md",
  template: `<div class="ag-md" [innerHTML]="html()" (click)="clic($event)"></div>`,
  styleUrl: "./markdown.css",
  // El HTML insertado no lleva los atributos de Angular. Todo cuelga de .ag-md.
  encapsulation: ViewEncapsulation.None,
})
export class Markdown {
  texto = input.required<string>();
  private api = inject(ARGOS);
  private seguro = inject(DomSanitizer);
  html = computed(() =>
    // Ya saneado con DOMPurify. Angular quitaría los botones de copiar.
    this.seguro.bypassSecurityTrustHtml(renderizar(this.texto())),
  );

  async clic(e: MouseEvent) {
    const destino = e.target as Element;
    const enlace = destino.closest("a");
    const boton = destino.closest("[data-copiar]");
    if (!enlace && !boton) return;
    // Seguir el enlace sacaría a Argos de su propia ventana: se copia.
    e.preventDefault();
    const texto = enlace
      ? enlace.getAttribute("href") || ""
      : boton!.closest(".md-codigo")?.querySelector("code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(texto);
      this.api.avisos.info(enlace ? "Enlace copiado" : "Código copiado");
    } catch {
      this.api.avisos.error("No se pudo copiar");
    }
  }
}
