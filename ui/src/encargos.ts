import { Component, ViewEncapsulation, computed, input } from "@angular/core";
import type { Chat } from "./control";
import type { Equipo } from "./equipo";
import { Markdown } from "./markdown";

/** Lo que un agente le pide a otro, escrito por él en su respuesta. */
export interface Encargo {
  /** Posición entre los encargos de la misma respuesta. */
  n: number;
  /** Proveedor, para una conversación nueva, o alias de una existente. */
  para: string;
  titulo: string;
  texto: string;
  /** La respuesta todavía se está escribiendo. */
  abierto?: boolean;
}
export interface Informe {
  de: string;
  chat: string;
  titulo: string;
  texto: string;
}

/** Encabeza lo que recibe un subagente de parte de su orquestador. */
export const DELEGADA = "Tarea delegada por el orquestador.\n";

function atributos(t: string) {
  return Object.fromEntries(
    [...t.matchAll(/([a-z]+)\s*=\s*["“]([^"”]*)["”]/gi)].map((m) => [m[1].toLowerCase(), m[2].trim()]),
  ) as Record<string, string | undefined>;
}

/** Separa una respuesta en texto y encargos. Los de un bloque de código son un ejemplo, no un envío. */
export function tramos(respuesta: string): (string | Encargo)[] {
  const salida: (string | Encargo)[] = [];
  const lineas = respuesta.split("\n");
  let texto: string[] = [],
    valla = "",
    n = 0;
  const soltar = () => {
    const t = texto.join("\n").trim();
    if (t) salida.push(t);
    texto = [];
  };
  for (let i = 0; i < lineas.length; i++) {
    const cerca = /^\s*(`{3,}|~{3,})/.exec(lineas[i])?.[1];
    if (cerca && (!valla || cerca.startsWith(valla))) valla = valla ? "" : cerca;
    const abre = !valla && /^\s*<encargo\s+([^>]*)>(.*)$/i.exec(lineas[i]);
    if (!abre) {
      texto.push(lineas[i]);
      continue;
    }
    const cuerpo = [abre[2]];
    let fin = i;
    while (!/<\/encargo>/i.test(cuerpo.at(-1)!) && ++fin < lineas.length) cuerpo.push(lineas[fin]);
    const abierto = fin >= lineas.length;
    const [dentro, resto = ""] = cuerpo.join("\n").split(/<\/encargo>/i);
    const a = atributos(abre[1]);
    soltar();
    salida.push({
      n: n++,
      para: (a["para"] || "").replace(/^@/, "").toLowerCase(),
      titulo: a["titulo"] || "",
      texto: dentro.trim(),
      ...(abierto ? { abierto } : {}),
    });
    if (resto.trim()) texto.push(resto);
    i = fin;
  }
  soltar();
  return salida;
}
export function encargosDe(respuesta: string) {
  return tramos(respuesta).filter((t): t is Encargo => typeof t !== "string" && !t.abierto);
}

const TOPE = 54_000;
const bytes = (t: string) => new TextEncoder().encode(t).length;
/** Conserva el principio y el final, que es donde suelen estar el resumen y las conclusiones. */
function recortar(texto: string, max: number) {
  const total = bytes(texto);
  if (total <= max) return texto;
  const letras = Array.from(texto);
  const caben = Math.floor((letras.length * max) / total);
  return (
    letras.slice(0, Math.floor(caben * 0.7)).join("") +
    "\n\n[Recortado por su tamaño. El informe entero está en la conversación de quien lo hizo.]\n\n" +
    letras.slice(-Math.floor(caben * 0.25)).join("")
  );
}
/** Un informe por entrega. Ninguno puede cerrar su marca y hacerse pasar por otra cosa. */
export function escribirInformes(lista: Informe[]) {
  const limpio = (t: string) => t.replace(/[<>"“”\s]+/g, " ").trim();
  return lista
    .map(
      (i) =>
        `<informe de="${i.de}" chat="${i.chat}" titulo="${limpio(i.titulo)}">\n` +
        recortar(i.texto, TOPE / lista.length).replace(/<(\/?(?:informe|encargo)\b)/gi, "‹$1") +
        "\n</informe>",
    )
    .join("\n\n");
}
/** Los que trae un mensaje, también con el formato de las versiones hasta la 0.7.8. */
export function informesDe(mensaje: string): Informe[] {
  if (mensaje.startsWith("<informe "))
    return [...mensaje.matchAll(/^<informe ([^>]*)>\n([\s\S]*?)\n<\/informe>$/gm)].map((m) => {
      const a = atributos(m[1]);
      return { de: a["de"] || "", chat: a["chat"] || "", titulo: a["titulo"] || "", texto: m[2] };
    });
  const v = /^Informe de (Codex|Claude|Gemini|OpenCode) · (.*)\n([\s\S]*)$/.exec(mensaje);
  return v ? [{ de: v[1], chat: "", titulo: v[2], texto: v[3] }] : [];
}
/** Así empieza el resumen que Claude deja en su registro al compactar. */
const RESUMEN = "This session is being continued from a previous conversation";
/** El mensaje lo puso Argos de parte de otro agente, o la CLI: no se muestra como escrito por la persona. */
export function deAgente(mensaje: string) {
  return mensaje.startsWith(DELEGADA) || mensaje.startsWith(RESUMEN) || informesDe(mensaje).length > 0;
}

interface Ficha {
  clase: string;
  logo: string;
  titulo: string;
  detalle: string;
  estado?: string;
  color?: string;
  texto: string;
  ver?: Chat;
  /** Encargo que no salió y se puede enviar a mano. */
  enviar?: Encargo;
  abierta?: boolean;
}

/** Un mensaje en el que intervienen dos agentes: encargos, informes y el texto que los rodea. */
@Component({
  selector: "ag-mensaje",
  imports: [Markdown],
  template: `
    @for (p of partes(); track $index) {
      @if (texto(p); as t) {
        <ag-md [texto]="t" />
      } @else if (ficha(p); as f) {
        <section class="fx">
          <header>
            <svg [attr.class]="'fx-logo ' + f.clase" aria-hidden="true"><use [attr.href]="'#aa-' + f.logo" /></svg>
            <div><b>{{ f.titulo }}</b>@if (f.detalle) {<span>{{ f.detalle }}</span>}</div>
            @if (f.estado) {<small [class]="f.color" role="status">{{ f.estado }}</small>}
            @if (f.enviar; as e) {
              <button type="button" class="fx-enviar" (click)="panel().enviarEncargo(chat(), e)">Enviar</button>
            }
            @if (f.ver; as h) {<button type="button" (click)="panel().abrir(h)">Ver conversación</button>}
          </header>
          @if (f.texto) {
            <details [open]="f.abierta">
              <summary>{{ mensaje() }}</summary>
              <ag-md [texto]="f.texto" />
            </details>
          }
        </section>
      }
    }
  `,
  styleUrl: "./encargos.css",
  encapsulation: ViewEncapsulation.None,
})
export class Mensaje {
  contenido = input.required<string>();
  panel = input.required<Equipo>();
  chat = input.required<Chat>();
  indice = input(-1);

  recibido = computed(() => this.indice() >= 0 && this.indice() % 2 === 0);
  mensaje = computed(() =>
    this.contenido().startsWith(RESUMEN)
      ? "Ver resumen"
      : !this.recibido() ? "Ver encargo" : this.contenido().startsWith(DELEGADA) ? "Encargo" : "Ver informe",
  );
  partes = computed<(string | Encargo | Informe)[]>(() => {
    const t = this.contenido();
    if (!this.recibido()) return tramos(t);
    if (t.startsWith(RESUMEN)) return [{ de: "Claude", chat: "", titulo: "", texto: t }];
    return t.startsWith(DELEGADA)
      ? [{ de: "", chat: this.chat().padre || "", titulo: "", texto: t.slice(DELEGADA.length) }]
      : informesDe(t);
  });
  texto(p: string | Encargo | Informe) {
    return typeof p === "string" ? p : "";
  }
  ficha(p: string | Encargo | Informe): Ficha | null {
    if (typeof p === "string") return null;
    const panel = this.panel();
    const logo = (a?: string) => ({
      clase: (a || "").toLowerCase(),
      logo: panel.logos[a as Chat["agente"]] || "aa-branch",
    });
    if ("de" in p) {
      if (p.texto.startsWith(RESUMEN))
        return {
          ...logo(p.de),
          titulo: "Conversación compactada",
          detalle: "Claude sigue a partir de un resumen de lo anterior",
          texto: p.texto,
        };
      const otro = panel.porId().get(p.chat);
      if (this.contenido().startsWith(DELEGADA))
        return {
          ...logo(otro?.agente),
          titulo: "Encargo de " + (otro ? panel.nombre(otro.agente) : "otro agente"),
          detalle: "",
          texto: p.texto,
          ver: otro,
          abierta: true,
        };
      return {
        ...logo(p.de),
        titulo: panel.nombre(p.de as Chat["agente"]) + " terminó",
        detalle: p.titulo,
        texto: p.texto,
        ver: otro,
      };
    }
    const id = panel.enviados()[panel.claveEncargo(this.chat(), p)];
    const h = id ? panel.porId().get(id) : undefined;
    const agente = h?.agente ?? panel.proveedorDe(this.chat(), p.para);
    return {
      ...logo(agente),
      titulo: "Encargo para " + (agente ? panel.nombre(agente) : p.para || "otro agente"),
      detalle: p.titulo,
      texto: p.texto,
      ver: h,
      ...(p.abierto || this.indice() < 0
        ? { estado: "Preparando…" }
        : h
          ? { estado: panel.estadoChat(h), color: panel.color(h) }
          : id
            ? { estado: "Eliminado de Agents" }
            : { estado: "Sin enviar", color: "state1", enviar: agente && !this.chat().padre ? p : undefined }),
    };
  }
}
