import type { Agent } from "../control";
import {
  CALLE,
  Estado,
  JEFE,
  Jefe,
  MH,
  MW,
  Personaje,
  Punto,
  RECORTE,
  ROOM_INK,
  STATUS_INK,
  Sala,
  dibujarJefe,
  entrarA,
  iconPixels,
  llegar,
  lugar,
  marcharse,
  pieza,
  puertaAbierta,
  robot,
  ruta,
  rutaJefe,
  salas,
} from "./dibujo";
import { Motivo, alguna, ocurrencias, quejas, saludos } from "./frases";
import { adornos, caer, decorar, temas, trajes } from "./trajes";

/** Una conversación vista por la oficina: qué hace y dónde le toca estar. */
export interface Persona {
  id: string;
  titulo: string;
  agente: Agent;
  sala: Sala;
  texto: string;
  estado: Estado;
  /** Por qué espera a la persona usuaria, si la espera. */
  motivo?: Motivo;
  nueva?: boolean;
  /** Sin turno en curso: puede pasear entre las salas de descanso. */
  libre?: boolean;
}
export interface Fila {
  id: string;
  n: number;
  titulo: string;
  agente: Agent;
  texto: string;
  sala: string;
  estado: Estado;
  manual: boolean;
}
export interface Opciones {
  escena: HTMLElement;
  lienzo: HTMLCanvasElement;
  fondo: HTMLImageElement;
  hilos: SVGSVGElement;
  logos: Record<Agent, string>;
  leer: () => Persona[];
  tema: () => string;
  traje: (id: string) => string | undefined;
  paseos: () => boolean;
  elegir: (id: string | null) => void;
  cambio: (filas: Fila[]) => void;
  anotar: (titulo: string, texto: string) => void;
}
interface Caja {
  dx: number;
  dy: number;
  w: number;
  h: number;
}
interface Hablante {
  x: number;
  y: number;
  enfado: number;
  atento: boolean;
  traje: string | null;
  voz?: HTMLElement;
  vozHasta: number;
  vista?: Caja;
}
interface Robot extends Personaje, Hablante {
  s: Persona;
  boton: HTMLButtonElement;
  firma: string;
  texto: string;
  anotado: string;
  etapa: number;
  cambio: number;
  calma: number;
  manual: Sala | null;
  huida: { sala: Sala; hasta: number } | null;
  ultima: string;
  caja?: Caja;
}
type Dueno = Jefe & Hablante;

const SVG = "http://www.w3.org/2000/svg";
const paseo: [Sala, string][] = [
  ["cafe", "Tomando café"],
  ["lounge", "Descansando"],
];
/** Donde se puede soltar a un agente: [x1, y1, x2, y2]. */
const zonas: Record<Sala, [number, number, number, number]> = {
  boss: [0.01, 0.03, 0.375, 0.4],
  meeting: [0.375, 0.03, 0.665, 0.4],
  cafe: [0.665, 0.03, 0.99, 0.4],
  desks: [0.01, 0.51, 0.705, 0.92],
  lounge: [0.705, 0.51, 0.99, 0.83],
};
/** Unos 30 cuadros por segundo bastan para el pixel art y gastan la mitad. */
const CUADRO = 30;
/** La vista recorta el margen vacío de arriba de la ilustración. */
const techoVisible = (h: number) => h * RECORTE + 2;
const reloj = () => performance.now();

function icono(nombre: string, color: string, lado: number) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 10 9");
  svg.setAttribute("width", String(lado));
  svg.setAttribute("height", String(lado));
  svg.setAttribute("class", "of-icono");
  svg.setAttribute("fill", color);
  svg.setAttribute("aria-hidden", "true");
  for (const [x, y, w] of iconPixels[nombre]) {
    const r = document.createElementNS(SVG, "rect");
    r.setAttribute("x", String(x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(w));
    r.setAttribute("height", "1");
    svg.append(r);
  }
  return svg;
}
function texto(etiqueta: string, contenido: string) {
  const e = document.createElement(etiqueta);
  e.textContent = contenido;
  return e;
}

