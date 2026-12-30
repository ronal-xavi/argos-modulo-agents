import { computed, signal } from "@angular/core";
import { Agent, Chat, Control } from "./control";
import { Direccion, Disposicion, GruposStore, esDisposicion } from "./grupos";

interface Caja {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** Dónde caería la pestaña que se arrastra. */
type Destino =
  | { tipo: "barra"; grupo: number; antes?: string; barra: Caja; marca: Caja }
  | { tipo: "sub"; padre: string; antes?: string; barra: Caja; marca: Caja }
  | { tipo: "borde"; grupo: number; borde: Direccion; zona: Caja }
  | { tipo: "grupo"; grupo: number; zona: Caja; texto: string }
  | { tipo: "nada" };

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
 * llevan a otro grupo o dividen la pantalla al soltarlas en un borde. Una subpestaña arrastrada
 * fuera de su barra se abre como pestaña propia y, al cerrarla, vuelve con su orquestador.
 */
export abstract class Pestanas extends Control {
  readonly grupos = new GruposStore();
  /** Subtarea que muestra cada pestaña de orquestador. */
  readonly subvista = signal<Record<string, string>>({});
  readonly ordenSub = signal<Record<string, string[]>>({});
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
  readonly equipo = computed(() => {
    const s = this.actual();
    return s ? this.equipoDe(s.padre || s.id) : [];
  });
  /** Grupo de la esquina superior derecha: su barra lleva las herramientas. */
  readonly esquina = computed(() => {
    let n: Disposicion = this.grupos.vista().disposicion;
    while (!("grupo" in n)) n = n.direccion === "derecha" ? n.segundo : n.primero;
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
    return tab && (this.porId().get(this.subvista()[tab.id]) ?? tab);
  }
  equipoDe(padre: string) {
    const orden = this.ordenSub()[padre] ?? [];
    const pos = (id: string) =>
      orden.includes(id) ? orden.indexOf(id) : Infinity;
    return this.chats()
      .filter((s) => s.padre === padre)
      .sort((a, b) => (pos(a.id) === pos(b.id) ? 0 : pos(a.id) - pos(b.id)));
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
    const id = this.tabs().includes(s.id) ? s.id : s.padre || s.id;
    if (!this.tabs().includes(id))
      this.grupos.agregar(id, this.grupos.vista().actual);
    this.subvista.update((v) => {
      const n = { ...v };
      if (id === s.id) delete n[id];
      else n[id] = s.id;
      return n;
    });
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
      if (!s || s.archivada || this.tabs().includes(s.id)) continue;
      if (s.padre) this.moverTab(s.id, this.grupos.vista().actual);
      else this.abrir(s);
      return;
    }
  }
  /** Si la pestaña era la activa de su grupo, pasa el turno a su vecina. */
  private soltarFoco(id: string) {
    const grupo = this.grupos.grupoDe(id);
    if (this.tabActiva(grupo)?.id !== id) return;
    const lista = this.tabsDe(grupo);
    const i = lista.findIndex((s) => s.id === id);
    const vecina = lista[i + 1] ?? lista[i - 1];
    if (vecina) this.grupos.enfocar(grupo, vecina.id);
  }
  private revisarInicio() {
    const en = this.inicioEn();
    if (en !== null && !this.grupos.existe(en)) this.inicioEn.set(null);
  }
  private bajarTodo() {
    for (const g of this.grupos.enOrden()) this.bajar(this.chatDe(g)?.id);
  }

