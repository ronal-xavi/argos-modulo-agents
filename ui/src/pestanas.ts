import type { Cambios, Omitido } from "./cambios";
import type { Foco } from "./comparacion";
import { computed, signal } from "@angular/core";
import { Agent, Chat, Control } from "./control";
import {
  Direccion,
  Disposicion,
  EstadoGrupos,
  GruposStore,
  esDisposicion,
} from "./grupos";

interface Caja {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** Dónde caería la pestaña que se arrastra. */
type Destino =
  | { tipo: "barra"; grupo: number; antes?: string; barra: Caja; marca: Caja }
  | { tipo: "borde"; grupo: number; borde: Direccion; zona: Caja }
  | { tipo: "grupo"; grupo: number; zona: Caja; texto: string }
  | { tipo: "nada" };

interface AccionTab {
  texto: string;
  tecla?: string;
  hacer: () => void;
  no?: boolean;
}

/** Margen vertical alrededor de la barra que todavía cuenta como barra. */
const MARGEN_BARRA = 14;
/** Parte del grupo, desde su borde derecho o inferior, que divide al soltar. */
const BORDE = 0.3;
const MINIMO = { x: 260, y: 200 };
const PASO = 24;
const TEXTOS = {
  derecha: "Soltar para dividir a la derecha",
  abajo: "Soltar para dividir hacia abajo",
};

/**
 * Pestañas y grupos de Agents, con el comportamiento del editor de Archivos: se reordenan, se
 * llevan a otro grupo o dividen la pantalla al soltarlas en un borde. Las subpestañas hacen lo mismo,
 * pero solo dentro de la pestaña de su orquestador: cada una tiene sus propios grupos.
 *
 * En los métodos, «padre» es el orquestador cuyos grupos interiores se tocan; vacío, los principales.
 */
export abstract class Pestanas extends Control {
  readonly grupos = new GruposStore();
  /** Grupos dentro de la pestaña de cada orquestador. */
  private readonly interiores = new Map<string, GruposStore>();
  readonly fijadas = signal<ReadonlySet<string>>(new Set());
  /** Grupo que muestra el historial en lugar de su pestaña activa. */
  readonly inicioEn = signal<number | null>(null);
  private cerradas: string[] = [];

  readonly porId = computed(() => new Map(this.chats().map((s) => [s.id, s])));
  readonly tabs = computed(() => this.grupos.vista().orden);
  readonly seleccion = computed(
    () => this.chatDe(this.grupos.vista().actual)?.id ?? "",
  );
  readonly actual = computed(() => this.porId().get(this.seleccion()));
  /** Respuesta y archivo que se pidieron ver en el panel de cambios. */
  foco = signal<Foco | null>(null);
  viendoCambios(s: Chat, registro: number) {
    const f = this.foco();
    return this.panel() === "Comparación" && f?.id === s.id && f.registro === registro && !f.ruta;
  }
  verCambios(s: Chat, registro: number, ruta?: string) {
    if (!ruta && this.viendoCambios(s, registro)) {
      this.panel.set("");
      return;
    }
    this.menu.set("");
    this.foco.set({ id: s.id, registro, ruta });
    this.panel.set("Comparación");
  }
  /** Lo que no se pudo deshacer, por conversación y respuesta. */
  omitidos = signal<Record<string, Omitido[]>>({});
  volviendo = signal(false);
  readonly sinOmitidos: Omitido[] = [];
  async volverCambios(s: Chat, c: Cambios, rehacer: boolean) {
    if (this.volviendo()) return;
    const e = this.epoca,
      rutas = c.archivos.filter((a) => a.mas !== null && !!a.deshecho === rehacer).map((a) => a.ruta),
      lista = rutas.slice(0, 8).join("\n") + (rutas.length > 8 ? `\n…y ${rutas.length - 8} más` : "");
    if (
      !(await this.api.avisos.confirmar(
        rehacer
          ? "¿Rehacer los cambios de esta respuesta? Si un archivo cambió después de deshacerlo, no se toca.\n\n" + lista
          : "¿Deshacer los cambios de esta respuesta? Los archivos vuelven a como estaban antes. Si alguno cambió después, no se toca. Puedes rehacerlo desde la misma tarjeta.\n\n" + lista,
      )) ||
      e !== this.epoca ||
      this.volviendo()
    )
      return;
    this.volviendo.set(true);
    try {
      const r = await this.api.invocar<{ hechos: number; omitidos: Omitido[] }>("deshacerCambios", {
        id: s.id,
        registro: c.registro,
        rehacer,
      });
      if (e !== this.epoca) return;
      this.omitidos.update((o) => ({ ...o, [s.id + ":" + c.registro]: r.omitidos }));
      await this.refrescar();
    } catch (ex) {
      if (e === this.epoca) this.fallo(ex);
    } finally {
      this.volviendo.set(false);
    }
  }
  /** La oficina no cambia la conversación activa: allí manda la que se pulsó. */
  readonly comparada = computed(() =>
    this.oficina()
      ? this.porId().get(this.foco()?.id ?? "") ?? this.actual()
      : this.actual(),
  );
  readonly equipo = computed(() => {
    const s = this.actual();
    return s ? this.equipoDe(s.padre || s.id) : [];
  });
  /** Grupo de la esquina superior derecha: su barra lleva las herramientas. */
  readonly esquina = computed(() => {
    let n: Disposicion = this.grupos.vista().disposicion;
    while (!("grupo" in n))
      n = n.direccion === "derecha" ? n.segundo : n.primero;
    return n.grupo;
  });

