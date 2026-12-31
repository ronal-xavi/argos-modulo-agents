import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { ARGOS } from "@argos/ui";
import DOMPurify from "dompurify";
import type { ArchivoCambiado, Cambios } from "./cambios";
import { nombreRuta } from "./codigo";
import type { Chat } from "./control";
import { Opcion, Selector } from "./selector";
import { comparar } from "./tramos";

interface Detalle {
  diff: string;
  parcial: boolean;
  protegido: boolean;
}
/** Qué se pidió ver. Sin registro, los últimos cambios de la conversación. */
export interface Foco {
  id: string;
  registro: number | null;
  ruta?: string;
}
type Alcance = number | "ultimo" | "todo";

/** Dos columnas no se pueden leer con menos ancho. */
const ANCHO_DOS = 560;
/** Líneas que se abren solas. Los demás archivos empiezan plegados. */
const MAX_ABIERTAS = 2500;
const PREFERENCIAS = "argos.agents.comparacion";

/** Las líneas de un archivo. Aparte, para no volver a colorearlas con cada cambio del panel. */
@Component({
  selector: "ag-tramos",
  template: `<div class="cx-codigo ag-md" [class.dos]="dos()" [class.ajustar]="ajustar()" [innerHTML]="html()"></div>`,
  encapsulation: ViewEncapsulation.None,
})
export class Tramos {
  diff = input.required<string>();
  ruta = input.required<string>();
  dos = input(false);
  ajustar = input(true);
  private seguro = inject(DomSanitizer);
  html = computed(() =>
    this.seguro.bypassSecurityTrustHtml(
      DOMPurify.sanitize(comparar(this.diff(), this.ruta(), this.dos()), {
        ALLOWED_TAGS: ["div", "span", "mark", "i"],
        ALLOWED_ATTR: ["class"],
      }),
    ),
  );
}

/** Panel lateral con el antes y el después de lo que modificaron las respuestas. */
@Component({
  selector: "ag-comparacion",
  imports: [Selector, Tramos],
  host: { role: "complementary", "aria-label": "Cambios", "[style.width.px]": "ancho() || null" },
  template: `
    <div class="cx-borde" role="separator" aria-orientation="vertical" aria-label="Ancho del panel" tabindex="0"
      (pointerdown)="arrastrar($event)" (keydown)="teclas($event)"></div>
    <header>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM12 7v6M9 10h6M9 16.5h6" /></svg>
      <b>Cambios</b>
      <button type="button" class="cx-icono" title="Cerrar" aria-label="Cerrar" (click)="cerrar.emit()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </header>
    <div class="cx-barra">
      <ag-selector etiqueta="Qué cambios mostrar" [opciones]="opciones()" [valor]="valor()" (elegido)="elegir($event)" />
      <span class="cx-cuenta"><span class="mas">+{{ total().mas }}</span><span class="menos">−{{ total().menos }}</span></span>
      <span class="cx-hueco"></span>
      @if (caben()) {
        <button type="button" class="cx-icono" [title]="dos() ? 'Ver en una columna' : 'Ver en dos columnas'"
          [attr.aria-label]="dos() ? 'Ver en una columna' : 'Ver en dos columnas'" (click)="dos.set(!dos()); recordar()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="dos() ? 'M4 5h16v14H4zM4 10h16M4 14h16' : 'M4 5h16v14H4zM12 5v14'" /></svg>
        </button>
      }
      <button type="button" class="cx-icono" title="Ajustar las líneas largas" aria-label="Ajustar las líneas largas"
        [attr.aria-pressed]="ajustar()" (click)="ajustar.set(!ajustar()); recordar()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h12a3 3 0 0 1 0 6h-4m2-2-2 2 2 2M4 18h4" /></svg>
      </button>
      <button type="button" class="cx-icono" [title]="algunoAbierto() ? 'Plegar todo' : 'Desplegar todo'"
        [attr.aria-label]="algunoAbierto() ? 'Plegar todo' : 'Desplegar todo'" (click)="todos()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="algunoAbierto() ? 'M5 12h14M8 4l4 4 4-4M8 20l4-4 4 4' : 'M5 12h14M8 7l4-4 4 4M8 17l4 4 4-4'" /></svg>
      </button>
    </div>
    <div class="cx-lista">
      @if (recuperado()) {
        <p class="cx-nota">Recuperado del historial. No incluye lo que cambiaran los comandos de la terminal.</p>
      }
      @for (f of archivos(); track f.clave) {
        @if (alcance() === "todo" && f.primero) {
          <p class="cx-turno" [title]="f.pregunta">{{ f.pregunta }}</p>
        }
        <section [attr.data-clave]="f.clave">
          <button type="button" class="cx-archivo" [class.cx-deshecho]="f.a.deshecho" [attr.aria-expanded]="abiertos().has(f.clave)" (click)="alternar(f.clave)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            <span class="cx-ruta" [innerHTML]="nombre(f.a.ruta)"></span>
            @if (f.a.deshecho) { <small class="neutro">Deshecho</small> }
            @if (f.a.nuevo) { <small>Nuevo</small> } @else if (f.a.borrado) { <small class="borrado">Eliminado</small> }
            @if (f.a.mas !== null) {
              <span class="cx-cuenta"><span class="mas">+{{ f.a.mas }}</span><span class="menos">−{{ f.a.menos }}</span></span>
            }
          </button>
          @if (abiertos().has(f.clave)) {
            @if (f.a.mas === null) {
              <p>No hay líneas que mostrar: es binario o la CLI solo informó el nombre.</p>
            } @else if (detalles()[f.registro] === null) {
              <p>No se pudieron leer los cambios.</p>
            } @else if (detalles()[f.registro]?.[f.i]; as d) {
              @if (d.protegido) {
                <p>Archivo protegido: sus líneas no se guardan.</p>
              } @else if (d.diff) {
                <ag-tramos [diff]="d.diff" [ruta]="f.a.ruta" [ajustar]="ajustar()" [dos]="caben() && dos() && !f.a.nuevo && !f.a.borrado" />
              }
              @if (d.parcial) { <p>Son demasiadas líneas: no se muestran todas.</p> }
            } @else {
              <p>Cargando cambios…</p>
            }
          }
        </section>
      } @empty {
        <p class="cx-nada">Esta conversación no tiene archivos modificados.</p>
      }
    </div>
  `,
  styleUrls: ["./piezas.css", "./comparacion.css"],
  // El código insertado no lleva los atributos de Angular. Todo cuelga de ag-comparacion.
  encapsulation: ViewEncapsulation.None,
})
export class Comparacion {
  chat = input.required<Chat>();
  foco = input<Foco | null>(null);
  cerrar = output<void>();
  private api = inject(ARGOS);
  private inyector = inject(Injector);
  private el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private guardadas = leer();
  dos = signal(this.guardadas.dos !== false);
  ajustar = signal(this.guardadas.ajustar !== false);
  ancho = signal(Number(this.guardadas.ancho) || 0);
  private medido = signal(0);
  caben = computed(() => this.medido() >= ANCHO_DOS);
  nombre = nombreRuta;