  moverTab(id: string, destino: number, antes?: string) {
    const s = this.porId().get(id);
    if (!s || !this.grupos.existe(destino)) return;
    if (this.tabs().includes(id) && this.grupos.grupoDe(id) !== destino)
      this.soltarFoco(id);
    this.grupos.mover(id, destino, antes);
    if (s.padre && this.subvista()[s.padre] === id)
      this.subvista.update((v) => {
        const n = { ...v };
        delete n[s.padre!];
        return n;
      });
    if (this.inicioEn() === destino) this.inicioEn.set(null);
    this.revisarInicio();
    void this.consultar(s.agente);
    this.guardar();
    this.bajarTodo();
  }
  puedeDividir(id: string) {
    return (
      !this.tabs().includes(id) ||
      this.tabsDe(this.grupos.grupoDe(id)).length > 1
    );
  }
  dividirCon(id: string, direccion: Direccion, grupo?: number) {
    const origen =
      grupo ??
      (this.tabs().includes(id)
        ? this.grupos.grupoDe(id)
        : this.grupos.vista().actual);
    if (origen === this.grupos.grupoDe(id) && !this.puedeDividir(id)) return;
    const nuevo = this.grupos.dividir(origen, direccion);
    if (nuevo !== undefined) this.moverTab(id, nuevo);
  }
  /** Coloca una subtarea en la barra de su orquestador. */
  private moverSub(id: string, padre: string, antes?: string) {
    const ids = this.equipoDe(padre)
      .map((s) => s.id)
      .filter((k) => k !== id);
    const i = antes ? ids.indexOf(antes) : -1;
    ids.splice(i < 0 ? ids.length : i, 0, id);
    this.ordenSub.update((v) => ({ ...v, [padre]: ids }));
    if (this.tabs().includes(id)) {
      this.soltarFoco(id);
      this.grupos.olvidar(id);
      this.revisarInicio();
    }
    const s = this.porId().get(id);
    if (s) this.abrir(s);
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

  clave() {
    return "argos.agents.tabs." + this.ws()?.id;
  }
  guardar() {
    const v = this.grupos.vista();
    try {
      localStorage.setItem(
        this.clave(),
        JSON.stringify({
          tabs: v.orden,
          id: this.seleccion(),
          disposicion: v.disposicion,
          actual: v.actual,
          rutas: [...v.rutas],
          activas: [...v.activas],
          sub: this.subvista(),
          ordenSub: this.ordenSub(),
          fijadas: [...this.fijadas()],
        }),
      );
    } catch {}
  }
  vaciarPestanas() {
    this.grupos.restaurar();
    this.subvista.set({});
    this.ordenSub.set({});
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
    const vale = (id: string) => {
      const s = ver.get(id);
      return !!s && !s.archivada && !(s.padre && ver.get(s.padre)?.archivada);
    };
    const lee = (v: unknown) => (Array.isArray(v) ? v : []);
    const orden = lee(e["tabs"]).filter(vale) as string[];
    const rutas = new Map<string, number>(
      lee(e["rutas"]).filter(([id]) => orden.includes(id)),
    );
    if (esDisposicion(e["disposicion"])) {
      for (const id of orden) if (!rutas.has(id)) rutas.set(id, -1);
      this.grupos.restaurar({
        disposicion: e["disposicion"],
        actual: Number(e["actual"]) || 0,
        rutas,
        activas: new Map(
          lee(e["activas"]).filter(([, id]) => orden.includes(id)),
        ),
        orden,
      });
    }
    const primero = this.grupos.enOrden()[0];
    for (const id of orden)
      if (!this.tabs().includes(id) || !this.grupos.existe(this.grupos.grupoDe(id)))
        this.grupos.agregar(id, primero);
    this.fijadas.set(new Set(lee(e["fijadas"]).filter(vale)));
    this.ordenSub.set(e["ordenSub"] ?? {});
    this.subvista.set(
      Object.fromEntries(
        Object.entries((e["sub"] ?? {}) as Record<string, string>).filter(
          ([p, h]) => ver.get(h)?.padre === p && !orden.includes(h),
        ),
      ),
    );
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
    if (ultima && vale(ultima.id) && this.tabs().includes(ultima.padre || ultima.id))
      this.abrir(ultima);
    else this.inicioEn.set(foco);
  }

  // ---- Arrastrar ----

  readonly arrastrada = signal<string | null>(null);
  readonly puntero = signal({ x: 0, y: 0 });
  readonly destino = signal<Destino>({ tipo: "nada" });
  private limpiar?: () => void;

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

  iniciarArrastre(ev: PointerEvent, id: string) {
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
        this.arrastrada.set(id);
        this.puntero.set({ x: e.clientX, y: e.clientY });
        this.desplazarBarra(e.clientX, e.clientY);
        this.destino.set(this.destinoEn(e.clientX, e.clientY, id));
      },
      (e) => {
        const arrastraba = this.arrastrada();
        this.arrastrada.set(null);
        this.destino.set({ tipo: "nada" });
        if (e && arrastraba)
          this.soltar(id, this.destinoEn(e.clientX, e.clientY, id));
      },
    );
  }
  private soltar(id: string, d: Destino) {
    if (d.tipo === "barra") this.moverTab(id, d.grupo, d.antes);
    if (d.tipo === "grupo") this.moverTab(id, d.grupo);
    if (d.tipo === "borde") this.dividirCon(id, d.borde, d.grupo);
    if (d.tipo === "sub") this.moverSub(id, d.padre, d.antes);
  }
  private secciones() {
    return Array.from(
      this.host.nativeElement.querySelectorAll("[data-grupo]"),
    ) as HTMLElement[];
  }
  private destinoEn(x: number, y: number, id: string): Destino {
    const s = this.porId().get(id);
    const secciones = this.secciones();
    const en = (r: Caja, m = 0) =>
      x >= r.left &&
      x <= r.left + r.width &&
      y >= r.top - m &&
      y <= r.top + r.height + m;
    if (s?.padre)
      for (const el of secciones) {
        const sub = el.querySelector<HTMLElement>(
          `[data-subbarra="${s.padre}"]`,
        );
        const r = sub?.getBoundingClientRect();
        if (!sub || !r || !en(r)) continue;
        const { antes, marca } = this.insercion(
          sub,
          r,
          x,
          this.equipoDe(s.padre)
            .map((h) => h.id)
            .filter((k) => k !== id),
        );
        return { tipo: "sub", padre: s.padre, antes, barra: r, marca };
      }
    for (const el of secciones) {
      const barra = el.querySelector<HTMLElement>(".ag-bar");
      const r = barra?.getBoundingClientRect();
      if (!barra || !r || !en(r, MARGEN_BARRA)) continue;
      const grupo = Number(el.dataset["grupo"]);
      const lista = this.tabsDe(grupo)
        .map((t) => t.id)
        .filter((k) => k !== id);
      const fijas = lista.filter((k) => this.fijadas().has(k)).length;
      const { antes, marca } = this.insercion(barra, r, x, lista, (i) =>
        this.fijadas().has(id) ? Math.min(i, fijas) : Math.max(i, fijas),
      );
      return { tipo: "barra", grupo, antes, barra: r, marca };
    }
    for (const el of secciones) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || !en(r)) continue;
      const grupo = Number(el.dataset["grupo"]);
      const abierta = this.tabs().includes(id);
      const propio = abierta && this.grupos.grupoDe(id) === grupo;
      const dx = (r.right - x) / r.width,
        dy = (r.bottom - y) / r.height;
      if (dx < BORDE || dy < BORDE) {
        // Dividir el propio grupo con su única pestaña lo dejaría vacío.
        if (propio && this.tabsDe(grupo).length <= 1) return { tipo: "nada" };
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
        texto: abierta
          ? "Soltar para mover a este grupo"
          : "Soltar para abrir como pestaña",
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
    if (d.tipo === "barra" || d.tipo === "sub")
      return { barra: this.local(d.barra), marca: this.local(d.marca) };
    if (d.tipo === "borde")
      return { zona: this.local(d.zona), texto: TEXTOS[d.borde] };
    if (d.tipo === "grupo")
      return { zona: this.local(d.zona), texto: d.texto };
    return null;
  });
  readonly fantasma = computed(() => {
    const s = this.porId().get(this.arrastrada() ?? "");
    if (!s) return null;
    const { x, y } = this.puntero();
    const c = this.local({ left: x + 12, top: y + 12, width: 0, height: 0 });
    return { s, left: c.left, top: c.top };
  });

  // ---- Separadores entre grupos ----

  readonly separador = signal<{
    camino: string;
    eje: "x" | "y";
    proporcion: number;
  } | null>(null);
  plantilla(n: Disposicion, camino: string) {
    if ("grupo" in n) return "";
    const s = this.separador();
    const p = s?.camino === camino ? s.proporcion : (n.proporcion ?? 0.5);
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
  iniciarSeparador(ev: PointerEvent, n: Disposicion, camino: string) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const m = this.medidas(ev.currentTarget as HTMLElement, n);
    const lee = (e: PointerEvent) => (m.eje === "x" ? e.clientX : e.clientY);
    const inicio = lee(ev);
    this.seguir(
      ev,
      (e) =>
        this.separador.set({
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
        if (e && s) this.repartir(camino, s.proporcion);
      },
    );
  }
  repartir(camino: string, proporcion: number | null) {
    this.grupos.redimensionar(camino, proporcion);
    this.guardar();
  }
  tecladoSeparador(ev: KeyboardEvent, n: Disposicion, camino: string) {
    const m = this.medidas(ev.currentTarget as HTMLElement, n);
    const i = (
      m.eje === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"]
    ).indexOf(ev.key);
    if (i < 0) return;
    ev.preventDefault();
    this.repartir(
      camino,
      this.proporcion(m.primero + (i ? PASO : -PASO), m.total, MINIMO[m.eje]),
    );
  }

  // ---- Menú contextual y teclado ----

  readonly menuTab = signal<{ id: string; left: number; top: number } | null>(
    null,
  );
  abrirMenuTab(ev: Event, id: string) {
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
      left: Math.max(4, Math.min(c.left, raiz.width - 230)),
      top: Math.max(4, Math.min(c.top, raiz.height - 290)),
    });
    setTimeout(() =>
      this.raiz().querySelector<HTMLElement>(".ag-menu-tab button")?.focus(),
    );
  }
  cerrarMenuTab(enfocar = false) {
    const id = this.menuTab()?.id;
    this.menuTab.set(null);
    if (enfocar && id) this.enfocarTab(id);
  }
  accionesTab(id: string) {
    const abierta = this.tabs().includes(id);
    const s = this.porId().get(id);
    const lista = abierta
      ? this.tabsDe(this.grupos.grupoDe(id)).map((t) => t.id)
      : [];
    const libres = (ids: string[]) =>
      ids.filter((k) => !this.fijadas().has(k));
    const otras = libres(lista.filter((k) => k !== id));
    const derecha = libres(lista.slice(lista.indexOf(id) + 1));
    const dividir = this.puedeDividir(id);
    const comunes = [
      {
        texto: "Dividir a la derecha",
        hacer: () => this.dividirCon(id, "derecha"),
        no: !dividir,
      },
      {
        texto: "Dividir abajo",
        hacer: () => this.dividirCon(id, "abajo"),
        no: !dividir,
      },
      { texto: "Renombrar", tecla: "F2", hacer: () => s && this.editarNombre(s) },
    ];
    if (!abierta)
      return [
        {
          texto: "Abrir como pestaña",
          hacer: () => this.moverTab(id, this.grupos.vista().actual),
        },
        ...comunes,
      ];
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
      ...comunes,
    ] as { texto: string; tecla?: string; hacer: () => void; no?: boolean }[];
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
  private enfocarTab(id: string) {
    setTimeout(() =>
      this.raiz().querySelector<HTMLElement>(`[data-tab="${id}"]`)?.focus(),
    );
  }
  tecladoTab(ev: KeyboardEvent, s: Chat, lista: Chat[]) {
    if (ev.target !== ev.currentTarget) return;
    const i = lista.findIndex((t) => t.id === s.id);
    if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
      const paso = ev.key === "ArrowRight" ? 1 : -1;
      const otra = lista[(i + paso + lista.length) % lista.length];
      this.abrir(otra);
      this.enfocarTab(otra.id);
    } else if (ev.key === "Enter" || ev.key === " ") this.abrir(s);
    else if (ev.key === "F2") this.editarNombre(s);
    else if (ev.key === "Delete" || ev.key === "Backspace") this.cerrar(s.id);
    else if ((ev.key === "F10" && ev.shiftKey) || ev.key === "ContextMenu")
      this.abrirMenuTab(ev, s.id);
    else return;
    ev.preventDefault();
  }
  /** Atajos con el foco dentro de Agents, los mismos que en Archivos. */
  atajos(ev: KeyboardEvent) {
    const grupo = this.grupos.vista().actual;
    const activa = this.tabActiva(grupo);
    if (ev.metaKey && !ev.altKey && !ev.ctrlKey && ev.code === "KeyW") {
      if (!activa || ev.shiftKey) return;
      this.cerrar(activa.id);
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