  abstract inicio(): void;
  abstract bajar(id?: string): void;

  /** Da tipo al contexto de las plantillas. */
  comoChat(c: Chat) {
    return c;
  }
  tabsDe(grupo: number): Chat[] {
    return this.grupos
      .ordenar(
        this.tabs().map((ruta) => ({ ruta, fijada: this.fijadas().has(ruta) })),
        grupo,
      )
      .map((t) => this.porId().get(t.ruta))
      .filter((s): s is Chat => !!s);
  }
  tabActiva(grupo: number) {
    return this.porId().get(this.grupos.vista().activas.get(grupo) ?? "");
  }
  chatDe(grupo: number) {
    if (this.inicioEn() === grupo) return undefined;
    const tab = this.tabActiva(grupo);
    return tab && (this.subActiva(tab.id, this.focoInterior(tab.id)) ?? tab);
  }
  abstract parar(s: Chat): Promise<void>;
  abstract gestionarSub(
    h: Chat,
    accion: "archivar" | "restaurar" | "eliminar",
  ): Promise<void>;
  readonly ocultas = signal<ReadonlySet<string>>(new Set());
  historialEquipo(padre: string) {
    return this.chats().filter((s) => s.padre === padre);
  }
  equipoDe(padre: string) {
    return this.historialEquipo(padre).filter((s) => !s.archivada);
  }
  visibles(padre: string) {
    return this.equipoDe(padre).filter((h) => !this.ocultas().has(h.id));
  }
  cerrarSub(h: Chat, recordar = true) {
    if (!h.padre || (recordar && this.ocultas().has(h.id))) return;
    const p = h.padre;
    this.soltarFoco(h.id, p);
    this.almacen(p).olvidar(h.id);
    this.ocultas.update((ids) => {
      const next = new Set(ids);
      if (recordar) next.add(h.id);
      else next.delete(h.id);
      return next;
    });
    this.cerradas = this.cerradas.filter((id) => id !== h.id);
    if (recordar) this.cerradas = [...this.cerradas, h.id].slice(-20);
    this.menu.set("");
    this.guardar();
  }

  // ---- Grupos interiores ----

  almacen(padre: string): GruposStore {
    if (!padre) return this.grupos;
    let g = this.interiores.get(padre);
    if (!g) this.interiores.set(padre, (g = new GruposStore()));
    return g;
  }
  private focoInterior(padre: string) {
    const g = this.almacen(padre);
    const { actual } = g.vista();
    return g.existe(actual) ? actual : g.enOrden()[0];
  }
  /** Una subtarea nueva aparece junto a su orquestador. */
  private grupoSub(padre: string, id: string) {
    const g = this.almacen(padre);
    const { rutas } = g.vista();
    return rutas.get(id) ?? rutas.get(padre) ?? g.enOrden()[0];
  }
  /** Conversaciones de un grupo interior, con el orquestador siempre primero. */
  subsDe(padre: string, grupo: number): Chat[] {
    const orden = new Map(
      this.almacen(padre)
        .vista()
        .orden.map((id, i) => [id, i]),
    );
    const pos = (id: string) =>
      id === padre ? -1 : (orden.get(id) ?? orden.size);
    const p = this.porId().get(padre);
    return [...(p ? [p] : []), ...this.visibles(padre)]
      .filter((s) => this.grupoSub(padre, s.id) === grupo)
      .sort((a, b) => pos(a.id) - pos(b.id));
  }
  subActiva(padre: string, grupo: number): Chat | undefined {
    const lista = this.subsDe(padre, grupo);
    const id = this.almacen(padre).vista().activas.get(grupo);
    return lista.find((s) => s.id === id) ?? lista[0];
  }
  /** Anota el grupo de cada subtarea antes de cambiar la disposición. */
  private asentar(padre: string) {
    const g = this.almacen(padre);
    const ids = [padre, ...this.visibles(padre).map((s) => s.id)];
    const { rutas } = g.vista();
    for (const id of ids)
      if (!rutas.has(id)) g.agregar(id, this.grupoSub(padre, id));
    for (const id of rutas.keys()) if (!ids.includes(id)) g.olvidar(id);
  }
  enfocarSub(padre: string, grupo: number) {
    const g = this.almacen(padre);
    if (g.vista().actual === grupo) return;
    this.menu.set("");
    const s = this.subActiva(padre, grupo);
    g.enfocar(grupo, s?.id ?? null);
    if (s) void this.consultar(s.agente);
    this.guardar();
  }
  private grupoEn(id: string, padre: string) {
    return padre ? this.grupoSub(padre, id) : this.grupos.grupoDe(id);
  }
  private listaDe(padre: string, grupo: number) {
    return padre ? this.subsDe(padre, grupo) : this.tabsDe(grupo);
  }

