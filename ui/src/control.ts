import { inject, signal, ElementRef, Signal } from "@angular/core";
import { ARGOS, ErrorArgos } from "@argos/ui";
import type { Cambios } from "./cambios";
import { prepararCaptura, TOTAL } from "./captura";
import { DELEGADA, informesDe } from "./encargos";
import { guardarPreferencias } from "./oficina/preferencias";
export type Agent = "Codex" | "Claude" | "Gemini" | "OpenCode";
export interface Opciones {
  modo: string;
  esfuerzo: string;
  sub: string;
  mcp: boolean;
  agente: string;
  coordinar: boolean;
}
/** Lo que ocupa una conversación en su CLI. */
export interface Tamano {
  /** Cero justo después de compactar. */
  tokens: number;
  /** Máximo del modelo; cero si no se conoce. */
  ventana: number;
}
/** Mensaje en espera que no escribió la persona en ese cuadro. */
export interface EnCola {
  texto: string;
  /** Su respuesta vuelve al orquestador. */
  devolver?: boolean;
  /** Trae informes de otros agentes. */
  sintesis?: boolean;
  /** Se pidió expresamente: no depende de «Respuesta automática». */
  pedida?: boolean;
}
export interface Chat {
  id: string;
  padre: string | null;
  agente: Agent;
  modelo: string;
  mensajes: string[];
  imagenes?: Record<string, string[]>;
  /** Imágenes enviadas, por posición del mensaje. */
  adjuntas?: Record<string, string[]>;
  /** Archivos modificados, por posición de la respuesta. */
  cambios?: Record<string, Cambios>;
  cambios_leidos?: boolean;
  archivada?: boolean;
  ocupado: boolean;
  pausado?: boolean;
  fallo: string | null;
  hilo?: string;
  opciones?: Opciones;
  actividad?: string[];
  uso?: {
    input_tokens: number;
    output_tokens: number;
    /** Claude los cuenta aparte; en Codex, los releídos van dentro de la entrada. */
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
    cached_input_tokens?: number;
  };
  contexto?: Tamano | null;
}
interface Cuenta {
  modelos: {
    id: string;
    nombre: string;
    defecto: boolean;
    esfuerzos: string[];
  }[];
  cuotas: {
    usado: number;
    minutos: number;
    reinicio: number | string | null;
  }[];
  cuenta: string;
  comandos: string[];
  agentes: string[];
}
interface Externa {
  id: string;
  titulo: string;
}
interface Recurso {
  tipo: string;
  nombre: string;
  origen: string;
  ruta: string;
}
interface Plantilla {
  titulo: string;
  texto: string;
}
export const COMPLETO = "Acceso completo";
export const defecto = (): Opciones => ({
  modo: "Consultar",
  esfuerzo: "",
  sub: "",
  mcp: false,
  agente: "",
  coordinar: false,
});
/**
 * Lo que dura mientras Argos está abierto, aunque se salga de Agents y se vuelva.
 * No se guarda en disco: al reabrir Argos, el primer turno con permisos vuelve a preguntar.
 */
const sesion = {
  workspace: "",
  permitidas: new Map<string, string>(),
  mcp: new Set<string>(),
};
export abstract class Control {
  api = inject(ARGOS);
  proveedores: Agent[] = ["Codex", "Gemini", "OpenCode", "Claude"];
  iconos: Record<Agent, string> = {
    Codex: "❯_",
    Claude: "✳",
    Gemini: "✦",
    OpenCode: "◩",
  };
  externo(a: Agent) {
    return a === "Gemini" || a === "OpenCode";
  }
  identificar(a: string) {
    return this.proveedores.find((p) => p.toLowerCase() === a.toLowerCase())!;
  }
  cambiarProveedor(s: Chat, a: Agent) {
    const nuevo = this.crear(a, s.padre);
    this.op(nuevo).sub = this.op(s).sub;
    this.notas[nuevo.id] = this.notas[s.id] || "";
  }

