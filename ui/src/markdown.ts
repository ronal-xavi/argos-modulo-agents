import {
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { ARGOS } from "@argos/ui";
import { bloque, cambiosHtml, escapar, pasoHtml } from "./codigo";
import { adornar } from "./formato";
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

const marked = new Marked({
  gfm: true,
  // Los agentes usan saltos simples con intención (listas de rutas, /delegar…).
  breaks: true,
  renderer: {
    code({ text, lang }) {
      return bloque(text, lang);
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

const LIMPIEZA = {
  FORBID_TAGS: ["style", "form", "input", "img"],
  FORBID_ATTR: ["style", "id"],
};
/** Markdown de un agente convertido en HTML saneado. */
export function renderizar(texto: string) {
  const raiz = document.createElement("div");
  raiz.innerHTML = DOMPurify.sanitize(
    marked.parse(texto, { async: false }),
    LIMPIEZA,
  );
  adornar(raiz);
  return raiz.innerHTML;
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
  template: `<div
    class="ag-md"
    [innerHTML]="html()"
    (click)="clic($event)"
  ></div>`,
  styleUrl: "./markdown.css",
  // El HTML insertado no lleva los atributos de Angular. Todo cuelga de .ag-md.
  encapsulation: ViewEncapsulation.None,
})
export class Markdown {
  texto = input.required<string>();
  /** Qué es el texto: Markdown, un paso de la actividad o los cambios de Git. */
  tipo = input<"md" | "paso" | "cambios">("md");
  private api = inject(ARGOS);
  private seguro = inject(DomSanitizer);
  html = computed(() =>
    // Ya saneado con DOMPurify. Angular quitaría los botones de copiar.
    this.seguro.bypassSecurityTrustHtml(
      this.tipo() === "md"
        ? renderizar(this.texto())
        : DOMPurify.sanitize(
            (this.tipo() === "paso" ? pasoHtml : cambiosHtml)(this.texto()),
            LIMPIEZA,
          ),
    ),
  );

  async clic(e: MouseEvent) {
    const destino = e.target as Element;
    const enlace = destino.closest("a");
    const boton = destino.closest("[data-copiar]");
    // Al seleccionar texto, el clic final no debe reemplazar el portapapeles.
    const ruta =
      getSelection()?.isCollapsed === false
        ? null
        : destino.closest(".md-ruta");
    if (!enlace && !boton && !ruta) return;
    // Seguir el enlace sacaría a Argos de su propia ventana: se copia.
    e.preventDefault();
    const texto = enlace
      ? enlace.getAttribute("href") || ""
      : boton
        ? boton.closest(".md-codigo")?.querySelector("code")?.textContent || ""
        : ruta!.textContent!;
    try {
      await navigator.clipboard.writeText(texto);
      this.api.avisos.info(
        enlace ? "Enlace copiado" : boton ? "Código copiado" : "Ruta copiada",
      );
    } catch {
      this.api.avisos.error("No se pudo copiar");
    }
  }
}