/** Anima la oficina. Solo es visual: nada de lo que ocurre aquí toca los turnos de los agentes. */
export class Motor {
  private readonly agentes = new Map<string, Robot>();
  private readonly salientes = new Set<Robot>();
  private readonly jefe: Dueno = {
    ...JEFE,
    sala: "boss",
    ruta: [],
    mira: "frente",
    traje: null,
    enfado: 0,
    atento: false,
    vozHasta: 0,
  };
  private readonly rotulos: [HTMLButtonElement, [number, number]][];
  private readonly quieto = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly c: CanvasRenderingContext2D;
  private readonly ventana: Window;
  private readonly observador: ResizeObserver;
  private numero = 0;
  private iniciada = false;
  private reunion = false;
  private elegido: string | null = null;
  private atento: Hablante | null = null;
  private atentoDesde = 0;
  private proximaCharla = 0;
  private abre = 0;
  private cuadro = 0;
  private previo = 0;
  private revision = 0;
  private firma = "";
  private toque: {
    a: Robot;
    x: number;
    y: number;
    origen: Punto;
  } | null = null;
  private primerClic = 0;

  constructor(private readonly o: Opciones) {
    this.c = o.lienzo.getContext("2d")!;
    this.ventana = o.escena.ownerDocument.defaultView!;
    this.rotulos = (Object.keys(salas) as Sala[]).map((id) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "of-sala";
      b.append(icono(id, ROOM_INK[id], 15), texto("span", salas[id].nombre));
      b.onclick = () => this.enviar(id);
      o.escena.append(b);
      return [b, salas[id].rotulo];
    });
    this.escuchar();
    this.actualizar();
    // Al cambiar el tamaño, las etiquetas se recolocan en el mismo cuadro.
    this.observador = new ResizeObserver(() => {
      this.colocar();
      for (const a of this.agentes.values()) a.vista = undefined;
      this.pintar(reloj());
      this.etiquetar(1);
    });
    this.observador.observe(o.escena);
    this.cuadro = this.ventana.requestAnimationFrame(this.paso);
  }
  destruir() {
    this.ventana.cancelAnimationFrame(this.cuadro);
    clearTimeout(this.primerClic);
    this.observador.disconnect();
    this.agentes.clear();
    this.salientes.clear();
  }

  // ---- Órdenes ----

  elegir(id: string | null) {
    this.elegido = id;
    this.actualizar();
  }
  /** Lleva al agente elegido a una sala, hasta que se le devuelva a su lugar. */
  enviar(sala: Sala) {
    const a = this.agentes.get(this.elegido ?? "");
    if (!a || a.llama || this.reunion) return;
    a.manual = sala;
    this.actualizar();
  }
  liberar(id: string) {
    const a = this.agentes.get(id);
    if (a) a.manual = null;
    this.actualizar();
  }
  convocar(si: boolean) {
    this.reunion = si;
    this.actualizar();
  }
  vestir(saltar: boolean) {
    this.vestirEquipo();
    if (saltar && !this.quieto.matches)
      for (const a of this.agentes.values()) a.salto = reloj() + 900;
  }
  saludar(id: string | null) {
    this.atender(id ? (this.agentes.get(id) ?? null) : null);
  }
  enfocar(id: string) {
    this.agentes.get(id)?.boton.focus();
  }
  decirA(id: string, frase: string, fiesta = false) {
    const a = this.agentes.get(id);
    if (!a) return;
    if (fiesta) this.festejar(a, frase);
    else this.decir(a, frase);
  }
  fraseDe(id: string) {
    return trajes[this.agentes.get(id)?.traje ?? ""]?.frase;
  }

  // ---- Voces ----

  private decir(a: Hablante, frase: string, ms = 2600) {
    if (!a.voz) {
      a.voz = document.createElement("div");
      a.voz.className = "of-voz";
      a.voz.setAttribute("aria-hidden", "true");
      this.o.escena.append(a.voz);
    }
    a.voz.textContent = frase;
    a.voz.classList.toggle("molesta", a.enfado >= 4);
    a.voz.hidden = false;
    a.vozHasta = reloj() + ms;
  }
  private saludo(a: Robot) {
    if (a.enfado >= 4 || a.huida) return "¡Ahora no, jefe!";
    const propia = trajes[a.traje ?? ""]?.frase;
    if (propia && !a.llama && a.ultima !== propia && Math.random() < 0.45)
      return (a.ultima = propia);
    if (a.ruta.length)
      return `Voy a ${salas[a.sala].nombre.toLowerCase()}, jefe.`;
    const tema = a.s.motivo ?? (a.s.nueva ? "nuevo" : a.sala);
    a.ultima = alguna(saludos[tema].filter((x) => x !== a.ultima));
    const { titulo } = a.s;
    return a.ultima.replace("{t}", () =>
      titulo.length > 44 ? titulo.slice(0, 42).trimEnd() + "…" : titulo,
    );
  }
  /** El agente bajo el puntero se detiene, mira al jefe y lo saluda. */
  private atender(a: Hablante | null) {
    if (this.atento === a) return;
    if (this.atento) {
      this.atento.atento = false;
      this.atento.vozHasta = Math.min(this.atento.vozHasta, reloj() + 500);
    }
    this.atento = a;
    if (!a) return;
    this.atentoDesde = reloj();
    a.atento = true;
    this.decir(
      a,
      a === this.jefe
        ? alguna(["¿Cómo va el equipo?", "Clic para animar al equipo."])
        : this.saludo(a as Robot),
      6000,
    );
  }
  private festejar(a: Robot, frase: string) {
    if (!this.quieto.matches) a.salto = reloj() + 1100;
    this.decir(a, frase);
  }
  private molestar(a: Robot) {
    const ahora = reloj();
    a.enfado++;
    a.calma = ahora + 3000;
    if (!this.quieto.matches) a.temblor = ahora + 120 + a.enfado * 70;
    if (a.huida) {
      a.enfado = 5;
      return this.decir(
        a,
        alguna(["¡Déjeme en paz, jefe!", "¡Que estoy de descanso!"]),
      );
    }
    if (a.enfado <= quejas.length)
      return this.decir(a, alguna(quejas[a.enfado - 1]));
    a.enfado = 5;
    if (a.llama) return this.decir(a, "¡Mejor respóndame, jefe!");
    if (this.reunion) return this.decir(a, "¡Jefe, estamos en reunión!");
    const sala: Sala = a.sala === "cafe" ? "lounge" : "cafe";
    a.huida = { sala, hasta: ahora + 20000 };
    if (this.atento === a) this.atender(null);
    this.decir(
      a,
      sala === "cafe"
        ? "¡Se acabó! ¡Me voy por un café!"
        : "¡Se acabó! ¡Me voy al sofá!",
      3500,
    );
    this.actualizar();
  }
  private animar() {
    this.decir(
      this.jefe,
      alguna(["¡Vamos, equipo!", "¡Buen trabajo a todos!", "¡Hoy se publica!"]),
    );
    [...this.agentes.values()].forEach((a, i) =>
      setTimeout(
        () => {
          if (this.agentes.get(a.s.id) !== a) return;
          a.enfado = 0;
          this.festejar(
            a,
            alguna(["¡Sí, jefe!", "¡Vamos!", "¡Eso!", "¡A darle!"]),
          );
        },
        350 + i * 180,
      ),
    );
  }

  // ---- Puntero ----

  private punto(ev: MouseEvent) {
    const r = this.o.lienzo.getBoundingClientRect();
    return {
      x: ((ev.clientX - r.left) / r.width) * MW,
      y: ((ev.clientY - r.top) / r.height) * MH,
    };
  }
  private bajoPuntero(ev: MouseEvent) {
    const { x, y } = this.punto(ev);
    return [...this.agentes.values()]
      .sort((q, w) => w.y - q.y)
      .find(
        (a) =>
          Math.abs(x - a.x * MW) < 34 && y < a.y * MH + 6 && y > a.y * MH - 70,
      );
  }
  private sobreJefe(ev: MouseEvent) {
    const { x, y } = this.punto(ev);
    const j = this.jefe;
    return Math.abs(x - j.x * MW) < 28 && y < j.y * MH + 4 && y > j.y * MH - 66;
  }
  /** Un clic abre el chat; varios seguidos molestan; arrastrar lo lleva a otra sala. */
  private escuchar() {
    const { lienzo } = this.o;
    lienzo.onpointerdown = (ev) => {
      if (ev.button) return;
      const a = this.bajoPuntero(ev);
      this.toque = a
        ? { a, x: ev.clientX, y: ev.clientY, origen: { x: a.x, y: a.y } }
        : null;
    };
    lienzo.onpointermove = (ev) => {
      if (!this.toque) {
        const a =
          this.bajoPuntero(ev) ?? (this.sobreJefe(ev) ? this.jefe : null);
        lienzo.style.cursor = a ? (a === this.jefe ? "pointer" : "grab") : "";
        this.atender(a);
        return;
      }
      const { a, x, y, origen } = this.toque;
      if (this.agentes.get(a.s.id) !== a) {
        this.toque = null;
        return;
      }
      const dx = ev.clientX - x,
        dy = ev.clientY - y;
      if (!a.cargado) {
        if (Math.hypot(dx, dy) < 7) return;
        lienzo.setPointerCapture(ev.pointerId);
        lienzo.style.cursor = "grabbing";
        // Puede haber caminado entre pulsar y arrastrar.
        Object.assign(origen, { x: a.x, y: a.y });
        a.cargado = true;
        this.decir(
          a,
          alguna([
            "¡Ey! ¡Bájeme, jefe!",
            "¡Estoy volandooo!",
            "¿A dónde me lleva?",
          ]),
          60000,
        );
      }
      const r = lienzo.getBoundingClientRect();
      a.x = Math.max(0.03, Math.min(0.97, origen.x + dx / r.width));
      a.y = Math.max(0.09, Math.min(0.98, origen.y + dy / r.height));
    };
    lienzo.onpointerup = () => {
      const t = this.toque;
      this.toque = null;
      if (!t || this.agentes.get(t.a.s.id) !== t.a) return;
      const { a } = t;
      if (a.cargado) {
        lienzo.style.cursor = "grab";
        return this.soltar(a, t.origen);
      }
      if (this.primerClic || a.enfado || a.huida || this.elegido === a.s.id) {
        clearTimeout(this.primerClic);
        this.primerClic = 0;
        return this.molestar(a);
      }
      this.primerClic = window.setTimeout(() => {
        this.primerClic = 0;
        if (this.agentes.has(a.s.id)) this.o.elegir(a.s.id);
      }, 280);
    };
    lienzo.onpointercancel = () => {
      const t = this.toque;
      this.toque = null;
      if (!t?.a.cargado) return;
      Object.assign(t.a, t.origen, { cargado: false, vozHasta: 0 });
    };
    lienzo.onpointerleave = () => {
      if (!this.toque) this.atender(null);
    };
    lienzo.onclick = (ev) => {
      if (!this.bajoPuntero(ev) && this.sobreJefe(ev)) this.animar();
    };
  }
  /** Suelta en una sala al agente arrastrado; si no puede quedarse, vuelve a donde estaba. */
  private soltar(a: Robot, origen: Punto) {
    a.cargado = false;
    const y = a.y - 0.02;
    const sala = (Object.keys(zonas) as Sala[]).find((id) => {
      const [x1, y1, x2, y2] = zonas[id];
      return a.x > x1 && a.x < x2 && y > y1 && y < y2;
    });
    const motivo = !sala
      ? "¡Uf! Ahí no hay sitio, jefe."
      : a.llama && sala !== "boss"
        ? "Primero respóndame, jefe."
        : this.reunion && sala !== "meeting"
          ? "Estamos en reunión, jefe."
          : "";
    if (!sala || motivo) {
      Object.assign(a, origen);
      return this.decir(a, motivo);
    }
    if (!a.llama && !this.reunion) a.manual = sala;
    a.huida = null;
    if (sala !== a.sala) a.sitio = this.sitioLibre(sala, a);
    a.sala = sala;
    a.ruta = [salas[sala].centro, ...entrarA(sala, a.sitio, a.n)];
    if (this.quieto.matches)
      Object.assign(a, lugar(sala, a.sitio, a.n), { ruta: [] });
    this.decir(
      a,
      alguna([
        "Aquí me quedo, jefe.",
        "Gracias por el aventón.",
        "¡Aterrizaje perfecto!",
      ]),
    );
    this.actualizar();
  }

  // ---- Equipo ----

  private sitioLibre(sala: Sala, a?: Robot) {
    const usados = [...this.agentes.values()]
      .filter((x) => x !== a && x.sala === sala)
      .map((x) => x.sitio);
    return salas[sala].sitios.findIndex((_, i) => !usados.includes(i));
  }
  private llegada(s: Persona): Robot {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "of-agente";
    boton.onclick = () => this.o.elegir(s.id);
    boton.onpointerenter = boton.onfocus = () => this.saludar(s.id);
    boton.onpointerleave = boton.onblur = () => this.atender(null);
    this.o.escena.append(boton);
    const n = ++this.numero;
    const sitio = this.sitioLibre(s.sala);
    // Quien ya estaba al abrir la oficina aparece en su sitio; los demás entran por la puerta.
    const camina = this.iniciada && !this.quieto.matches;
    return {
      s,
      n,
      boton,
      sitio,
      agente: s.agente,
      sala: s.sala,
      ...(camina ? CALLE : lugar(s.sala, sitio, n)),
      ruta: camina ? llegar(s.sala, sitio, n) : [],
      mira: "frente",
      traje: null,
      llama: false,
      enfado: 0,
      atento: false,
      cargado: false,
      temblor: 0,
      salto: 0,
      calma: 0,
      vozHasta: 0,
      firma: "",
      texto: s.texto,
      anotado: "",
      etapa: Math.max(
        0,
        paseo.findIndex(([sala]) => sala === s.sala),
      ),
      cambio: 0,
      manual: null,
      huida: null,
      ultima: "",
    };
  }
  private salida(id: string, a: Robot) {
    a.boton.remove();
    a.voz?.remove();
    a.voz = undefined;
    a.cargado = a.atento = a.llama = false;
    if (this.atento === a) this.atento = null;
    this.agentes.delete(id);
    // A media caminata no hay ruta segura hasta la puerta: se va sin más.
    if (this.quieto.matches || a.ruta.length) return;
    a.ruta = marcharse(a.sala, a.sitio, a.n);
    this.salientes.add(a);
  }
  /** Cambia de sala al terminar el recorrido actual. */
  private mandar(a: Robot, sala: Sala) {
    if (a.cargado || a.ruta.length || a.sala === sala) return;
    const sitio = this.sitioLibre(sala, a);
    if (this.quieto.matches) Object.assign(a, lugar(sala, sitio, a.n));
    else a.ruta = ruta(a.sala, a.sitio, sala, sitio, a.n);
    a.sala = sala;
    a.sitio = sitio;
  }
  private moverJefe() {
    const j = this.jefe;
    const sala: Sala = this.reunion ? "meeting" : "boss";
    if (j.ruta.length || j.sala === sala) return;
    j.ruta = [...rutaJefe(this.reunion)];
    if (this.quieto.matches) Object.assign(j, j.ruta.at(-1), { ruta: [] });
    j.sala = sala;
  }
  /** El tema viste a todo el equipo; un traje elegido a mano manda sobre el tema. */
  private vestirEquipo() {
    const tema = temas[this.o.tema()] ?? temas["clasico"];
    for (const a of this.agentes.values()) {
      const id =
        this.o.traje(a.s.id) ??
        tema.trajes[(a.n - 1) % (tema.trajes.length || 1)];
      a.traje = id && id in trajes ? id : null;
    }
    this.jefe.traje = tema.jefe ?? null;
  }
  private destinoDe(a: Robot, ahora: number): [Sala, string] {
    const { s } = a;
    if (a.llama) return [s.sala, s.texto];
    // Con un turno en curso, el texto siempre cuenta lo que hace de verdad.
    const si = (otro: string) => (s.libre ? otro : s.texto);
    if (this.reunion) return ["meeting", si("En reunión")];
    if (a.huida) return [a.huida.sala, si("Se fue por molestarlo")];
    if (a.manual) return [a.manual, si("Donde lo enviaste")];
    if (!s.libre || !this.o.paseos()) return [s.sala, s.texto];
    if (!a.cambio) a.cambio = ahora + 9000 + ((a.n * 2700) % 9000);
    if (ahora > a.cambio && !a.ruta.length) {
      a.etapa = (a.etapa + 1) % paseo.length;
      a.cambio = ahora + 20000 + Math.random() * 20000;
    }
    return paseo[a.etapa];
  }
  private actualizar(ahora = reloj()) {
    const personas = this.o.leer();
    const vivos = new Set(personas.map((s) => s.id));
    for (const [id, a] of this.agentes) if (!vivos.has(id)) this.salida(id, a);
    for (const s of personas) {
      let a = this.agentes.get(s.id);
      if (!a) this.agentes.set(s.id, (a = this.llegada(s)));
      a.s = s;
      a.agente = s.agente;
      a.llama = !!s.motivo;
      if (a.enfado && ahora > a.calma) {
        a.enfado--;
        a.calma = ahora + 2500;
      }
      if (a.huida && (a.llama || ahora > a.huida.hasta)) {
        a.huida = null;
        a.enfado = 0;
        this.decir(a, "Ya se me pasó, jefe.");
      }
      const [sala, frase] = this.destinoDe(a, ahora);
      a.texto = frase;
      this.mandar(a, sala);
    }
    this.iniciada = true;
    this.vestirEquipo();
    this.charlar(ahora);
    this.moverJefe();
    const filas: Fila[] = [];
    for (const a of this.agentes.values()) {
      this.rotular(a);
      if (a.anotado !== a.s.texto) {
        if (a.anotado) this.o.anotar(a.s.titulo, a.s.texto);
        a.anotado = a.s.texto;
      }
      const { id, titulo, agente, estado } = a.s;
      filas.push({
        id,
        n: a.n,
        titulo,
        agente,
        estado,
        texto: a.texto,
        sala: salas[a.sala].nombre,
        manual: !!a.manual && !a.llama,
      });
    }
    const e = this.agentes.get(this.elegido ?? "");
    this.o.escena.classList.toggle("mueve", !!e && !e.llama && !this.reunion);
    const firma = JSON.stringify(filas);
    if (firma === this.firma) return;
    this.firma = firma;
    this.o.cambio(filas);
  }
  /** De vez en cuando alguien comenta algo por su cuenta. */
  private charlar(ahora: number) {
    if (!this.o.paseos() || ahora < this.proximaCharla) return;
    const primera = !this.proximaCharla;
    this.proximaCharla = ahora + 12000 + Math.random() * 12000;
    const a = alguna(
      [...this.agentes.values()].filter(
        (x) => !x.llama && !x.ruta.length && !x.enfado && ahora > x.vozHasta,
      ),
    );
    const frases = a && !a.s.nueva && ocurrencias[a.sala];
    if (!primera && frases) this.decir(a, alguna(frases), 3200);
  }
  private rotular(a: Robot) {
    const frase = a.ruta.length
      ? "Voy a " + salas[a.sala].nombre.toLowerCase()
      : a.texto;
    const { titulo, estado, agente } = a.s;
    a.boton.setAttribute("aria-pressed", String(a.s.id === this.elegido));
    const firma = [titulo, estado, agente, frase].join("\n");
    if (a.firma === firma) return;
    a.firma = firma;
    a.boton.dataset["estado"] = estado;
    a.boton.title = `${titulo} · ${agente} · ${frase}`;
    const logo = document.createElementNS(SVG, "svg");
    logo.setAttribute("class", "of-logo " + agente.toLowerCase());
    logo.setAttribute("aria-hidden", "true");
    const uso = document.createElementNS(SVG, "use");
    uso.setAttribute("href", "#aa-" + this.o.logos[agente]);
    logo.append(uso);
    const nombre = document.createElement("b"),
      pie = document.createElement("small");
    nombre.append(logo, texto("span", titulo));
    pie.append(icono(estado, STATUS_INK[estado], 11), texto("span", frase));
    a.boton.replaceChildren(nombre, pie);
  }

  // ---- Animación ----

  private readonly paso = (ahora: number) => {
    this.cuadro = this.ventana.requestAnimationFrame(this.paso);
    const pasado = ahora - this.previo;
    if (pasado < CUADRO && !this.toque) return;
    this.previo = ahora;
    const ms = Math.min(100, pasado);
    if (ahora - this.revision > 250) {
      this.revision = ahora;
      this.actualizar();
      this.colocar();
    }
    // Con el módulo oculto solo se sigue el estado.
    if (!this.o.escena.clientWidth) return;
    const jugadores = [...this.agentes.values(), ...this.salientes];
    for (const a of jugadores) {
      if (a.cargado || (a.atento && ahora - this.atentoDesde < 6000)) continue;
      this.caminar(a, ms / (a.huida ? 2600 : 5200));
    }
    this.caminar(this.jefe, ms / 5200);
    for (const a of this.salientes)
      if (!a.ruta.length) this.salientes.delete(a);
    const pasa = jugadores.some((a) => a.ruta[0]?.puerta);
    this.abre += (Number(pasa) - this.abre) * Math.min(1, ms / 140);
    this.pintar(ahora);
    this.etiquetar(1 - Math.exp(-ms / 65));
  };
  private caminar(a: Robot | Dueno, avance: number) {
    while (a.ruta.length && avance > 0) {
      const d = a.ruta[0],
        dx = d.x - a.x,
        dy = ((d.y - a.y) * MH) / MW,
        dist = Math.hypot(dx, dy);
      if (dist > 0.004)
        a.mira =
          Math.abs(dx) > Math.abs(dy)
            ? dx < 0
              ? "izquierda"
              : "derecha"
            : dy < 0
              ? "atras"
              : "frente";
      if (dist <= avance) {
        a.x = d.x;
        a.y = d.y;
        a.ruta.shift();
        avance -= dist;
      } else {
        a.x += (dx / dist) * avance;
        a.y += (((dy / dist) * MW) / MH) * avance;
        avance = 0;
      }
    }
  }
  private pintar(ahora: number) {
    const { escena, lienzo, fondo } = this.o;
    const c = this.c;
    // Más allá de 2400 px no se nota y cuesta memoria.
    const ancho = Math.min(
      2400,
      Math.round(escena.clientWidth * (this.ventana.devicePixelRatio || 1)),
    );
    if (!ancho || !fondo.complete || !fondo.naturalWidth) return;
    if (lienzo.width !== ancho) {
      lienzo.width = ancho;
      lienzo.height = Math.round((ancho * MH) / MW);
    }
    const k = ancho / MW;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, MW, MH);
    puertaAbierta(c, fondo, this.abre);
    const pincel = (
      x: number,
      y: number,
      w: number,
      h: number,
      color: string,
      radio?: number,
    ) => pieza(c, x, y, w, h, color, radio);
    const fijo = this.quieto.matches ? 0 : ahora;
    const tema = this.o.tema();
    decorar(c, pincel, tema, fijo);
    const cosas = [
      ...adornos(tema).map((x) => ({
        y: x.y,
        ver: () => x.ver(pincel, fijo),
      })),
      { y: this.jefe.y, ver: () => dibujarJefe(c, this.jefe, ahora, fondo) },
      ...[...this.agentes.values(), ...this.salientes].map((a) => ({
        y: a.y,
        ver: () => robot(c, a, ahora),
      })),
    ].sort((q, w) => q.y - w.y);
    const e = this.agentes.get(this.elegido ?? "");
    if (e) {
      c.fillStyle = "#ffffff40";
      c.beginPath();
      c.ellipse(e.x * MW, e.y * MH, 36, 12, 0, 0, Math.PI * 2);
      c.fill();
    }
    for (const x of cosas) x.ver();
    // La nieve y el confeti caen solo dentro del edificio.
    c.beginPath();
    c.rect(15, 33, 1507, 911);
    c.save();
    c.clip();
    caer(pincel, tema, fijo);
    c.restore();
  }
  /** Busca un hueco para cada etiqueta sin tapar personajes ni rótulos. */
  private colocar() {
    const { escena } = this.o;
    const w = escena.clientWidth,
      h = (w * MH) / MW;
    if (!w) return;
    escena.classList.toggle("chica", w < 760);
    const cuerpo = (70 / MW) * w,
      aire = 4;
    const talle = (a: Hablante) => ((a.traje ? 86 : 68) / MH) * h;
    const ocupado = this.rotulos.map(([d, [x, y]]) => {
      const caja = {
        x: x * w - d.offsetWidth / 2,
        y: y * h - d.offsetHeight / 2,
        w: d.offsetWidth,
        h: d.offsetHeight,
      };
      d.style.transform = `translate(${Math.round(caja.x)}px, ${Math.round(caja.y)}px)`;
      return caja;
    });
    const lista = [...this.agentes.values()].sort(
      (q, r) => Number(r.llama) - Number(q.llama) || q.n - r.n,
    );
    for (const a of [...lista, this.jefe])
      ocupado.push({
        x: a.x * w - cuerpo / 2,
        y: a.y * h - talle(a),
        w: cuerpo,
        h: talle(a),
      });
    for (const a of lista) {
      const bw = a.boton.offsetWidth,
        bh = a.boton.offsetHeight;
      const encaja = (x: number) => Math.max(2, Math.min(w - bw - 2, x));
      const centro = encaja(a.x * w - bw / 2),
        arriba = Math.max(techoVisible(h), a.y * h - talle(a) - bh - 5);
      const opciones = [0, -0.55, 0.55, -1.05, 1.05].flatMap((col) =>
        [0, 1, 2, 3].map((fila) => [
          encaja(centro + col * bw),
          arriba - fila * (bh + aire),
        ]),
      );
      opciones.push(
        ...[6, bh + 10, bh * 2 + 14].map((d) => [centro, a.y * h + d]),
      );
      const pisa = (x: number, y: number) =>
        ocupado.some(
          (o) =>
            x < o.x + o.w + aire &&
            x + bw + aire > o.x &&
            y < o.y + o.h + aire &&
            y + bh + aire > o.y,
        );
      const [x, y] = opciones.find(
        (o) =>
          o[1] >= techoVisible(h) && o[1] + bh < h * 0.97 && !pisa(o[0], o[1]),
      ) ?? [centro, arriba];
      ocupado.push({ x, y, w: bw, h: bh });
      a.caja = { dx: x - a.x * w, dy: y - a.y * h, w: bw, h: bh };
    }
  }
  private etiquetar(suave: number) {
    const w = this.o.escena.clientWidth,
      h = (w * MH) / MW;
    if (!w) return;
    const lineas: SVGPathElement[] = [];
    for (const a of this.agentes.values()) {
      if (!a.caja) continue;
      a.boton.hidden = a.x < 0.02 || a.cargado;
      a.vista ??= { ...a.caja };
      a.vista.dx += (a.caja.dx - a.vista.dx) * suave;
      a.vista.dy += (a.caja.dy - a.vista.dy) * suave;
      const x = Math.max(2, Math.min(w - a.caja.w - 2, a.x * w + a.vista.dx)),
        y = Math.max(techoVisible(h), a.y * h + a.vista.dy);
      a.boton.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (a.boton.hidden) continue;
      const px = a.x * w,
        pies = a.y * h,
        cabeza = pies - ((a.traje ? 84 : 66) / MH) * h;
      const ex = Math.max(x + 6, Math.min(x + a.caja.w - 6, px));
      const ey = y + a.caja.h < cabeza ? y + a.caja.h : y > pies ? y : null;
      if (ey === null) continue;
      const l = document.createElementNS(SVG, "path");
      l.setAttribute(
        "d",
        `M${px.toFixed(1)} ${(y > pies ? pies + 2 : cabeza).toFixed(1)}H${ex.toFixed(1)}V${ey.toFixed(1)}`,
      );
      l.setAttribute("stroke", STATUS_INK[a.s.estado]);
      lineas.push(l);
    }
    this.o.hilos.replaceChildren(...lineas);
    const ahora = reloj();
    for (const a of [...this.agentes.values(), this.jefe]) {
      if (!a.voz || a.voz.hidden) continue;
      if (ahora > a.vozHasta) {
        a.voz.hidden = true;
        continue;
      }
      const vw = a.voz.offsetWidth,
        vh = a.voz.offsetHeight,
        cabeza = a.y * h - ((a.traje ? 90 : 74) / MH) * h;
      // Encima de su etiqueta, o bajo los pies si no cabe.
      const techo = a.vista
        ? Math.min(cabeza, Math.max(techoVisible(h), a.y * h + a.vista.dy))
        : cabeza;
      const y =
        techo - vh - 7 >= techoVisible(h) ? techo - vh - 7 : a.y * h + 8;
      const x = Math.max(4, Math.min(w - vw - 4, a.x * w - vw / 2));
      a.voz.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }
}