  private idChat = computed(() => this.chat().id);
  /** Respuestas con cambios, la más reciente primero. */
  private turnos = computed(() =>
    Object.entries(this.chat().cambios ?? {})
      .map(([i, c]) => ({ i: +i, c: c as Cambios }))
      .filter((t) => t.c.archivos.length)
      .sort((a, b) => b.i - a.i),
  );
  alcance = linkedSignal<{ foco: Foco | null; id: string }, Alcance>({
    source: () => ({ foco: this.foco(), id: this.idChat() }),
    computation: ({ foco, id }) =>
      foco?.id === id ? (foco.registro ?? "ultimo") : "ultimo",
  });
  /** Al pulsar un archivo en la tarjeta se ve solo ese, hasta elegir otra cosa. */
  private solo = linkedSignal<{ foco: Foco | null; id: string }, string | null>({
    source: () => ({ foco: this.foco(), id: this.idChat() }),
    computation: ({ foco, id }) => (foco?.id === id ? (foco.ruta ?? null) : null),
  });
  /** Si llega otra respuesta, la que se estaba viendo sigue en la lista. */
  anterior = computed(() => {
    const a = this.alcance();
    return typeof a === "number" && a !== this.turnos()[0]?.c.registro ? a : null;
  });
  opciones = computed<Opcion[]>(() => [
    ...(this.solo() === null
      ? []
      : [{ valor: "archivo", texto: this.solo()!.split("/").at(-1)! }]),
    { valor: "ultimo", texto: "Últimos cambios" },
    ...(this.anterior() === null
      ? []
      : [{ valor: String(this.anterior()), texto: "Respuesta anterior" }]),
    { valor: "todo", texto: "Toda la conversación" },
  ]);
  valor = computed(() =>
    this.solo() !== null ? "archivo" : this.alcance() === "todo" ? "todo" : String(this.anterior() ?? "ultimo"),
  );
  private elegidos = computed(() => {
    const a = this.alcance(),
      t = this.turnos();
    if (a === "todo") return t;
    return a === "ultimo" ? t.slice(0, 1) : t.filter((x) => x.c.registro === a);
  });
  archivos = computed(() =>
    this.elegidos().flatMap(({ i: turno, c }) =>
      c.archivos.map((a: ArchivoCambiado, i) => ({
        a,
        i,
        registro: c.registro,
        clave: this.idChat() + ":" + c.registro + ":" + i,
        primero: i === 0,
        pregunta: this.chat().mensajes[turno - 1] || "Respuesta",
      })).filter((f) => this.solo() === null || f.a.ruta === this.solo()),
    ),
  );
  recuperado = computed(() => this.elegidos().some((t) => t.c.recuperado));
  total = computed(() =>
    this.archivos().reduce(
      (n, { a }) => ({ mas: n.mas + (a.mas ?? 0), menos: n.menos + (a.menos ?? 0) }),
      { mas: 0, menos: 0 },
    ),
  );