  host = inject(ElementRef<HTMLElement>);
  ws = signal(this.api.workspace.actual());
  chats = signal<Chat[]>([]);
  abstract readonly seleccion: Signal<string>;
  /** Adjuntas al borrador de cada conversación. Sin imágenes no hay entrada. */
  imagenes = signal<Record<string, string[]>>({});
  editor = signal<{
    nombre: string;
    contenido: string;
    anterior?: string;
    agente: Agent;
  } | null>(null);
  roles: {
    nombre: string;
    instruccion: string;
    agente: Agent;
    modelo: string;
    esfuerzo: string;
  }[] = [];
  guardarRol(s: Chat, nombre: string, instruccion: string) {
    if (!nombre.trim() || !instruccion.trim()) return;
    this.roles = [
      {
        nombre,
        instruccion,
        agente: s.agente,
        modelo: this.modelo(s),
        esfuerzo: this.op(s).esfuerzo,
      },
      ...this.roles.filter((r) => r.nombre !== nombre),
    ];
    this.recordar();
  }
  usarRol(s: Chat, i: number) {
    const r = this.roles[i];
    const h = this.crear(r.agente, s.id);
    this.modelos[h.id] = r.modelo;
    this.op(h).esfuerzo = r.esfuerzo;
    this.nombres[h.id] = r.nombre;
    this.notas[h.id] = r.instruccion + "\n";
    this.recordar();
  }
  async editarSkill(agente: Agent, nombre = "") {
    const e = this.epoca;
    try {
      const anterior = nombre
        ? await this.api.invocar<string>("skill", {
            workspace: this.ws()?.id,
            nombre,
            agente,
          })
        : undefined;
      if (e === this.epoca)
        this.editor.set({
          agente,
          nombre,
          anterior,
          contenido:
            anterior ||
            "---\nname: mi-skill\ndescription: Describe cuándo usar esta skill\n---\n\n",
        });
    } catch (ex) {
      this.fallo(ex);
    }
  }
  async guardarSkill() {
    const ed = this.editor(),
      e = this.epoca;
    if (!ed) return;
    const nombre = /^name: ([a-z0-9-]+)$/m.exec(ed.contenido)?.[1];
    if (!nombre || (ed.nombre && ed.nombre !== nombre)) {
      this.fallar("Revisa el nombre de la skill");
      return;
    }
    if (
      !(await this.api.avisos.confirmar(
        "¿Guardar " +
          nombre +
          "/SKILL.md en " +
          (ed.agente === "Claude" ? ".claude" : ".agents") +
          " del workspace?",
      )) ||
      e !== this.epoca
    )
      return;
    try {
      await this.api.invocar("skill", {
        ...ed,
        nombre,
        workspace: this.ws()?.id,
      });
      this.editor.set(null);
      await this.leerRecursos();
    } catch (ex) {
      this.fallo(ex);
    }
  }
  /** Quita una imagen del borrador o, sin índice, todas. */
  quitarImagen(s: Chat, i?: number) {
    this.imagenes.update((v) => {
      const x = { ...v };
      const quedan =
        i === undefined ? [] : (x[s.id] ?? []).filter((_, j) => j !== i);
      if (quedan.length) x[s.id] = quedan;
      else delete x[s.id];
      return x;
    });
  }
  pegar(s: Chat, ev: ClipboardEvent) {
    if (ev.clipboardData?.files.length) {
      ev.preventDefault();
      void this.adjuntar(s, ev.clipboardData.files);
    }
  }
  notas: Record<string, string> = {};
  modelos: Record<string, string> = {};
  opciones: Record<string, Opciones> = {};
  cola: Record<
    string,
    (string | EnCola)[]
  > = {};
  /** Conversación que recibió cada encargo. */
  enviados = signal<Record<string, string>>({});
  retorno = true;
  textoCola(t: string | EnCola) {
    return typeof t === "string" ? t : t.texto;
  }
  /** Los informes se nombran: enteros no caben en una lista. */
  resumenCola(t: string | EnCola) {
    return typeof t !== "string" && t.sintesis
      ? "Informe de " + informesDe(t.texto).map((i) => i.de).join(" y ")
      : this.textoCola(t);
  }
  vivos = signal<Record<string, string[]>>({});
  /** Tamaño durante el turno, o leído del registro si la conversación aún no lo guarda. */
  tamanos = signal<Record<string, Tamano>>({});
  compactar = signal(this.api.ajustes.leer<string>("compactar") ?? "150 mil");
  /** Tokens a partir de los que se compacta sola; cero, lo que decida la CLI. */
  limite() {
    return (parseInt(this.compactar()) || 0) * 1000;
  }
  contexto(s: Chat) {
    return this.externo(s.agente) ? undefined : (this.tamanos()[s.id] ?? s.contexto ?? undefined);
  }
  /** Ya cuesta bastante más que una conversación nueva. */
  pesada(s: Chat) {
    return (this.contexto(s)?.tokens ?? 0) >= 100_000;
  }
  miles(n: number) {
    return n >= 1_000_000
      ? (n / 1_000_000).toLocaleString("es", { maximumFractionDigits: 1 }) + " M"
      : n >= 1000
        ? Math.round(n / 1000) + " mil"
        : String(n);
  }
  /** Lo nuevo cuenta entero en la cuota; lo releído, mucho menos. */
  gasto(s: Chat) {
    const u = s.uso;
    if (!u) return;
    const releidos = u.cache_read_input_tokens ?? u.cached_input_tokens ?? 0;
    const entrada = u.input_tokens + (u.cache_creation_input_tokens ?? 0);
    return {
      nuevos: u.cached_input_tokens === undefined ? entrada : Math.max(0, entrada - releidos),
      releidos,
      escritos: u.output_tokens,
    };
  }
  puedeCompactar(s: Chat) {
    return s.agente === "Claude" && !!s.hilo && !s.ocupado && !this.pendientes.has(s.id) && this.contexto(s)?.tokens !== 0;
  }
  async compactarYa(s: Chat) {
    this.menu.set("");
    await this.enviar(s, "/compact", false);
  }
  /** Mismo agente, modelo, modo y carpeta, sin lo hablado aquí. */
  otraConversacion(s: Chat) {
    const n = this.crear(s.agente);
    this.modelos[n.id] = this.modelo(s);
    this.op(n).esfuerzo = this.op(s).esfuerzo;
    this.op(n).sub = this.op(s).sub;
    this.ponerModo(n, this.op(s).modo);
  }
  datos = signal<Partial<Record<Agent, Cuenta>>>({});
  estado = signal<Partial<Record<Agent, string>>>({});
  archivadas = signal(false);
  gestionando = signal(false);
  externas = signal<Externa[]>([]);
  origen = signal("");
  recursos = signal<Recurso[]>([]);
  dif = signal("");
  servidores = signal<string[]>([]);
  panel = signal("");
  menu = signal("");
  error = signal("");
  avisos = signal<string[]>([]);
  nombres: Record<string, string> = {};
  titulosClaude: Record<string, string> = {};
  prompts: Plantilla[] = [];
  alertas = true;
  epoca = 0;
  /** Acceso completo añade la terminal. De momento solo se ofrece con Claude. */
  modos(s: Chat) {
    return [
      "Consultar",
      "Planificar",
      "Revisar",
      "Implementar",
      ...(s.agente === "Claude" ? [COMPLETO] : []),
    ];
  }
  alcance(s: Chat, modo: string) {
    return modo === COMPLETO
      ? "Edita y usa la terminal"
      : modo === "Implementar"
        ? s.agente === "Claude"
          ? "Edita, sin terminal"
          : "Edita archivos"
        : modo === "Planificar"
          ? "Propone un plan, sin editar"
          : modo === "Revisar"
            ? "Busca errores, sin editar"
            : "Solo lectura";
  }
  completo(s: Chat) {
    return this.op(s).modo === COMPLETO;
  }
  avances = signal<Record<string, string>>({});
  monitor = signal<{ workspace: string; agente: Agent; segundos: number }[]>(
    [],
  );
  async actualizarMonitor() {
    const e = this.epoca;
    try {
      const a = await this.api.invocar<
        { workspace: string; agente: Agent; segundos: number }[]
      >("monitor", {});
      if (e === this.epoca) this.monitor.set(a);
    } catch (ex) {
      this.fallo(ex);
    }
  }
  logos: Record<Agent, string> = {
    Codex: "ag-codex",
    Claude: "ag-claude",
    Gemini: "ag-gemini",
    OpenCode: "term",
  };
  color(s: Chat) {
    return this.estadoChat(s) === "Espera permiso" || s.fallo || s.pausado
      ? "state1"
      : s.ocupado
        ? "state0"
        : "state2";
  }
  tools: Record<string, string> = {
    Actividad: "reloj",
    Cambios: "branch",
    Cola: "mod_logs",
    Prompts: "file",
    Skills: "codigo",
    MCP: "pipe",
    Avisos: "bell",
  };
  herramientas = Object.keys(this.tools);
  otros = ["Monitor", "Agentes", "Equipo", "Permisos"];
  aprobados: Record<string, number> = {};
  solicitudes = signal<
    {
      id: string;
      texto: string;
      /** Lo que se autoriza, para no volver a preguntarlo en la conversación. */
      permiso: string;
      responder: (ok: boolean) => void;
    }[]
  >([]);
  /** Vista de pixel art del equipo, por encima de las conversaciones. */
  oficina = signal(false);
  /** Turnos que fallaron y que la persona todavía no ha mirado. */
  fallosNuevos = new Set<string>();
  private quedarse = false;
  verOficina(si: boolean) {
    if (this.quedarse || this.oficina() === si) return;
    this.oficina.set(si);
    this.menu.set("");
    if (si) this.panel.set("");
    guardarPreferencias({ abierta: si });
  }
  /** Lo que se envía desde la oficina no la cierra, aunque abra una subtarea. */
  desdeOficina<T>(hacer: () => T): T {
    this.quedarse = true;
    try {
      return hacer();
    } finally {
      this.quedarse = false;
    }
  }
  /**
   * Conversaciones que no vuelven a preguntar, con lo que se autorizó en cada una.
   * Se olvida al cambiar de modo, de carpeta, de MCP o de workspace, y al cerrar Argos.
   */
  permitidas = sesion.permitidas;
  /** Modo elegido en cada conversación. Se conserva hasta que se elija otro. */
  modosElegidos: Record<string, string> = {};
  /** Un permiso vale para este modo, esta carpeta y este uso de MCP, no para más. */
  permisoDe(o: { modo: string; sub: string; mcp: boolean }) {
    return JSON.stringify([o.modo, o.sub, o.mcp]);
  }
  alternarMcp(s: Chat) {
    this.permitidas.delete(s.id);
    this.op(s).mcp = !this.op(s).mcp;
    if (this.op(s).mcp) sesion.mcp.add(s.id);
    else sesion.mcp.delete(s.id);
  }
  ponerCarpeta(s: Chat, ruta: string) {
    if (this.op(s).sub === ruta) return;
    this.permitidas.delete(s.id);
    this.op(s).sub = ruta;
  }
  ponerModo(s: Chat, modo: string) {
    if (this.op(s).modo !== modo) this.permitidas.delete(s.id);
    this.op(s).modo = modo;
    this.modosElegidos[s.id] = modo;
    this.recordar();
  }
  solicitar(s: Chat, texto: string, permiso: string) {
    // En la oficina, el agente se acerca al escritorio a pedir permiso.
    if (!this.oficina()) this.panel.set("Aprobaciones");
    return new Promise<boolean>((responder) =>
      this.solicitudes.update((a) => [
        ...a,
        { id: s.id, texto, permiso, responder },
      ]),
    );
  }
  decidir(id: string, ok: boolean, recordar = false) {
    const sol = this.solicitudes().find((s) => s.id === id);
    if (
      ok && recordar && sol &&
      this.permisoDe(this.opciones[id]) === sol.permiso
    ) this.permitidas.set(id, sol.permiso);
    sol?.responder(ok);
    this.solicitudes.update((a) => a.filter((s) => s.id !== id));
  }
  nombre(a: Agent) {
    return a === "Claude" ? "Claude Code" : a === "Gemini" ? "Gemini CLI" : a;
  }
  estadoChat(s: Chat) {
    return this.solicitudes().some((v) => v.id === s.id)
      ? "Espera permiso"
      : s.pausado
        ? "En pausa"
        : s.ocupado
          ? "En curso"
          : s.fallo
            ? "Interrumpido"
            : s.mensajes.length
              ? "Completado"
              : "Lista";
  }
  async pausa(s: Chat) {
    try {
      await this.api.invocar("pausar", { id: s.id, pausar: !s.pausado });
      await this.refrescar();
    } catch (e) {
      this.fallo(e);
    }
  }
  acciones(t: string, s: Chat) {
    if (this.panel() === t) this.panel.set("");
    else void this.mostrar(t, s);
  }
  entregas(hijas: Chat[]) {
    return hijas.filter((h) => !h.ocupado && !h.fallo && h.mensajes.at(-1))
      .length;
  }
  porRevisar(h: Chat) {
    return (
      !!h.padre &&
      !h.archivada &&
      !h.ocupado &&
      !h.fallo &&
      !!h.mensajes.at(-1) &&
      this.aprobados[h.id] !== h.mensajes.length
    );
  }
  aprobar(h: Chat) {
    this.aprobados[h.id] = h.mensajes.length;
    this.chats.update((lista) => [...lista]);
    this.recordar();
  }
  utiles = [
    "Monitor",
    "Actividad",
    "Cambios",
    "Cola",
    "Prompts",
    "Skills",
    "Agentes",
    "MCP",
    "Uso",
    "Avisos",
    "Equipo",
    "Permisos",
  ];
  etiquetas: Record<string, string> = {
    low: "Bajo",
    medium: "Medio",
    high: "Alto",
    xhigh: "Extra alto",
    max: "Máximo",
    ultra: "Ultra",
    persistent: "Persistente",
    minimal: "Mínimo",
    none: "Sin esfuerzo",
  };
  abstract readonly pendientes: Set<string>;
  abstract abrir(s: Chat): void;
  abstract refrescar(fin?: string): Promise<void>;
  abstract enviar(
    s: Chat,
    directo?: string,
    devolver?: boolean,
    sintesis?: boolean,
  ): Promise<void>;
  abstract crear(a: Agent, padre?: string | null, enfocar?: boolean): Chat;
  fallo(e: unknown) {
    this.fallar((e as ErrorArgos).mensaje || String(e));
  }
  /** Los errores salen como los demás avisos de Argos, sin mover la pantalla. */
  fallar(texto: string) {
    if (/permiso workspace\.write/.test(texto))
      texto = `Falta el permiso de escritura en ${this.ws()?.nombre ?? "este workspace"}. Actívalo en Configuración › Agents.`;
    this.error.set(texto);
    this.api.avisos.error(texto);
  }
  renombrando = signal("");
  editarNombre(s: Chat) {
    this.renombrando.set(s.id);
    setTimeout(() => {
      const campo = this.host.nativeElement.querySelector(
        ".ag-rename",
      ) as HTMLInputElement | null;
      campo?.focus();
      campo?.select();
    });
  }
  nombrar(s: Chat, texto: string) {
    const nombre = texto.trim();
    if (!nombre) return;
    this.nombres[s.id] = nombre;
    this.chats.update((lista) => [...lista]);
    this.recordar();
  }
  acabarNombre(s: Chat, campo: HTMLInputElement) {
    if (this.renombrando() !== s.id) return;
    this.renombrando.set("");
    this.nombrar(s, campo.value);
  }
  nombreConfirmado(s: Chat, i: number) {
    if (s.agente !== "Claude" || i < 1) return "";
    const pedido = s.mensajes[i - 1]
      ?.trim()
      .match(/^\/rename\s+(.+)$/i)?.[1]
      ?.trim();
    const confirmado = s.mensajes[i]
      ?.trim()
      .match(/^Session renamed to:\s*(.+)$/i)?.[1]
      ?.trim();
    return pedido && confirmado === pedido ? confirmado : "";
  }
  titulo(s: Chat) {
    return (
      this.nombres[s.id] ||
      (s.agente === "Claude" && this.titulosClaude[s.id]) ||
      (s.padre
        ? s.mensajes[0]?.replace(/^Tarea delegada por el orquestador\.\s*/i, "")
        : s.mensajes[0]
      )?.slice(0, 65) ||
      "Nueva conversación"
    );
  }
  op(s: Chat) {
    return (this.opciones[s.id] ??= {
      ...defecto(),
      ...s.opciones,
      mcp: sesion.mcp.has(s.id),
      modo:
        [this.modosElegidos[s.id], s.opciones?.modo].find(
          (m) => !!m && this.modos(s).includes(m),
        ) ?? "Consultar",
    });
  }
  modelo(s: Chat) {
    return this.modelos[s.id] ?? s.modelo;
  }
  motor(s: Chat) {
    return this.datos()[s.agente]?.modelos.find((m) =>
      this.modelo(s) ? m.id === this.modelo(s) : m.defecto,
    );
  }
  elegir(s: Chat, id: string) {
    this.modelos[s.id] = id;
    this.op(s).esfuerzo = "";
    this.menu.set("");
  }
  alternar(id: string) {
    this.menu.set(this.menu() === id ? "" : id);
  }
  config() {
    return "argos.agents.opciones." + this.ws()?.id;
  }
  recordar() {
    try {
      localStorage.setItem(
        this.config(),
        JSON.stringify({
          aprobados: this.aprobados,
          roles: this.roles,
          prompts: this.prompts,
          nombres: this.nombres,
          titulosClaude: this.titulosClaude,
          retorno: this.retorno,
          modos: this.modosElegidos,
          enviados: Object.fromEntries(Object.entries(this.enviados()).slice(-300)),
          alertas: this.alertas,
        }),
      );
    } catch {
      this.fallar("No se pudieron guardar las preferencias");
    }
  }
  reset() {
    for (const sol of this.solicitudes()) this.decidir(sol.id, false);
    const ws = this.ws()?.id;
    if (ws && ws !== sesion.workspace) {
      sesion.workspace = ws;
      sesion.permitidas.clear();
      sesion.mcp.clear();
    }
    this.renombrando.set("");
    this.epoca++;
    this.archivadas.set(false);
    this.gestionando.set(false);
    this.menu.set("");
    this.panel.set("");
    this.exteriores();
    this.avances.set({});
    this.monitor.set([]);
    this.vivos.set({});
    this.tamanos.set({});
    this.datos.set({});
    this.estado.set({});
    this.avisos.set([]);
    this.imagenes.set({});
    this.editor.set(null);
    this.cola = {};
    this.opciones = {};
    this.recursos.set([]);
    this.dif.set("");
    this.servidores.set([]);
    let cfg;
    try {
      cfg = JSON.parse(localStorage.getItem(this.config()) || "{}");
    } catch {}
    this.aprobados = cfg?.aprobados || {};
    this.roles = cfg?.roles || [];
    this.prompts = cfg?.prompts || [];
    this.nombres = cfg?.nombres || {};
    this.titulosClaude = cfg?.titulosClaude || {};
    this.retorno = cfg?.retorno ?? true;
    this.modosElegidos = cfg?.modos || {};
    this.enviados.set(cfg?.enviados || {});
    this.alertas = cfg?.alertas ?? true;
    if (this.ws()) {
      void this.consultar("Codex");
      void this.leerRecursos();
    }
  }
  exteriores() {
    this.exterasId++;
    this.externas.set([]);
    this.origen.set("");
  }
  exterasId = 0;
  async consultar(a: Agent, forzar = false) {
    const e = this.epoca;
    if (
      !this.ws() ||
      this.estado()[a] === "Consultando…" ||
      (!forzar && this.datos()[a])
    )
      return;
    this.estado.update((x) => ({ ...x, [a]: "Consultando…" }));
    try {
      const r = await this.api.invocar<Cuenta>("proveedor", {
        agente: a,
        workspace: this.ws()?.id,
      });
      if (e !== this.epoca) return;
      this.datos.update((x) => ({ ...x, [a]: r }));
      this.estado.update((x) => ({ ...x, [a]: "" }));
    } catch {
      if (e === this.epoca)
        this.estado.update((x) => ({
          ...x,
          [a]: "CLI sin respuesta · reintentar",
        }));
    }
  }
  async leerRecursos() {
    const e = this.epoca;
    try {
      const r = await this.api.invocar<Recurso[]>("recursos", {});
      if (e === this.epoca) this.recursos.set(r);
    } catch (e) {
      this.fallo(e);
    }
  }
  async historialCli(a: Agent) {
    const id = ++this.exterasId;
    this.origen.set("Buscando…");
    this.externas.set([]);
    try {
      const r = await this.api.invocar<Externa[]>("externas", {
        archivadas: this.archivadas(),
        agente: a,
        workspace: this.ws()?.id,
      });
      if (id !== this.exterasId) return;
      if (a === "Claude") {
        const titulos = new Map(r.map((v) => [v.id, v.titulo]));
        let cambio = false;
        for (const chat of this.chats()) {
          if (chat.agente !== "Claude" || chat.id !== chat.hilo) continue;
          const titulo = titulos.get(chat.id);
          if (titulo && titulo !== this.titulosClaude[chat.id]) {
            this.titulosClaude[chat.id] = titulo;
            cambio = true;
          }
        }
        if (cambio) {
          this.recordar();
          this.chats.update((lista) => [...lista]);
        }
      }
      this.externas.set(
        r.filter(
          (v) => !this.chats().some((s) => s.agente === a && s.hilo === v.id),
        ),
      );
      this.origen.set(
        this.externas().length
          ? "Conversaciones de la CLI"
          : "Sin otras conversaciones en esta carpeta",
      );
    } catch (e) {
      if (id === this.exterasId) {
        this.origen.set("");
        this.fallo(e);
      }
    }
  }
  async importar(a: Agent, id: string) {
    const e = this.epoca;
    const titulo =
      a === "Claude" && this.externas().find((v) => v.id === id)?.titulo;
    try {
      await this.api.invocar("importar", {
        workspace: this.ws()?.id,
        agente: a,
        id,
      });
      if (e !== this.epoca) return;
      if (titulo) {
        this.titulosClaude[id] = titulo;
        this.recordar();
      }
      await this.refrescar();
      if (e !== this.epoca) return;
      const s = this.chats().find((v) => v.id === id);
      if (s) this.abrir(s);
      this.exteriores();
    } catch (e) {
      this.fallo(e);
    }
  }
  /** Codex informa segundos; Claude, una fecha ISO. */
  fecha(t: number | string | null) {
    return t
      ? new Date(typeof t === "number" ? t * 1000 : t).toLocaleString("es", {
          weekday: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";
  }
  ventana(m: number) {
    return m === 10080 ? "Semanal" : m === 300 ? "5 horas" : m + " min";
  }
  async mostrar(tipo: string, s: Chat) {
    this.menu.set("");
    this.panel.set(tipo);
    if (tipo === "Monitor") void this.actualizarMonitor();
    const e = this.epoca;
    try {
      if (tipo === "Cambios") {
        this.dif.set("Consultando Git…");
        const diff = await this.api.invocar<string>("cambios", {
          workspace: this.ws()?.id,
          sub: this.op(s).sub,
        });
        if (e === this.epoca && s.id === this.seleccion())
          this.dif.set(diff || "Sin cambios locales");
      }
      if (tipo === "MCP" && s.agente === "Codex") {
        const r = await this.api.invocar<string[]>("mcp", {});
        if (e === this.epoca) this.servidores.set(r);
      }
      if (tipo === "Uso") void this.consultar(s.agente, true);
    } catch (ex) {
      if (e === this.epoca) {
        this.dif.set("");
        this.fallo(ex);
      }
    }
  }
  async aislar(s: Chat) {
    const e = this.epoca,
      sub = this.op(s).sub;
    if (
      !(await this.api.avisos.confirmar(
        "¿Crear una rama y un worktree desde HEAD en " +
          (sub || this.ws()?.nombre) +
          "? Los cambios sin commit no se copiarán.",
      )) ||
      e !== this.epoca
    )
      return;
    try {
      const ruta = await this.api.invocar<string>("aislar", {
        workspace: this.ws()?.id,
        sub,
        id: s.id,
      });
      if (e !== this.epoca) return;
      this.ponerCarpeta(s, ruta);
      // Las opciones no son una señal: avisa a la vista de la carpeta nueva.
      this.chats.update((lista) => [...lista]);
    } catch (ex) {
      this.fallo(ex);
    }
  }
  async terminal(s: Chat) {
    if (s.ocupado) return;
    const hilo = s.hilo && /^[a-f0-9-]{36}$/i.test(s.hilo) ? s.hilo : "";
    const comando =
      s.agente === "Gemini"
        ? "gemini --approval-mode plan" + (hilo ? " --resume " + hilo : "")
        : s.agente === "OpenCode"
          ? "opencode --agent plan" +
            (s.hilo && /^ses_[a-zA-Z0-9_-]{2,124}$/.test(s.hilo)
              ? " --session " + s.hilo
              : "")
          : s.agente === "Codex"
            ? "codex --sandbox read-only" + (hilo ? " resume " + hilo : "")
            : "claude --permission-mode plan" +
              (hilo ? " --resume " + hilo : "");
    try {
      const opciones = {
        comando,
        titulo: s.agente + " · " + this.titulo(s).slice(0, 22),
        cwd: this.ws()?.ruta + (this.op(s).sub ? "/" + this.op(s).sub : ""),
      };
      await this.api.terminal.abrir(opciones);
    } catch (e) {
      this.fallo(e);
    }
  }
  mencionParcial(t: string) {
    return /(?:^|\s)@([\p{L}\p{N}_-]*)$/u.exec(t)?.[1];
  }
  escribir(s: Chat, t: string) {
    this.notas[s.id] = t;
    this.menu.set(
      !s.padre && this.mencionParcial(t) !== undefined
        ? "Equipo"
        : /^\/[^\s]*$/.test(t)
          ? "Comandos"
          : "",
    );
  }
  insertar(s: Chat, t: string) {
    this.notas[s.id] = [this.notas[s.id]?.replace(/^\/[^\s]*$/, ""), t]
      .filter(Boolean)
      .join("\n");
    this.menu.set("");
    this.enfocarTexto(s.id);
  }
  enfocarTexto(id: string) {
    this.host.nativeElement
      .querySelector(`[data-chat="${id}"] .ag-compose textarea`)
      ?.focus();
  }
  async adjuntar(s: Chat, f: FileList | null) {
    const e = this.epoca;
    for (const file of Array.from(f || [])) {
      if (["image/png", "image/jpeg"].includes(file.type)) {
        const url = await prepararCaptura(file).catch(() => "");
        if (e !== this.epoca) return;
        if (!url) {
          this.fallar("No se pudo leer la imagen " + file.name);
          continue;
        }
        const todas = [...(this.imagenes()[s.id] ?? []), url];
        if (todas.reduce((n, u) => n + u.length, 0) > TOTAL) {
          this.fallar(
            "Las imágenes ya ocupan el máximo de un mensaje. Envía estas y adjunta las demás en el siguiente.",
          );
          return;
        }
        this.imagenes.update((v) => ({ ...v, [s.id]: todas }));
        continue;
      }
      if (
        file.size > 48000 ||
        /^(\.env|credentials|id_rsa)|\.(pem|key|p12|pfx)$/i.test(file.name)
      ) {
        this.fallar("Usa un archivo de texto sin secretos de hasta 48 KB.");
        continue;
      }
      const texto = await file.text();
      if (e !== this.epoca) return;
      if (/[\x00\uFFFD]/.test(texto)) {
        this.fallar("El adjunto debe ser texto UTF-8");
        continue;
      }
      this.insertar(s, "Archivo " + file.name + "\n" + texto);
    }
  }
  encolar(s: Chat) {
    if (this.imagenes()[s.id]) {
      this.fallar("Envía las imágenes cuando termine el turno activo");
      return;
    }
    const t = this.notas[s.id]?.trim();
    if (!t) return;
    (this.cola[s.id] ??= []).push(t);
    this.notas[s.id] = "";
    this.panel.set("Cola");
  }
  abstract mandar(h: Chat, texto: string, devolver?: boolean): Promise<void>;
  ejecutarCola(s: Chat) {
    const cola = this.cola[s.id];
    if (!cola?.length || s.archivada || s.ocupado || this.pendientes.has(s.id))
      return;
    const t = cola[0];
    if (typeof t !== "string" && t.sintesis) {
      cola.shift();
      void this.enviar(s, t.texto, false, true);
      return;
    }
    if (s.padre || (!this.imagenes()[s.id] && !this.notas[s.id]?.trim())) {
      if (s.padre) {
        cola.shift();
        void this.mandar(
          s,
          this.textoCola(t),
          typeof t !== "string" && t.devolver,
        );
        return;
      }
      this.notas[s.id] = this.textoCola(cola.shift()!);
      void this.enviar(s);
    }
  }
  propuesta(s: Chat) {
    return !s.padre &&
      this.op(s).coordinar &&
      !s.ocupado
      ? s.mensajes
          .at(-1)
          ?.split("\n")
          .filter((l) =>
            /^\/delegar (Claude|Codex|Gemini|OpenCode) .+/i.test(l),
          ) || []
      : [];
  }
  /** Ejecuta una propuesta que ya redactó el orquestador. */
  delegar(s: Chat, linea: string) {
    const m =
      /^\/delegar\s+(claude|codex|gemini|opencode)\s+([\s\S]+)/i.exec(
        linea,
      );
    if (!m || s.padre || !s.mensajes.length) return false;
    const h = this.crear(this.identificar(m[1]), s.id, false);
    this.op(h).sub = this.op(s).sub;
    this.notas[h.id] = DELEGADA + m[2];
    void this.enviar(h, undefined, this.retorno);
    return true;
  }
  avisar(m: string) {
    this.avisos.update((a) => [m, ...a].slice(0, 100));
    if (this.alertas) this.api.avisos.info(m);
  }
  comando(s: Chat, t: string) {
    if (/^\/rename(?:\s|$)/i.test(t)) {
      const nombre = t.slice(7).trim();
      if (!nombre) this.editarNombre(s);
      else if (s.agente === "Claude" && s.hilo) return false;
      else this.nombrar(s, nombre);
      this.menu.set("");
      return true;
    }
    const n = this.utiles.find(
      (x) => "/" + x.toLowerCase() === t.toLowerCase(),
    );
    if (n) {
      void this.mostrar(n, s);
      return true;
    }
    if (t === "/uso") {
      void this.mostrar("Uso", s);
      return true;
    }
    if (t === "/terminal") {
      void this.terminal(s);
      return true;
    }
    return false;
  }
  comandos(s: Chat) {
    return [
      ...this.utiles.map((x) => "/" + x.toLowerCase()),
      "/terminal",
      "/rename ",
      ...(s.padre ? [] : this.proveedores.map((a) => "/delegar " + a + " ")),
    ].filter((c) =>
      c.toLowerCase().startsWith(this.notas[s.id]?.toLowerCase() || "/"),
    );
  }
  usar(s: Chat, p: Plantilla) {
    this.insertar(
      s,
      p.texto
        .replaceAll("{{workspace}}", this.ws()?.nombre || "")
        .replaceAll("{{agente}}", s.agente),
    );
  }
}
