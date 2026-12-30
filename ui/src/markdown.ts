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
      return `<div class="md-codigo"><div><span>${escapar(lenguaje)}</span><button type="button" data-copiar>Copiar</button></div><pre><code>${escapar(text)}</code></pre></div>`;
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