  enfocarGrupo(grupo: number) {
    if (this.grupos.vista().actual === grupo) return;
    this.menu.set("");
    this.grupos.enfocar(grupo, this.tabActiva(grupo)?.id ?? null);
    const s = this.actual();
    if (s) void this.consultar(s.agente);
    this.guardar();
  }

  /** Abre la conversación donde ya esté, o en el grupo con foco. */
  mostrarChat(s: Chat) {
    const id = s.padre || s.id;
    if (s.padre && this.ocultas().has(s.id))
      this.ocultas.update((v) => new Set([...v].filter((k) => k !== s.id)));
    if (!this.tabs().includes(id))
      this.grupos.agregar(id, this.grupos.vista().actual);
    this.asentar(id);
    this.almacen(id).enfocar(this.grupoSub(id, s.id), s.id);
    const grupo = this.grupos.grupoDe(id);
    this.grupos.enfocar(grupo, id);
    if (this.inicioEn() === grupo) this.inicioEn.set(null);
  }

  cerrar(id: string) {
    this.menu.set("");
    if (!this.tabs().includes(id)) return;
    this.cerradas = [...this.cerradas.filter((c) => c !== id), id].slice(-20);
    this.soltarFoco(id);
    this.grupos.olvidar(id);
    this.fijadas.update((f) => new Set([...f].filter((k) => k !== id)));
    this.revisarInicio();
    if (!this.tabs().length) this.inicio();
    this.guardar();
    this.bajarTodo();
  }
  cerrarVarias(ids: string[]) {
    for (const id of ids) if (!this.fijadas().has(id)) this.cerrar(id);
  }
  reabrir() {
    while (this.cerradas.length) {
      const s = this.porId().get(this.cerradas.pop()!);
      if (
        !s ||
        s.archivada ||
        this.tabs().includes(s.id) ||
        (s.padre &&
          (!this.ocultas().has(s.id) || this.porId().get(s.padre)?.archivada))
      )
        continue;
      this.abrir(s);
      return;
    }
  }
  /** Si la pestaña era la activa de su grupo, pasa el turno a su vecina. */
  private soltarFoco(id: string, padre = "") {
    const g = this.almacen(padre);
    const grupo = this.grupoEn(id, padre);
    const activa = padre ? this.subActiva(padre, grupo) : this.tabActiva(grupo);
    if (activa?.id !== id) return;
    const lista = this.listaDe(padre, grupo);
    const i = lista.findIndex((s) => s.id === id);
    const vecina = lista[i + 1] ?? lista[i - 1];
    if (vecina) g.enfocar(grupo, vecina.id);
  }
  private revisarInicio() {
    const en = this.inicioEn();
    if (en !== null && !this.grupos.existe(en)) this.inicioEn.set(null);
  }
  private bajarTodo() {
    for (const g of this.grupos.enOrden()) {
      const p = this.tabActiva(g);
      if (p)
        for (const n of this.almacen(p.id).enOrden())
          this.bajar(this.subActiva(p.id, n)?.id);
    }
  }

