import { signal } from "@angular/core";
import { Agent, Chat } from "./control";
import { DELEGADA, Encargo } from "./encargos";
import { Pestanas } from "./pestanas";

function clave(nombre: string) {
  return nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export abstract class Equipo extends Pestanas {
  readonly gestionSub = signal("");
  readonly descartados = signal<Record<string, string>>({});
  readonly respuestas: Record<string, string> = {};
  readonly enrutando = signal<ReadonlySet<string>>(new Set());
  readonly avisoEquipo = signal<{ padre: string; texto: string } | null>(null);
  informar(padre: string, texto: string) {
    const aviso = { padre, texto };
    this.avisoEquipo.set(aviso);
    setTimeout(() => {
      if (this.avisoEquipo() === aviso) this.avisoEquipo.set(null);
    }, 4200);
  }
  abstract ocupadoEquipo(h: Chat): boolean;

  limpiarEquipo() {
    this.gestionSub.set("");
    this.enrutando.set(new Set());
    this.descartados.set({});
    this.avisoEquipo.set(null);
    for (const id of Object.keys(this.respuestas)) delete this.respuestas[id];
  }

  turnos(h: Chat) {
    return Math.ceil(h.mensajes.length / 2);
  }
  archivadasDe(padre: string) {
    return this.historialEquipo(padre).filter((h) => h.archivada);
  }
  pendientesDe(padre: string) {
    return this.equipoDe(padre).filter((h) => this.porRevisar(h));
  }
  firma(padre: string) {
    return this.pendientesDe(padre)
      .map((h) => h.id + ":" + h.mensajes.length)
      .sort()
      .join(",");
  }
  descartar(padre: string) {
    this.descartados.update((d) => ({ ...d, [padre]: this.firma(padre) }));
  }

  async gestionarSub(h: Chat, accion: "archivar" | "restaurar" | "eliminar") {
    if (!h.padre || this.gestionSub()) return;
    const e = this.epoca;
    this.gestionSub.set(h.id);
    try {
      if (accion === "archivar" && !h.mensajes.length) return;
      if (this.ocupadoEquipo(h)) {
        this.fallar(
          "Termina el turno o resuelve la cola y los permisos de esta subtarea.",
        );
        return;
      }
      if (
        accion === "eliminar" &&
        !(await this.api.avisos.confirmar(
          "¿Eliminar «" +
            this.titulo(h) +
            "» de Agents? Se perderán su historial y borrador locales. Se conservarán la sesión de la CLI y los archivos de trabajo.",
        ))
      )
        return;
      if (e !== this.epoca || this.ocupadoEquipo(h)) return;
      if (h.mensajes.length) {
        await this.api.invocar("gestionarSubtarea", {
          workspace: this.ws()?.id,
          padre: h.padre,
          id: h.id,
          accion,
          mensajes: h.mensajes.length,
        });
      }
      if (e !== this.epoca) return;
      if (accion !== "restaurar") this.cerrarSub(h, false);
      if (accion === "eliminar") {
        delete this.respuestas[h.id];
        delete this.notas[h.id];
        delete this.nombres[h.id];
        delete this.aprobados[h.id];
        delete this.opciones[h.id];
        delete this.modelos[h.id];
        delete this.cola[h.id];
        this.quitarImagen(h);
        this.fallosNuevos.delete(h.id);
        this.recordar();
      }
      this.chats.update((lista) =>
        accion === "eliminar"
          ? lista.filter((x) => x.id !== h.id)
          : lista.map((x) =>
              x.id === h.id ? { ...x, archivada: accion === "archivar" } : x,
            ),
      );
      this.guardar();
      this.error.set("");
    } catch (err) {
      if (e === this.epoca) this.fallo(err);
    } finally {
      if (e === this.epoca) this.gestionSub.set("");
    }
  }

  alias(h: Chat) {
    const t =
      this.nombres[h.id] ||
      h.mensajes[0]?.replace(/^Tarea delegada por el orquestador\.\s*/i, "") ||
      h.agente;
    return clave(t).slice(0, 32).replace(/-+$/, "") || clave(h.agente);
  }
  destinos(padre: string) {
    const equipo = this.equipoDe(padre);
    const reservadas = new Set(["todos", ...this.proveedores.map(clave)]);
    const usadas = new Set<string>();
    return [...equipo]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((h) => {
        const base = this.alias(h);
        let nombre = base;
        if (
          reservadas.has(base) ||
          equipo.filter((c) => this.alias(c) === base).length > 1
        )
          nombre += "-" + h.id.slice(0, 6);
        while (usadas.has(nombre)) nombre += "-2";
        usadas.add(nombre);
        return { h, nombre };
      });
  }
  nuevoConNombre(p: Chat, destino: string) {
    const alias = destino.toLowerCase();
    if (!/^[a-z]+-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(alias) || alias.length > 32)
      return;
    const proveedor = this.proveedores.find((a) =>
      alias.startsWith(clave(a) + "-"),
    );
    if (
      !proveedor ||
      this.historialEquipo(p.id).some((h) => this.alias(h) === alias) ||
      this.destinos(p.id).some((d) => d.nombre === alias)
    )
      return;
    return { alias, proveedor };
  }
  sugerirAlta(p: Chat) {
    return this.nuevoConNombre(
      p,
      this.mencionParcial(this.notas[p.id] || "") || "",
    );
  }
  sugerencias(p: Chat) {
    const filtro = clave(this.mencionParcial(this.notas[p.id] || "") || "");
    return this.destinos(p.id).filter(
      ({ nombre, h }) =>
        nombre.includes(filtro) || clave(h.agente).includes(filtro),
    );
  }
  mencionar(p: Chat, texto: string) {
    const original = this.notas[p.id] || "";
    const inicio = original.slice(0, Math.max(0, original.lastIndexOf("@")));
    this.notas[p.id] = inicio + texto + " ";
    this.menu.set("");
    this.enfocarTexto(p.id);
  }
  async directo(h: Chat, texto: string, devolver = this.retorno) {
    const actual = this.porId().get(h.id);
    if (
      !actual?.padre ||
      actual.archivada ||
      !texto.trim() ||
      this.gestionSub() === h.id
    )
      return;
    if (
      actual.ocupado ||
      this.pendientes.has(h.id) ||
      this.cola[h.id]?.length
    ) {
      (this.cola[h.id] ??= []).push({ texto, devolver });
      this.informar(actual.padre, "En cola · " + this.titulo(h));
      return;
    }
    this.informar(actual.padre, "Enviando a " + this.titulo(h));
    await this.mandar(actual, texto, devolver);
  }
  async responder(h: Chat) {
    const texto = this.respuestas[h.id]?.trim();
    if (!texto) return;
    this.respuestas[h.id] = "";
    await this.directo(h, texto);
  }
  /** Envía a un hilo existente un mensaje que propuso el orquestador. */
  async distribuir(p: Chat, destino: string, texto: string) {
    const e = this.epoca;
    const elegido = this.destinos(p.id).find((d) => d.nombre === clave(destino));
    if (!elegido) {
      this.fallar("No hay un destinatario activo con ese nombre.");
      return;
    }
    if (this.enrutando().has(p.id)) return;
    this.enrutando.update((ids) => new Set(ids).add(p.id));
    try {
      if (
        !(await this.api.avisos.confirmar(
          "¿Enviar a " +
            elegido.h.agente +
            " · @" +
            elegido.nombre +
            "? Usará su propia sesión y cuota.\n\n" +
            texto,
        )) ||
        e !== this.epoca
      )
        return;
      this.error.set("");
      await this.directo(elegido.h, DELEGADA + texto);
    } finally {
      if (e === this.epoca)
        this.enrutando.update(
          (ids) => new Set([...ids].filter((id) => id !== p.id)),
        );
    }
  }

  // ---- Encargos: la persona menciona con @, el orquestador redacta y Argos entrega ----

  /** A quién puede dejar encargos el orquestador con este mensaje, y cómo se le explica. */
  destinosDe(p: Chat, texto: string) {
    const salida = new Map<string, string>();
    if (p.padre) return salida;
    const equipo = this.destinos(p.id);
    const nuevo = (a: Agent) =>
      salida.set(clave(a), clave(a) + ": conversación nueva de " + this.nombre(a) + ", en solo lectura");
    const seguir = ({ h, nombre }: (typeof equipo)[number]) =>
      salida.set(
        nombre,
        `${nombre}: conversación abierta de ${this.nombre(h.agente)}, «${this.titulo(h).slice(0, 60)}»`,
      );
    const orden = /^\/delegar\s+(\S+)\s+\S/i.exec(texto)?.[1];
    const pedido = this.proveedores.find((a) => clave(a) === orden?.toLowerCase());
    if (pedido) return nuevo(pedido);
    for (const [, nombre] of texto.matchAll(
      /(?:^|[\s(¿¡"'«])@([\p{L}\p{N}_-]+)(?=$|[\s,;:!?)"'»]|\.(?:\s|$))/gu,
    )) {
      const buscado = nombre.toLowerCase();
      const proveedor = this.proveedores.find((a) => clave(a) === buscado);
      const alta = this.nuevoConNombre(p, buscado);
      if (buscado === "todos") equipo.forEach(seguir);
      else if (proveedor) {
        nuevo(proveedor);
        equipo.filter((d) => d.h.agente === proveedor).forEach(seguir);
      } else if (alta)
        salida.set(
          alta.alias,
          `${alta.alias}: conversación nueva de ${this.nombre(alta.proveedor)} con ese nombre, en solo lectura`,
        );
      else equipo.filter((d) => d.nombre === buscado).forEach(seguir);
    }
    // Un nombre puesto a mano puede llevar espacios.
    for (const d of equipo) {
      const nombre = this.nombres[d.h.id];
      if (nombre?.includes(" ") && texto.toLowerCase().includes("@" + nombre.toLowerCase())) seguir(d);
    }
    return salida;
  }
  /** Por su contenido: la posición cambia si la conversación sigue en la terminal. */
  claveEncargo(p: Chat, e: Encargo) {
    let h = 0;
    for (const c of e.para + "\n" + e.texto) h = (Math.imul(h, 31) + c.codePointAt(0)!) | 0;
    return p.id + ":" + e.n + ":" + (h >>> 0).toString(36);
  }
  proveedorDe(p: Chat, para: string): Agent | undefined {
    return (
      this.proveedores.find((a) => clave(a) === para) ??
      this.destinos(p.id).find((d) => d.nombre === para)?.h.agente ??
      this.nuevoConNombre(p, para)?.proveedor
    );
  }
  /** Conversación que recibirá el encargo; la crea si hace falta. */
  protected destinatario(p: Chat, e: Encargo) {
    const abierta = this.destinos(p.id).find((d) => d.nombre === e.para)?.h;
    if (abierta) return abierta;
    const proveedor = this.proveedorDe(p, e.para);
    if (!proveedor) return;
    const nombre = this.nuevoConNombre(p, e.para)?.alias || e.titulo.slice(0, 60);
    const h = this.crear(proveedor, p.id, false);
    this.op(h).sub = this.op(p).sub;
    if (nombre) this.nombrar(h, nombre);
    return h;
  }
  protected prepararEntrega(p: Chat, e: Encargo) {
    if (!e.texto) return;
    const h = this.destinatario(p, e);
    if (!h) {
      this.fallar("El encargo no tiene un destinatario disponible.");
      return;
    }
    this.enviados.update((v) => ({ ...v, [this.claveEncargo(p, e)]: h.id }));
    this.recordar();
    return { h, texto: DELEGADA + e.texto };
  }
  async enviarEncargo(p: Chat, e: Encargo) {
    const entrega = this.prepararEntrega(p, e);
    if (entrega) await this.directo(entrega.h, entrega.texto);
  }
  propuestasEquipo(p: Chat) {
    if (p.padre || !this.op(p).coordinar || p.ocupado || p.fallo) return [];
    return (p.mensajes.at(-1) || "")
      .split("\n")
      .flatMap((linea) => {
        const m = /^\/mensaje @(\S+) (.+)$/i.exec(linea.trim());
        return m ? [{ destino: m[1], texto: m[2] }] : [];
      })
      .slice(0, 4);
  }
}
