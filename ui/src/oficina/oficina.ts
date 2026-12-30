import {
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { Chat } from "../control";
import { ImagenGenerada } from "../imagen";
import { Markdown } from "../markdown";
import type { Pestanas } from "../pestanas";
import {
  Estado,
  MH,
  MW,
  ROOM_INK,
  STATUS_INK,
  iconPixels,
  robot,
} from "./dibujo";
import fondo from "./fondo.webp";
import { alguna } from "./frases";
import { Fila, Motor, Persona } from "./motor";
import { guardarPreferencias, leerPreferencias } from "./preferencias";
import { Selector } from "./selector";
import { temaDelDia, temas, trajes } from "./trajes";

type Lado = "equipo" | "lado";
/** Proporción de la ilustración sin sus márgenes vacíos. */
const PROPORCION = 1.574;
const MINIMOS: Record<Lado, number> = { equipo: 180, lado: 260 };
/** Ancho que siempre conserva la escena. */
const ESCENA = 340;
const PAGINA = 12;
/** Más gente no cabe ni se distingue. */
const AFORO = 24;

/** El equipo de agentes en una oficina de pixel art, con un chat ligero para cada uno. */
@Component({
  selector: "ag-oficina",
  imports: [ImagenGenerada, Markdown, Selector],
  templateUrl: "./oficina.html",
  styleUrl: "./oficina.css",
  // El motor crea etiquetas y globos sin los atributos de Angular. Todo cuelga de ag-oficina.
  encapsulation: ViewEncapsulation.None,
})
export class Oficina {
  readonly panel = input.required<Pestanas>();
  readonly fondo = fondo;
  readonly tintas = STATUS_INK;
  readonly salas = ROOM_INK;
  readonly pixeles = iconPixels;
  readonly temas = [
    ["auto", "Según la fecha"],
    ...Object.entries(temas).map(([id, t]) => [id, t.nombre]),
  ];
  readonly armario = [
    ["", "Según el tema"],
    ["ninguno", "Sin traje"],
    ...Object.entries(trajes).map(([id, t]) => [id, t.nombre]),
  ];
  private readonly prefs = leerPreferencias();

  private readonly escena =
    viewChild.required<ElementRef<HTMLElement>>("escena");
  private readonly lienzo =
    viewChild.required<ElementRef<HTMLCanvasElement>>("lienzo");
  private readonly imagen =
    viewChild.required<ElementRef<HTMLImageElement>>("imagen");
  private readonly hilos =
    viewChild.required<ElementRef<SVGSVGElement>>("hilos");
  private readonly marco = viewChild.required<ElementRef<HTMLElement>>("marco");
  private readonly ventana = viewChild<ElementRef<HTMLElement>>("ventana");
  private readonly mensajes = viewChild<ElementRef<HTMLElement>>("mensajes");
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>("campo");
  private motor?: Motor;

  readonly filas = signal<Fila[]>([]);
  readonly grupos = computed(() =>
    (
      [
        ["blocked", "Te esperan", "te espera", "te esperan"],
        ["working", "Trabajando", "trabajando", "trabajando"],
        ["done", "Terminaron", "terminó", "terminaron"],
        ["idle", "Inactivos", "inactivo", "inactivos"],
      ] as [Estado, string, string, string][]
    )
      .map(([id, nombre, uno, varios]) => {
        const filas = this.filas().filter((f) => f.estado === id);
        return {
          id,
          nombre,
          filas,
          resumen: `${filas.length} ${filas.length === 1 ? uno : varios}`,
        };
      })
      .filter((g) => g.filas.length),
  );
  readonly registro = signal<{ hora: string; titulo: string; texto: string }[]>(
    [],
  );
  readonly reunion = signal(false);
  readonly paseos = signal(this.prefs.paseos ?? true);
  readonly tema = signal(this.prefs.tema ?? "auto");
  readonly puestos = signal(this.prefs.trajes ?? {});

  readonly elegida = signal("");
  readonly vistiendo = signal(false);
  readonly chat = computed(() => this.panel().porId().get(this.elegida()));
  readonly fila = computed(() =>
    this.filas().find((f) => f.id === this.elegida()),
  );
  readonly solicitud = computed(() =>
    this.panel()
      .solicitudes()
      .find((s) => s.id === this.elegida()),
  );
  /** Solo se dibujan los últimos mensajes; los anteriores se piden. */
  private readonly limite = signal(PAGINA);
  readonly visibles = computed(() => {
    const todos = this.chat()?.mensajes ?? [];
    // Empieza siempre en una instrucción, que son los pares.
    const desde = Math.max(0, todos.length - this.limite()) & ~1;
    return todos.slice(desde).map((texto, i) => ({ texto, i: desde + i }));
  });

  private readonly anchos = signal(this.prefs.anchos ?? {});
  private readonly medida = signal({ ancho: 0, alto: 0 });
  /** El ancho elegido a mano manda sobre el automático; 0 es oculto. */
  readonly reparto = computed(() => {
    const { ancho, alto } = this.medida();
    const suyo = this.anchos();
    const sobra = ancho - alto * PROPORCION;
    // El chat va siempre a la derecha; solo flota si la ventana es muy estrecha.
    const chat = !!this.elegida();
    const cabe = ancho >= ESCENA + MINIMOS.lado ? ancho - ESCENA : 0;
    const automatico = chat
      ? Math.max(320, Math.min(440, ancho * 0.32))
      : sobra >= 560
        ? Math.min(440, sobra - 230)
        : 0;
    const lado = Math.round(
      Math.min(cabe, (chat ? suyo.lado || null : suyo.lado) ?? automatico),
    );
    const equipo = Math.round(
      Math.min(
        cabe - lado,
        suyo.equipo ??
          (sobra >= 230 ? Math.max(230, Math.min(320, sobra * 0.42)) : 0),
      ),
    );
    return {
      cabe,
      equipo: equipo < MINIMOS.equipo ? 0 : equipo,
      lado: lado < MINIMOS.lado ? 0 : lado,
    };
  });
  /** Dónde dejó la persona el chat flotante. */
  readonly posicion = signal({ right: 14, bottom: 14 });

  constructor() {
    const medir = new ResizeObserver(() => {
      const m = this.marco().nativeElement;
      if (m.clientWidth)
        this.medida.set({ ancho: m.clientWidth, alto: m.clientHeight });
    });
    afterNextRender(() => {
      medir.observe(this.marco().nativeElement);
      this.motor = new Motor({
        escena: this.escena().nativeElement,
        lienzo: this.lienzo().nativeElement,
        fondo: this.imagen().nativeElement,
        hilos: this.hilos().nativeElement,
        logos: this.panel().logos,
        leer: () => untracked(() => this.personas()),
        tema: () => untracked(() => this.temaActual()),
        traje: (id) => untracked(this.puestos)[id],
        paseos: () => untracked(this.paseos),
        elegir: (id) => this.elegir(id ?? ""),
        cambio: (filas) => this.filas.set(filas),
        anotar: (titulo, texto) =>
          this.registro.update((r) =>
            [
              {
                hora: new Date().toLocaleTimeString("es", {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
                titulo,
                texto,
              },
              ...r,
            ].slice(0, 60),
          ),
      });
    });
    inject(DestroyRef).onDestroy(() => {
      medir.disconnect();
      this.motor?.destruir();
    });
    // Sigue la conversación mientras se esté mirando el final.
    effect(() => {
      const id = this.elegida();
      this.chat();
      this.panel().avances()[id];
      this.solicitud();
      const caja = untracked(this.mensajes)?.nativeElement;
      if (!caja || caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80)
        this.alFinal();
    });
    // La conversación pudo cerrarse o archivarse desde otra parte.
    effect(() => {
      if (this.elegida() && !this.chat()) this.elegir("");
    });
  }

  // ---- Del estado real a la oficina ----

  private personas(): Persona[] {
    const p = this.panel();
    const abiertas = new Set(p.tabs());
    const orden: Record<Estado, number> = {
      blocked: 0,
      working: 1,
      idle: 2,
      done: 2,
    };
    return p
      .chats()
      .filter((s) => !s.archivada)
      .map((s) => ({ s, x: this.persona(s) }))
      .filter(
        ({ s, x }) =>
          s.ocupado ||
          x.motivo === "permiso" ||
          s.id === this.elegida() ||
          (s.padre
            ? // Con el informe aprobado, la subtarea se va a casa.
              abiertas.has(s.padre) && (!!x.motivo || !s.mensajes.length)
            : abiertas.has(s.id)),
      )
      .map(({ x }) => x)
      .sort((a, b) => orden[a.estado] - orden[b.estado])
      .slice(0, AFORO);
  }
  private persona(s: Chat): Persona {
    const p = this.panel();
    const base = {
      id: s.id,
      titulo: p.titulo(s),
      agente: s.agente,
      nueva: !s.mensajes.length,
    };
    const espera = (motivo: Persona["motivo"], texto: string): Persona => ({
      ...base,
      motivo,
      texto,
      sala: "boss",
      estado: "blocked",
    });
    if (p.solicitudes().some((v) => v.id === s.id))
      return espera("permiso", "Espera tu permiso");
    if (s.ocupado && s.pausado)
      return { ...base, sala: "lounge", texto: "En pausa", estado: "idle" };
    if (s.ocupado)
      return {
        ...base,
        sala: "desks",
        texto: p.vivos()[s.id]?.at(-1)?.slice(0, 80) || "Trabajando",
        estado: "working",
      };
    if (s.fallo)
      return p.fallosNuevos.has(s.id)
        ? espera("fallo", "Se interrumpió")
        : {
            ...base,
            sala: "lounge",
            texto: "Interrumpido",
            estado: "idle",
            libre: true,
          };
    if (this.porRevisar(s)) return espera("informe", "Trae un informe");
    const faltan = p.equipoDe(s.id).filter((h) => h.ocupado).length;
    if (faltan)
      return {
        ...base,
        sala: "meeting",
        texto:
          faltan === 1
            ? "Coordina a un agente"
            : `Coordina a ${faltan} agentes`,
        estado: "working",
      };
    if (!s.mensajes.length)
      return { ...base, sala: "lounge", texto: "Sin tarea", estado: "idle" };
    return {
      ...base,
      sala: "cafe",
      texto: "Terminó su turno",
      estado: "done",
      libre: true,
    };
  }
  porRevisar(s: Chat) {
    return (
      !!s.padre &&
      !s.ocupado &&
      !s.fallo &&
      s.mensajes.length > 0 &&
      this.panel().aprobados[s.id] !== s.mensajes.length
    );
  }

  // ---- Barra ----

  temaActual() {
    return this.tema() === "auto" ? temaDelDia() : this.tema();
  }
  cambiarTema(id: string) {
    this.tema.set(id);
    guardarPreferencias({ tema: id });
    this.motor?.vestir(true);
    this.dibujarArmario();
  }
  cambiarPaseos(si: boolean) {
    this.paseos.set(si);
    guardarPreferencias({ paseos: si });
  }
  convocar() {
    this.reunion.update((v) => !v);
    this.motor?.convocar(this.reunion());
  }
  saludar(id: string | null) {
    this.motor?.saludar(id);
  }

  // ---- Chat ----

  elegir(id: string) {
    if (id !== this.elegida()) {
      this.vistiendo.set(false);
      this.limite.set(PAGINA);
    }
    this.elegida.set(id);
    this.motor?.elegir(id || null);
    if (!id) return;
    // Verlo es atenderlo: deja de esperar junto al escritorio.
    this.panel().fallosNuevos.delete(id);
    this.alFinal();
    setTimeout(() => {
      this.campo()?.nativeElement.focus();
      this.ajustar();
    });
  }
  cerrarChat() {
    const id = this.elegida();
    this.elegir("");
    this.motor?.enfocar(id);
  }
  tecla(ev: KeyboardEvent) {
    if (ev.key !== "Escape" || !this.elegida()) return;
    ev.stopPropagation();
    this.cerrarChat();
  }
  anteriores() {
    const caja = this.mensajes()?.nativeElement;
    const alto = caja?.scrollHeight ?? 0;
    this.limite.update((n) => n + PAGINA * 2);
    setTimeout(() => {
      if (caja) caja.scrollTop += caja.scrollHeight - alto;
    });
  }
  private alFinal() {
    setTimeout(() => {
      const caja = this.mensajes()?.nativeElement;
      if (caja) caja.scrollTop = caja.scrollHeight;
    }, 30);
  }
  private ajustar() {
    const campo = this.campo()?.nativeElement;
    if (!campo) return;
    campo.style.height = "auto";
    campo.style.height = Math.min(110, campo.scrollHeight) + "px";
  }
  escribir(s: Chat, texto: string) {
    this.panel().notas[s.id] = texto;
    this.ajustar();
  }
  intro(ev: KeyboardEvent, s: Chat) {
    if (ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return;
    ev.preventDefault();
    void this.enviar(s);
  }
  /** El chat ligero solo admite imágenes; los demás archivos, en la conversación completa. */
  adjuntar(s: Chat, archivos: FileList | null | undefined) {
    if (!archivos?.length) return;
    const p = this.panel();
    if ([...archivos].some((f) => !/^image\/(png|jpeg)$/.test(f.type)))
      p.error.set("Aquí solo puedes adjuntar imágenes PNG o JPEG.");
    else void p.adjuntar(s, archivos);
  }
  pegar(s: Chat, ev: ClipboardEvent) {
    if (!ev.clipboardData?.files.length) return;
    ev.preventDefault();
    this.adjuntar(s, ev.clipboardData.files);
  }
  async enviar(s: Chat) {
    const p = this.panel();
    const texto = p.notas[s.id]?.trim();
    if (!texto || p.pendientes.has(s.id)) return;
    if (s.ocupado) {
      if (p.imagenes()[s.id]) {
        p.error.set("Envía la imagen cuando termine el turno activo");
        return;
      }
      (p.cola[s.id] ??= []).push(texto);
      p.notas[s.id] = "";
      this.motor?.decirA(s.id, "Lo anoto para después, jefe.");
      setTimeout(() => this.ajustar());
      return;
    }
    const antes = s.mensajes.length;
    await p.desdeOficina(() => p.enviar(s));
    setTimeout(() => this.ajustar());
    const ahora = p.porId().get(s.id);
    if (ahora && (ahora.ocupado || ahora.mensajes.length > antes))
      this.motor?.decirA(
        s.id,
        alguna(["¡Recibido, jefe!", "¡Voy con eso!", "¡Entendido!"]),
        true,
      );
  }
  decidir(id: string, si: boolean) {
    this.panel().decidir(id, si);
    this.motor?.decirA(
      id,
      si ? "¡Gracias, jefe!" : "Entendido, no lo hago.",
      si,
    );
  }
  aprobar(s: Chat) {
    this.panel().aprobar(s);
    this.motor?.decirA(s.id, "¡Misión cumplida!", true);
  }
  liberar(id: string) {
    this.motor?.liberar(id);
  }
  abrirCompleta(s: Chat) {
    this.panel().abrir(s);
  }

  // ---- Vestidor ----

  alternarVestidor() {
    this.vistiendo.update((v) => !v);
    if (this.vistiendo()) this.dibujarArmario();
    else this.alFinal();
  }
  ponerse(s: Chat, id: string) {
    const { [s.id]: _, ...resto } = this.puestos();
    // Solo se recuerdan los últimos: los identificadores viejos no vuelven.
    const lista = Object.entries(resto).slice(-300);
    this.puestos.set(Object.fromEntries(id ? [...lista, [s.id, id]] : lista));
    guardarPreferencias({ trajes: this.puestos() });
    this.motor?.vestir(false);
    this.motor?.decirA(
      s.id,
      this.motor.fraseDe(s.id) ?? "¡Como nuevo, jefe!",
      true,
    );
  }
  /** Cada muestra es el propio robot probándose el traje. */
  private dibujarArmario() {
    setTimeout(() => {
      const s = this.chat(),
        n = this.fila()?.n ?? 1;
      if (!s || !this.vistiendo()) return;
      const suyos = temas[this.temaActual()]?.trajes ?? [];
      this.ventana()
        ?.nativeElement.querySelectorAll<HTMLCanvasElement>("[data-traje]")
        .forEach((lienzo) => {
          const id =
            lienzo.dataset["traje"] || suyos[(n - 1) % (suyos.length || 1)];
          const c = lienzo.getContext("2d")!;
          c.setTransform(1.75, 0, 0, 1.75, 0, 0);
          c.clearRect(0, 0, 100, 100);
          robot(
            c,
            {
              n,
              agente: s.agente,
              traje: id ?? null,
              x: 41 / MW,
              y: 88 / MH,
              ruta: [],
              sala: "boss",
              sitio: 0,
              mira: "frente",
              llama: false,
              enfado: 0,
              atento: false,
              cargado: false,
              temblor: 0,
              salto: 0,
            },
            600,
          );
        });
    });
  }

  // ---- Paneles ----

  private ensanchar(cual: Lado, valor: number) {
    const { cabe, equipo, lado } = this.reparto();
    const tope = cabe - (cual === "equipo" ? lado : equipo);
    // Por debajo de la mitad del mínimo, el panel se oculta.
    if (cual === "lado" && this.elegida())
      valor = Math.max(valor, MINIMOS.lado);
    const nuevo =
      valor < MINIMOS[cual] / 2 || tope < MINIMOS[cual]
        ? 0
        : Math.round(Math.max(MINIMOS[cual], Math.min(tope, valor)));
    this.anchos.update((a) => ({ ...a, [cual]: nuevo }));
  }
  private recordarAnchos() {
    guardarPreferencias({ anchos: this.anchos() });
  }
  jalar(ev: PointerEvent, cual: Lado) {
    if (ev.button) return;
    ev.preventDefault();
    const asa = ev.currentTarget as HTMLElement;
    const signo = cual === "equipo" ? 1 : -1;
    const inicial = this.reparto()[cual];
    let movido = false;
    asa.focus();
    this.seguir(
      asa,
      ev,
      (dx) => {
        movido ||= Math.abs(dx) > 2;
        if (movido) this.ensanchar(cual, inicial + dx * signo);
      },
      () => movido && this.recordarAnchos(),
    );
  }
  restablecer(cual: Lado) {
    this.anchos.update((a) => ({ ...a, [cual]: undefined }));
    this.recordarAnchos();
  }
  moverAsa(ev: KeyboardEvent, cual: Lado) {
    const paso = { ArrowRight: 20, ArrowLeft: -20 }[ev.key];
    if (!paso) return;
    ev.preventDefault();
    const cambio = cual === "equipo" ? paso : -paso;
    const nuevo = this.reparto()[cual] + cambio;
    // Con teclado se oculta al bajar del mínimo y se abre en el mínimo.
    this.ensanchar(
      cual,
      nuevo < MINIMOS[cual] && cambio < 0 ? 0 : Math.max(nuevo, MINIMOS[cual]),
    );
    this.recordarAnchos();
  }
  /** El chat flotante se mueve desde su cabecera. */
  moverChat(ev: PointerEvent) {
    if (
      ev.button ||
      this.reparto().lado ||
      (ev.target as HTMLElement).closest("button")
    )
      return;
    ev.preventDefault();
    const caja = this.marco().nativeElement.getBoundingClientRect(),
      r = this.ventana()!.nativeElement.getBoundingClientRect();
    const { right, bottom } = this.posicion();
    // Se ancla por la derecha y abajo para no salirse al crecer.
    this.seguir(ev.currentTarget as HTMLElement, ev, (dx, dy) =>
      this.posicion.set({
        right: Math.max(0, Math.min(caja.width - r.width, right - dx)),
        bottom: Math.max(0, Math.min(caja.height - r.height, bottom - dy)),
      }),
    );
  }
  private seguir(
    el: HTMLElement,
    ev: PointerEvent,
    mover: (dx: number, dy: number) => void,
    fin?: () => void,
  ) {
    try {
      el.setPointerCapture(ev.pointerId);
    } catch {}
    el.onpointermove = (m) =>
      mover(m.clientX - ev.clientX, m.clientY - ev.clientY);
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      fin?.();
    };
  }
}