  moverTab(id: string, destino: number, antes?: string, padre = "") {
    const g = this.almacen(padre);
    const s = this.porId().get(id);
    if (!s || !g.existe(destino)) return;
    if (padre) this.asentar(padre);
    if (this.grupoEn(id, padre) !== destino) this.soltarFoco(id, padre);
    g.mover(id, destino, antes);
    if (!padre) {
      if (this.inicioEn() === destino) this.inicioEn.set(null);
      this.revisarInicio();
    }
    void this.consultar(s.agente);
    this.guardar();
    this.bajarTodo();
  }
  puedeDividir(id: string, padre = "") {
    return this.listaDe(padre, this.grupoEn(id, padre)).length > 1;
  }
  dividirCon(id: string, direccion: Direccion, grupo?: number, padre = "") {
    if (padre) this.asentar(padre);
    const propio = this.grupoEn(id, padre);
    const origen = grupo ?? propio;
    if (origen === propio && !this.puedeDividir(id, padre)) return;
    const nuevo = this.almacen(padre).dividir(origen, direccion);
    if (nuevo !== undefined) this.moverTab(id, nuevo, undefined, padre);
  }
  /** Vuelve a un solo grupo dentro de la pestaña del orquestador. */
  reunir(padre: string) {
    this.almacen(padre).unir(this.actual()?.id ?? padre);
    this.guardar();
    this.bajarTodo();
  }
  fijar(id: string) {
    this.fijadas.update((f) => {
      const n = new Set(f);
      if (!n.delete(id)) n.add(id);
      return n;
    });
    this.guardar();
  }

  // ---- Guardar y recuperar ----
  protected readonly resueltos = new Map<string, number>();

  clave() {
    return "argos.agents.tabs." + this.ws()?.id;
  }
  guardar() {
    const plano = (v: EstadoGrupos) => ({
      disposicion: v.disposicion,
      actual: v.actual,
      rutas: [...v.rutas],
      activas: [...v.activas],
      tabs: v.orden,
    });
    try {
      localStorage.setItem(
        this.clave(),
        JSON.stringify({
          ...plano(this.grupos.vista()),
          id: this.seleccion(),
          interiores: [...this.interiores]
            .filter(([p]) => this.porId().has(p))
            .map(([p, g]) => [p, plano(g.vista())]),
          fijadas: [...this.fijadas()],
          ocultas: [...this.ocultas()],
          encargosResueltos: Object.fromEntries(this.resueltos),
        }),
      );
    } catch {}
  }
  vaciarPestanas() {
    this.grupos.restaurar();
    this.interiores.clear();
    this.ocultas.set(new Set());
    this.fijadas.set(new Set());
    this.inicioEn.set(null);
    this.cerradas = [];
  }
  /** Recupera las pestañas guardadas, también las de versiones sin grupos. */
  recuperar(lista: Chat[]) {
    let e: Record<string, any> = {};
    try {
      e = JSON.parse(localStorage.getItem(this.clave()) || "{}") ?? {};
    } catch {}
    const ver = new Map(lista.map((s) => [s.id, s]));
    this.resueltos.clear();
    for (const s of lista) {
      if (s.opciones?.preparar && e["encargosResueltos"]?.[s.id] === s.mensajes.length)
        this.resueltos.set(s.id, s.mensajes.length);
    }
    this.ocultas.set(
      new Set(
        Array.isArray(e["ocultas"])
          ? e["ocultas"].filter((id: string) => ver.get(id)?.padre)
          : [],
      ),
    );
    const vale = (id: string) => {
      const s = ver.get(id);
      return (
        !!s &&
        !this.ocultas().has(id) &&
        !s.archivada &&
        !(s.padre && ver.get(s.padre)?.archivada)
      );
    };
    const lee = (v: unknown) => (Array.isArray(v) ? v : []);
    const estado = (
      g: Record<string, any>,
      cabe: (id: string) => boolean,
    ): EstadoGrupos | undefined => {
      if (!esDisposicion(g["disposicion"])) return undefined;
      return {
        disposicion: g["disposicion"],
        actual: Number(g["actual"]) || 0,
        rutas: new Map(lee(g["rutas"]).filter(([id]) => cabe(id))),
        activas: new Map(lee(g["activas"]).filter(([, id]) => cabe(id))),
        orden: lee(g["tabs"]).filter(cabe),
      };
    };
    // Las subtareas que versiones anteriores abrían como pestaña vuelven con su orquestador.
    const principal = (id: string) => vale(id) && !ver.get(id)!.padre;
    const orden = lee(e["tabs"]).filter(principal) as string[];
    const guardado = estado(e, principal);
    if (guardado) this.grupos.restaurar(guardado);
    for (const [p, g] of lee(e["interiores"])) {
      const dentro = estado(
        g ?? {},
        (id) => id === p || (vale(id) && ver.get(id)?.padre === p),
      );
      if (!dentro || !ver.has(p)) continue;
      this.almacen(p).restaurar(dentro);
      this.almacen(p).enfocar(this.focoInterior(p), null);
      const activa = dentro.activas.get(this.focoInterior(p));
      if (activa) this.almacen(p).enfocar(this.focoInterior(p), activa);
    }
    const primero = this.grupos.enOrden()[0];
    for (const id of orden)
      if (
        !this.grupos.vista().rutas.has(id) ||
        !this.grupos.existe(this.grupos.grupoDe(id))
      )
        this.grupos.agregar(id, primero);
    this.fijadas.set(new Set(lee(e["fijadas"]).filter(vale)));
    const ultima = ver.get(e["id"]);
    const foco = this.grupos.existe(this.grupos.vista().actual)
      ? this.grupos.vista().actual
      : primero;
    for (const g of this.grupos.enOrden())
      this.grupos.enfocar(
        g,
        this.tabActiva(g)?.id ?? this.tabsDe(g)[0]?.id ?? null,
      );
    this.grupos.enfocar(foco, this.tabActiva(foco)?.id ?? null);
    if (
      ultima &&
      vale(ultima.id) &&
      this.tabs().includes(ultima.padre || ultima.id)
    )
      this.abrir(ultima);
    else this.inicioEn.set(foco);
  }

