import {
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
  signal,
} from "@angular/core";
import { nombreRuta } from "./codigo";

export interface ArchivoCambiado {
  ruta: string;
  nuevo: boolean;
  borrado?: boolean;
  /** Sin cuenta en los binarios o cuando la CLI solo informa el nombre. */
  mas: number | null;
  menos: number | null;
}
export interface Cambios {
  registro: number;
  archivos: ArchivoCambiado[];
  /** Repuesto desde el registro de Claude, que no detalla lo que cambió un comando. */
  recuperado?: boolean;
}

const VISIBLES = 8;

/** Tarjeta con los archivos que modificó una respuesta. Las líneas se ven en el panel lateral. */
@Component({
  selector: "ag-cambios",
  template: `
    <section aria-label="Archivos modificados">
      <header>
        <span class="cx-insignia">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM12 7v6M9 10h6M9 16.5h6" /></svg>
        </span>
        <div>
          <b>{{ titulo() }}</b>
          @if (cuenta(); as c) {
            <span class="cx-cuenta"><span class="mas">+{{ c.mas }}</span><span class="menos">−{{ c.menos }}</span></span>
          }
        </div>
        <button type="button" class="cx-ver" [attr.aria-pressed]="abierta()" (click)="ver.emit(undefined)">
          {{ abierta() ? "Ocultar cambios" : "Ver cambios" }}
        </button>
      </header>
      @for (a of visibles(); track a.ruta) {
        <button type="button" class="fila" [title]="'Ver los cambios de ' + a.ruta" (click)="ver.emit(a.ruta)">
          <span class="cx-ruta" [innerHTML]="nombre(a.ruta)"></span>
          @if (a.nuevo) { <small>Nuevo</small> } @else if (a.borrado) { <small class="borrado">Eliminado</small> }
          @if (a.mas !== null) {
            <span class="cx-cuenta"><span class="mas">+{{ a.mas }}</span><span class="menos">−{{ a.menos }}</span></span>
          }
        </button>
      }
      @if (cambios().archivos.length > visibles().length) {
        <button type="button" class="fila" (click)="todos.set(true)">
          Mostrar {{ cambios().archivos.length - visibles().length }} más
        </button>
      }
      @if (cambios().recuperado) {
        <p>Recuperado del historial. No incluye lo que cambiaran los comandos de la terminal.</p>
      }
    </section>
  `,
  styleUrl: "./cambios.css",
  // Las rutas insertadas no llevan los atributos de Angular. Todo cuelga de ag-cambios.
  encapsulation: ViewEncapsulation.None,
})
export class CambiosTurno {
  cambios = input.required<Cambios>();
  /** El panel lateral está mostrando esta respuesta. */
  abierta = input(false);
  /** Archivo pulsado, o nada para verlos todos. */
  ver = output<string | undefined>();
  todos = signal(false);
  nombre = nombreRuta;
  visibles = computed(() => {
    const a = this.cambios().archivos;
    // Por uno solo no merece la pena un botón.
    return this.todos() || a.length <= VISIBLES + 1 ? a : a.slice(0, VISIBLES);
  });
  titulo = computed(() => {
    const n = this.cambios().archivos.length;
    // El módulo guarda 500 como máximo.
    if (n >= 500) return "Se editaron 500 archivos o más";
    return n === 1 ? "Se editó 1 archivo" : `Se editaron ${n} archivos`;
  });
  cuenta = computed(() => {
    const con = this.cambios().archivos.filter((a) => a.mas !== null);
    return con.length
      ? {
          mas: con.reduce((n, a) => n + a.mas!, 0),
          menos: con.reduce((n, a) => n + (a.menos ?? 0), 0),
        }
      : null;
  });
}
