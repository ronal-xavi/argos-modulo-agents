import { signal } from "@angular/core";
import { Chat } from "./control";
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
    this.resueltos.clear();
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
        this.error.set(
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
  async distribuir(p: Chat, destino: string, texto: string, propuesta = false) {
    const e = this.epoca;
    const lista = this.destinos(p.id);
    const todos = destino.toLowerCase() === "todos";
    const proveedor = this.proveedores.find((a) => clave(a) === clave(destino));
    const elegidos = lista.filter(
      ({ nombre, h }) =>
        todos ||
        (proveedor ? h.agente === proveedor : nombre === clave(destino)),
    );
    if (!elegidos.length && !propuesta) {
      const alta = this.nuevoConNombre(p, destino);
      if (alta) {
        this.menu.set("");
        return this.delegar(
          p,
          "/delegar " + alta.proveedor + " " + texto,
          alta.alias,
        );
      }
    }
    if (!todos && proveedor && !elegidos.length && !propuesta) {
      this.menu.set("");
      this.delegar(p, "/delegar " + proveedor + " " + texto);
      return true;
    }
    if (!elegidos.length || (!todos && elegidos.length !== 1)) {
      this.error.set(
        !elegidos.length
          ? "No hay un destinatario activo con ese nombre."
          : "Hay varios agentes de ese proveedor. Elige uno con @.",
      );
      return false;
    }
    if (this.enrutando().has(p.id)) return false;
    this.enrutando.update((ids) => new Set(ids).add(p.id));
    try {
      if (todos || propuesta) {
        const nombres = elegidos
          .map(({ nombre, h }) => h.agente + " · @" + nombre)
          .join(", ");
        if (
          !(await this.api.avisos.confirmar(
            "¿Enviar a " +
              nombres +
              "? Cada agente usará su propia sesión y cuota.\n\n" +
              texto,
          )) ||
          e !== this.epoca
        )
          return false;
      }
      if (
        e !== this.epoca ||
        elegidos.some(
          ({ h }) =>
            this.gestionSub() === h.id ||
            !this.equipoDe(p.id).some((x) => x.id === h.id),
        )
      ) {
        if (e === this.epoca)
          this.error.set("Cambió el equipo. Revisa los destinatarios.");
        return false;
      }
      this.menu.set("");
      this.error.set("");
      this.avisoEquipo.set(null);
      await Promise.all(
        elegidos.map(({ h }) => this.directo(h, texto, !todos && this.retorno)),
      );
      if (todos && e === this.epoca && !this.error())
        this.informar(p.id, "Destinatarios · " + elegidos.length);
      return true;
    } finally {
      if (e === this.epoca)
        this.enrutando.update(
          (ids) => new Set([...ids].filter((id) => id !== p.id)),
        );
    }
  }
  async dirigir(p: Chat) {
    const original = this.notas[p.id];
    const texto = original?.trim();
    const e = this.epoca;
    if (!texto || p.padre || !p.mensajes.length) return;
    if (this.imagenes()[p.id]) {
      this.error.set(
        "Envía la imagen desde el chat del destinatario o desde Oficina.",
      );
      return;
    }
    const candidatos = this.destinos(p.id)
      .map((d) => ({ ...d, alias: this.nombres[d.h.id] }))
      .filter(
        (d) =>
          d.alias?.includes(" ") &&
          texto.toLowerCase().startsWith("@" + d.alias.toLowerCase() + " "),
      )
      .sort((a, b) => b.alias.length - a.alias.length);
    if (
      candidatos.length > 1 &&
      candidatos[0].alias.length === candidatos[1].alias.length
    ) {
      this.error.set("Selecciona un destinatario único con @.");
      return;
    }
    const d = candidatos[0];
    const partes = /^@(\S+)\s+([\s\S]+)$/.exec(texto);
    if (!partes) {
      this.menu.set("Equipo");
      return;
    }
    const destinatario = d?.nombre || partes[1];
    const mensaje = d
      ? texto.slice(d.alias.length + 1).trim()
      : partes[2].trim();
    if (
      (await this.distribuir(p, destinatario, mensaje)) &&
      e === this.epoca &&
      this.notas[p.id] === original
    )
      this.notas[p.id] = "";
  }
  destinoEncargo(texto: string) {
    const orden =
      /^(?:por favor[, ]+)?(?:puedes\s+)?(?:m[aá]nda(?:le)?|env[ií]a(?:le)?|di(?:le)?|p[ií]de(?:le)?|delega(?:le)?|enc[aá]rga(?:le)?|solic[ií]ta(?:le)?|p[aá]sa(?:le)?)\s+(?:un mensaje\s+)?a\s+@([\w-]+)\b[,:]?\s+\S/iu.exec(
        texto.trim(),
      );
    const destino = orden?.[1]?.toLowerCase();
    return destino === "todos" ? undefined : destino;
  }
  encargo(p: Chat) {
    if (
      p.padre ||
      !p.opciones?.preparar ||
      p.ocupado ||
      p.fallo ||
      !p.mensajes.at(-1)?.trim() ||
      this.resueltos.get(p.id) === p.mensajes.length
    )
      return;
    const destino = this.destinoEncargo(p.mensajes.at(-2) || "");
    if (!destino) return;
    const proveedor = this.proveedores.find((a) => clave(a) === destino);
    const opciones = this.destinos(p.id).filter((d) =>
      proveedor ? d.h.agente === proveedor : d.nombre === destino,
    );
    const alta = this.nuevoConNombre(p, destino);
    return {
      destino,
      proveedor: proveedor || alta?.proveedor,
      alias: alta?.alias,
      opciones,
    };
  }
  descartarEncargo(p: Chat) {
    this.resueltos.set(p.id, p.mensajes.length);
    this.guardar();
  }
  async aprobarEncargo(p: Chat, texto: string, id?: string) {
    const b = this.encargo(p);
    if (!b || !texto.trim() || this.enrutando().has(p.id)) return;
    const destino = b.opciones.find((d) => d.h.id === id);
    if (destino) {
      this.descartarEncargo(p);
      await this.directo(destino.h, texto.trim());
    } else if (!id && b.proveedor && !b.opciones.length) {
      if (
        this.delegar(p, "/delegar " + b.proveedor + " " + texto.trim(), b.alias)
      ) {
        this.descartarEncargo(p);
        this.informar(p.id, "Subagente creado · " + b.proveedor);
      }
    }
  }
  propuestasEquipo(p: Chat) {
    if (p.opciones?.preparar) return [];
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