  // ---- Arrastrar ----

  readonly arrastrada = signal<{ id: string; padre: string } | null>(null);
  readonly puntero = signal({ x: 0, y: 0 });
  readonly destino = signal<Destino>({ tipo: "nada" });
  private limpiar?: () => void;
  seArrastra(id: string, padre = "") {
    const a = this.arrastrada();
    return a?.id === id && a.padre === padre;
  }

  private raiz() {
    return this.host.nativeElement.querySelector(".ag-root") as HTMLElement;
  }
  /** De coordenadas de la ventana a las de la capa que cubre el módulo. */
  private local(c: Caja): Caja {
    const r = this.raiz().getBoundingClientRect();
    return {
      left: c.left - r.left,
      top: c.top - r.top,
      width: c.width,
      height: c.height,
    };
  }
  /** Sigue el puntero hasta soltar. Escape o perder el puntero cancelan. */
  private seguir(
    ev: PointerEvent,
    mover: (e: PointerEvent) => void,
    fin: (e: PointerEvent | null) => void,
  ) {
    this.limpiar?.();
    const doc = (ev.currentTarget as HTMLElement).ownerDocument;
    const mio = (fn: (e: PointerEvent) => void) => (e: PointerEvent) => {
      if (e.pointerId === ev.pointerId) fn(e);
    };
    const acabar = (e: PointerEvent | null) => {
      this.limpiar?.();
      fin(e);
    };
    const move = mio(mover),
      up = mio((e) => acabar(e)),
      cancel = mio(() => acabar(null));
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      acabar(null);
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", cancel);
    doc.addEventListener("keydown", tecla, true);
    doc.documentElement.style.setProperty("-webkit-user-select", "none");
    this.limpiar = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", cancel);
      doc.removeEventListener("keydown", tecla, true);
      doc.documentElement.style.removeProperty("-webkit-user-select");
      this.limpiar = undefined;
    };
  }
  soltarTodo() {
    this.limpiar?.();
    this.arrastrada.set(null);
    this.separador.set(null);
  }