  /** Lo que la persona abrió o plegó; el resto depende de su tamaño. */
  private a_mano = signal<Record<string, boolean>>({});
  abiertos = computed(() => {
    const mano = this.a_mano(),
      si = new Set<string>();
    let lineas = 0;
    for (const f of this.archivos()) {
      lineas += (f.a.mas ?? 0) + (f.a.menos ?? 0) + 6;
      if (mano[f.clave] ?? (lineas <= MAX_ABIERTAS || f.primero && si.size === 0)) si.add(f.clave);
    }
    return si;
  });
  algunoAbierto = computed(() => this.abiertos().size > 0);

  private pedidos = new Set<string>();
  private leidos = signal<Record<string, Detalle[] | null>>({});
  detalles = computed(() => {
    const id = this.idChat(),
      todos = this.leidos();
    return Object.fromEntries(
      this.elegidos().map(({ c }) => [c.registro, todos[id + ":" + c.registro]]),
    );
  });

  constructor() {
    const medir = () => this.medido.set(this.el.clientWidth);
    // El observador avisa un fotograma después: sin esto se vería antes en una columna.
    afterNextRender(medir);
    const observador = new ResizeObserver(medir);
    observador.observe(this.el);
    inject(DestroyRef).onDestroy(() => observador.disconnect());
    effect(() => {
      const id = this.idChat();
      for (const { c } of this.elegidos()) void this.pedir(id, c.registro);
    });
    // Despliega y lleva a la vista el archivo pulsado en la tarjeta, cuando sus líneas ya están.
    let atendido: Foco | null = null;
    effect(() => {
      const foco = this.foco();
      if (!foco?.ruta || foco === atendido || foco.id !== this.idChat()) return;
      const f = this.archivos().find(
        (x) => x.a.ruta === foco.ruta && (foco.registro === null || x.registro === foco.registro),
      );
      if (!f || this.detalles()[f.registro] === undefined) return;
      atendido = foco;
      untracked(() => this.a_mano.update((m) => ({ ...m, [f.clave]: true })));
      afterNextRender(
        () => {
          const lista = this.el.querySelector<HTMLElement>(".cx-lista")!;
          const s = [...lista.querySelectorAll<HTMLElement>("section")].find(
            (x) => x.dataset["clave"] === f.clave,
          );
          if (s)
            lista.scrollTop += s.getBoundingClientRect().top - lista.getBoundingClientRect().top;
        },
        { injector: this.inyector },
      );
    });
  }
  private async pedir(id: string, registro: number) {
    const clave = id + ":" + registro;
    if (this.pedidos.has(clave)) return;
    this.pedidos.add(clave);
    let r: Detalle[] | null = null;
    try {
      r = await this.api.invocar<Detalle[]>("cambiosTurno", { id, registro });
    } catch {
      // Se dice en su lugar, dentro del panel.
    }
    this.leidos.update((v) => ({ ...v, [clave]: r }));
  }
  elegir(v: string) {
    this.solo.set(null);
    this.alcance.set(v === "todo" || v === "ultimo" ? v : +v);
    this.el.querySelector(".cx-lista")!.scrollTop = 0;
  }
  alternar(clave: string) {
    const abierto = this.abiertos().has(clave);
    this.a_mano.update((m) => ({ ...m, [clave]: !abierto }));
  }
  todos() {
    const abrir = !this.algunoAbierto();
    this.a_mano.update((m) => ({
      ...m,
      ...Object.fromEntries(this.archivos().map((f) => [f.clave, abrir])),
    }));
  }
  private medir(ancho: number) {
    const max = (this.el.parentElement?.clientWidth ?? 1200) - 340;
    this.ancho.set(Math.round(Math.max(340, Math.min(max, ancho))));
  }
  arrastrar(e: PointerEvent) {
    e.preventDefault();
    const borde = e.currentTarget as HTMLElement;
    const derecha = this.el.getBoundingClientRect().right;
    const fin = new AbortController();
    const soltar = () => {
      fin.abort();
      this.recordar();
    };
    borde.setPointerCapture(e.pointerId);
    borde.addEventListener("pointermove", (m) => this.medir(derecha - m.clientX), fin);
    borde.addEventListener("pointerup", soltar, fin);
    borde.addEventListener("pointercancel", soltar, fin);
  }
  teclas(e: KeyboardEvent) {
    const paso = { ArrowLeft: 40, ArrowRight: -40 }[e.key];
    if (!paso) return;
    e.preventDefault();
    this.medir(this.el.offsetWidth + paso);
    this.recordar();
  }
  recordar() {
    try {
      localStorage.setItem(
        PREFERENCIAS,
        JSON.stringify({ dos: this.dos(), ajustar: this.ajustar(), ancho: this.ancho() }),
      );
    } catch {
      // Solo son preferencias.
    }
  }
}
function leer(): { dos?: boolean; ajustar?: boolean; ancho?: number } {
  try {
    return JSON.parse(localStorage.getItem(PREFERENCIAS) || "{}") ?? {};
  } catch {
    return {};
  }
}