  iniciarArrastre(ev: PointerEvent, id: string, padre = "") {
    if (
      ev.button !== 0 ||
      !ev.isPrimary ||
      (ev.target as HTMLElement).closest(".x, input")
    )
      return;
    const tab = ev.currentTarget as HTMLElement;
    // Sin esto WebKit empieza a seleccionar texto. El foco se pone a mano.
    ev.preventDefault();
    tab.focus({ preventScroll: true });
    try {
      tab.setPointerCapture(ev.pointerId);
    } catch {}
    const { clientX: x0, clientY: y0 } = ev;
    this.seguir(
      ev,
      (e) => {
        if (
          !this.arrastrada() &&
          Math.hypot(e.clientX - x0, e.clientY - y0) < 6
        )
          return;
        this.menu.set("");
        this.arrastrada.set({ id, padre });
        this.puntero.set({ x: e.clientX, y: e.clientY });
        this.desplazarBarra(e.clientX, e.clientY);
        this.destino.set(this.destinoEn(e.clientX, e.clientY, id, padre));
      },
      (e) => {
        const arrastraba = this.arrastrada();
        this.arrastrada.set(null);
        this.destino.set({ tipo: "nada" });
        if (e && arrastraba)
          this.soltar(
            id,
            padre,
            this.destinoEn(e.clientX, e.clientY, id, padre),
          );
      },
    );
  }
  private soltar(id: string, padre: string, d: Destino) {
    if (d.tipo === "barra") this.moverTab(id, d.grupo, d.antes, padre);
    if (d.tipo === "grupo") this.moverTab(id, d.grupo, undefined, padre);
    if (d.tipo === "borde") this.dividirCon(id, d.borde, d.grupo, padre);
  }
  /** Grupos donde puede caer: los principales o los de la pestaña del orquestador. */
  private secciones(padre: string) {
    return Array.from(
      this.raiz().querySelectorAll<HTMLElement>(
        padre ? `[data-interior="${padre}"] [data-subgrupo]` : "[data-grupo]",
      ),
    ).map((el) => ({
      el,
      grupo: Number(el.dataset[padre ? "subgrupo" : "grupo"]),
      barra: el.querySelector<HTMLElement>(padre ? ".ag-subrow" : ".ag-bar"),
    }));
  }
  private destinoEn(x: number, y: number, id: string, padre: string): Destino {
    const secciones = this.secciones(padre);
    const en = (r: Caja, m = 0) =>
      x >= r.left &&
      x <= r.left + r.width &&
      y >= r.top - m &&
      y <= r.top + r.height + m;
    for (const { grupo, barra } of secciones) {
      const r = barra?.getBoundingClientRect();
      if (!barra || !r || !en(r, MARGEN_BARRA)) continue;
      const lista = this.listaDe(padre, grupo)
        .map((t) => t.id)
        .filter((k) => k !== id);
      // Delante van las fijadas o, en una pestaña, su orquestador.
      const delante = (k: string) =>
        padre ? k === padre : this.fijadas().has(k);
      const n = lista.filter(delante).length;
      const { antes, marca } = this.insercion(barra, r, x, lista, (i) =>
        delante(id) ? Math.min(i, n) : Math.max(i, n),
      );
      return { tipo: "barra", grupo, antes, barra: r, marca };
    }
    for (const { el, grupo } of secciones) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || !en(r)) continue;
      const propio = this.grupoEn(id, padre) === grupo;
      const dx = (r.right - x) / r.width,
        dy = (r.bottom - y) / r.height;
      if (dx < BORDE || dy < BORDE) {
        // Dividir el propio grupo con su única pestaña lo dejaría vacío.
        if (propio && !this.puedeDividir(id, padre)) return { tipo: "nada" };
        const { left, top, width, height } = r;
        return dx < dy
          ? {
              tipo: "borde",
              grupo,
              borde: "derecha",
              zona: { left: left + width / 2, top, width: width / 2, height },
            }
          : {
              tipo: "borde",
              grupo,
              borde: "abajo",
              zona: { left, top: top + height / 2, width, height: height / 2 },
            };
      }
      if (propio) return { tipo: "nada" };
      return {
        tipo: "grupo",
        grupo,
        zona: r,
        texto: "Soltar para mover a este grupo",
      };
    }
    return { tipo: "nada" };
  }
  /** Punto de inserción en una barra, sin contar la pestaña que se arrastra. */
  private insercion(
    el: HTMLElement,
    barra: Caja,
    x: number,
    lista: string[],
    limitar = (i: number) => i,
  ) {
    const cajas = new Map(
      Array.from(el.querySelectorAll<HTMLElement>("[data-tab]")).map((t) => [
        t.dataset["tab"],
        t.getBoundingClientRect(),
      ]),
    );
    let i = lista.findIndex((id) => {
      const r = cajas.get(id);
      return !!r && x < r.left + r.width / 2;
    });
    i = limitar(i < 0 ? lista.length : i);
    const left =
      cajas.get(lista[i])?.left ??
      cajas.get(lista[i - 1])?.right ??
      barra.left + 2;
    return {
      antes: lista[i] as string | undefined,
      marca: {
        left: left - 1,
        top: barra.top + 3,
        width: 2,
        height: barra.height - 6,
      },
    };
  }
  /** Cerca de los extremos de una barra, la desplaza para alcanzar las pestañas ocultas. */
  private desplazarBarra(x: number, y: number) {
    for (const el of this.host.nativeElement.querySelectorAll(
      ".ag-tabs, .ag-subtabs",
    ) as NodeListOf<HTMLElement>) {
      const r = el.getBoundingClientRect();
      if (!r.width || y < r.top || y > r.bottom) continue;
      if (x > r.left && x < r.left + 36) el.scrollLeft -= 14;
      else if (x < r.right && x > r.right - 36) el.scrollLeft += 14;
    }
  }
  readonly guia = computed(() => {
    const d = this.destino();
    if (!this.arrastrada()) return null;
    if (d.tipo === "barra")
      return { barra: this.local(d.barra), marca: this.local(d.marca) };
    if (d.tipo === "borde")
      return { zona: this.local(d.zona), texto: TEXTOS[d.borde] };
    if (d.tipo === "grupo") return { zona: this.local(d.zona), texto: d.texto };
    return null;
  });
  readonly fantasma = computed(() => {
    const s = this.porId().get(this.arrastrada()?.id ?? "");
    if (!s) return null;
    const { x, y } = this.puntero();
    const c = this.local({ left: x + 12, top: y + 12, width: 0, height: 0 });
    return { s, left: c.left, top: c.top };
  });

  // ---- Separadores entre grupos ----

  readonly separador = signal<{
    padre: string;
    camino: string;
    eje: "x" | "y";
    proporcion: number;
  } | null>(null);
  plantilla(n: Disposicion, camino: string, padre: string) {
    if ("grupo" in n) return "";
    const s = this.separador();
    const p =
      s?.camino === camino && s.padre === padre
        ? s.proporcion
        : (n.proporcion ?? 0.5);
    return `minmax(0, ${p}fr) 1px minmax(0, ${1 - p}fr)`;
  }
  private medidas(el: HTMLElement, n: Disposicion) {
    const r = el.parentElement!.getBoundingClientRect();
    const eje: "x" | "y" =
      "direccion" in n && n.direccion === "abajo" ? "y" : "x";
    const total = (eje === "y" ? r.height : r.width) - 1;
    const primero =
      total * (("proporcion" in n ? n.proporcion : undefined) ?? 0.5);
    return { eje, total, primero };
  }
  private proporcion(primero: number, total: number, minimo: number) {
    if (total < minimo * 2) return 0.5;
    const n = Math.min(Math.max(primero, minimo), total - minimo) / total;
    return Math.round(n * 1000) / 1000;
  }
  iniciarSeparador(
    ev: PointerEvent,
    n: Disposicion,
    camino: string,
    padre: string,
  ) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const m = this.medidas(ev.currentTarget as HTMLElement, n);
    const lee = (e: PointerEvent) => (m.eje === "x" ? e.clientX : e.clientY);
    const inicio = lee(ev);
    this.seguir(
      ev,
      (e) =>
        this.separador.set({
          padre,
          camino,
          eje: m.eje,
          proporcion: this.proporcion(
            m.primero + lee(e) - inicio,
            m.total,
            MINIMO[m.eje],
          ),
        }),
      (e) => {
        const s = this.separador();
        this.separador.set(null);
        if (e && s) this.repartir(camino, s.proporcion, padre);
      },
    );
  }
  repartir(camino: string, proporcion: number | null, padre: string) {
    this.almacen(padre).redimensionar(camino, proporcion);
    this.guardar();
  }
  tecladoSeparador(
    ev: KeyboardEvent,
    n: Disposicion,
    camino: string,
    padre: string,
  ) {
    const m = this.medidas(ev.currentTarget as HTMLElement, n);
    const i = (
      m.eje === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"]
    ).indexOf(ev.key);
    if (i < 0) return;
    ev.preventDefault();
    this.repartir(
      camino,
      this.proporcion(m.primero + (i ? PASO : -PASO), m.total, MINIMO[m.eje]),
      padre,
    );
  }

  // ---- Menú contextual y teclado ----

  readonly menuTab = signal<{
    id: string;
    padre: string;
    left: number;
    top: number;
  } | null>(null);
  abrirMenuTab(ev: Event, id: string, padre = "") {
    ev.preventDefault();
    ev.stopPropagation();
    this.menu.set("");
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const m = ev as MouseEvent;
    const c = this.local({
      left: m.clientX || r.left + 12,
      top: m.clientY || r.bottom,
      width: 0,
      height: 0,
    });
    const raiz = this.raiz().getBoundingClientRect();
    this.menuTab.set({
      id,
      padre,
      left: Math.max(4, Math.min(c.left, raiz.width - 230)),
      top: Math.max(4, Math.min(c.top, raiz.height - 290)),
    });
    setTimeout(() =>
      this.raiz().querySelector<HTMLElement>(".ag-menu-tab button")?.focus(),
    );
  }
  cerrarMenuTab(enfocar = false) {
    const m = this.menuTab();
    this.menuTab.set(null);
    if (enfocar && m) this.enfocarTab(m.id, m.padre);
  }
  accionesTab(id: string, padre = ""): AccionTab[] {
    const s = this.porId().get(id);
    const no = !this.puedeDividir(id, padre);
    const dividir: AccionTab[] = [
      {
        texto: "Dividir a la derecha",
        hacer: () => this.dividirCon(id, "derecha", undefined, padre),
        no,
      },
      {
        texto: "Dividir abajo",
        hacer: () => this.dividirCon(id, "abajo", undefined, padre),
        no,
      },
    ];
    const renombrar: AccionTab = {
      texto: "Renombrar",
      tecla: "F2",
      hacer: () => s && this.editarNombre(s),
    };
    if (padre)
      return [
        ...dividir,
        {
          texto: "Reunir en un grupo",
          hacer: () => this.reunir(padre),
          no: this.almacen(padre).enOrden().length < 2,
        },
        ...(id === padre || !s
          ? []
          : [
              renombrar,
              {
                texto: "Cerrar subpestaña",
                tecla: "⌘W",
                hacer: () => this.cerrarSub(s),
              },
              ...(s.ocupado
                ? [{ texto: "Detener", hacer: () => void this.parar(s) }]
                : []),
              {
                texto: "Archivar",
                no: s.ocupado || !s.mensajes.length,
                hacer: () => void this.gestionarSub(s, "archivar"),
              },
              {
                texto: "Eliminar de Agents",
                no: s.ocupado,
                hacer: () => void this.gestionarSub(s, "eliminar"),
              },
            ]),
      ];
    const lista = this.tabsDe(this.grupos.grupoDe(id)).map((t) => t.id);
    const libres = (ids: string[]) => ids.filter((k) => !this.fijadas().has(k));
    const otras = libres(lista.filter((k) => k !== id));
    const derecha = libres(lista.slice(lista.indexOf(id) + 1));
    return [
      { texto: "Cerrar", tecla: "⌘W", hacer: () => this.cerrar(id) },
      {
        texto: "Cerrar las demás",
        hacer: () => this.cerrarVarias(otras),
        no: !otras.length,
      },
      {
        texto: "Cerrar las de la derecha",
        hacer: () => this.cerrarVarias(derecha),
        no: !derecha.length,
      },
      { texto: "Cerrar todas", hacer: () => this.cerrarVarias(lista) },
      {
        texto: this.fijadas().has(id) ? "Desfijar pestaña" : "Fijar pestaña",
        hacer: () => this.fijar(id),
      },
      ...dividir,
      renombrar,
    ];
  }
  tecladoMenu(ev: KeyboardEvent) {
    ev.stopPropagation();
    if (ev.key === "Escape" || ev.key === "Tab") {
      ev.preventDefault();
      this.cerrarMenuTab(true);
      return;
    }
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    ev.preventDefault();
    const b = Array.from(
      (ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
        "button:not([disabled])",
      ),
    );
    const i = b.indexOf(ev.target as HTMLElement);
    b[(i + (ev.key === "ArrowDown" ? 1 : -1) + b.length) % b.length]?.focus();
  }
  private enfocarTab(id: string, padre = "") {
    const zona = padre ? `[data-interior="${padre}"]` : ".ag-bar";
    setTimeout(() =>
      this.raiz()
        .querySelector<HTMLElement>(`${zona} [data-tab="${id}"]`)
        ?.focus(),
    );
  }
  tecladoTab(ev: KeyboardEvent, s: Chat, lista: Chat[], padre = "") {
    if (ev.target !== ev.currentTarget) return;
    const i = lista.findIndex((t) => t.id === s.id);
    if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
      const paso = ev.key === "ArrowRight" ? 1 : -1;
      const otra = lista[(i + paso + lista.length) % lista.length];
      this.abrir(otra);
      this.enfocarTab(otra.id, padre);
    } else if (ev.key === "Enter" || ev.key === " ") this.abrir(s);
    else if (ev.key === "F2" && s.id !== padre) this.editarNombre(s);
    else if (s.id !== padre && (ev.key === "Delete" || ev.key === "Backspace"))
      padre ? this.cerrarSub(s) : this.cerrar(s.id);
    else if ((ev.key === "F10" && ev.shiftKey) || ev.key === "ContextMenu")
      this.abrirMenuTab(ev, s.id, padre);
    else return;
    ev.preventDefault();
  }
  /** Atajos con el foco dentro de Agents, los mismos que en Archivos. */
  atajos(ev: KeyboardEvent) {
    // Las pestañas quedan debajo de la oficina: no se tocan sin verlas.
    if (this.oficina()) return;
    const grupo = this.grupos.vista().actual;
    const activa = this.tabActiva(grupo);
    if (ev.metaKey && !ev.altKey && !ev.ctrlKey && ev.code === "KeyW") {
      if (!activa || ev.shiftKey) return;
      const actual = this.actual();
      if (actual?.padre && !(ev.target as HTMLElement)?.closest?.(".ag-bar"))
        this.cerrarSub(actual);
      else this.cerrar(activa.id);
    } else if (ev.metaKey && ev.shiftKey && ev.code === "KeyT") this.reabrir();
    else if (ev.ctrlKey && !ev.metaKey && ev.key === "Tab") {
      const lista = this.tabsDe(grupo);
      const i = lista.findIndex((s) => s.id === activa?.id);
      const paso = ev.shiftKey ? -1 : 1;
      const otra = lista[(i + paso + lista.length) % lista.length];
      if (otra) this.abrir(otra);
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
  }
  inicioDe(grupo: number, a: Agent) {
    this.enfocarGrupo(grupo);
    this.inicio();
    this.seleccionar(a);
  }
  abstract seleccionar(a: Agent): void;
}
