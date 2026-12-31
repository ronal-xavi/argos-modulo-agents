import {
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
  linkedSignal,
  effect,
  signal,
  untracked,
} from "@angular/core";
import { ARGOS } from "@argos/ui";
import { nombreRuta } from "./codigo";
import { Markdown } from "./markdown";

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
}
interface Detalle {
  diff: string;
  parcial: boolean;
  protegido: boolean;
}

/** Archivos que modificó una respuesta. Las líneas se piden al desplegar el primero. */
@Component({
  selector: "ag-cambios",
  imports: [Markdown],
  template: `
    <section aria-label="Archivos modificados">
      <header>
        <svg aria-hidden="true"><use href="#aa-ag-lapiz" /></svg>
        <b>{{ titulo() }}</b>
        @if (cuenta(); as c) {
          <span class="mas">+{{ c.mas }}</span><span class="menos">−{{ c.menos }}</span>
        }
      </header>
      @for (a of visibles(); track a.ruta) {
        @if (a.mas === null) {
          <div class="fila">
            <svg aria-hidden="true"><use href="#aa-file" /></svg>
            <span class="ruta" [title]="a.ruta" [innerHTML]="nombre(a.ruta)"></span>
            @if (a.nuevo) { <small>Nuevo</small> } @else if (a.borrado) { <small class="borrado">Eliminado</small> }
          </div>
        } @else {
          <button type="button" class="fila" [attr.aria-expanded]="abiertos().has($index)" (click)="alternar($index)">
            <svg aria-hidden="true"><use href="#aa-chevR" /></svg>
            <svg aria-hidden="true"><use href="#aa-file" /></svg>
            <span class="ruta" [title]="a.ruta" [innerHTML]="nombre(a.ruta)"></span>
            @if (a.nuevo) { <small>Nuevo</small> } @else if (a.borrado) { <small class="borrado">Eliminado</small> }
            <span class="mas">+{{ a.mas }}</span><span class="menos">−{{ a.menos }}</span>
          </button>
          @if (abiertos().has($index)) {
            @if (detalles()?.[$index]; as d) {
              @if (d.protegido) {
                <p>Archivo protegido: sus líneas no se guardan.</p>
              } @else if (d.diff) {
                <ag-md tipo="cambios" [texto]="'diff --git a/' + a.ruta + ' b/' + a.ruta + '\\n' + d.diff" />
              }
              @if (d.parcial) { <p>Son demasiadas líneas: no se muestran todas.</p> }
            } @else {
              <p>{{ fallo() ? "No se pudieron leer los cambios." : "Cargando cambios…" }}</p>
            }
          }
        }
      }
      @if (cambios().archivos.length > visibles().length) {
        <button type="button" class="fila" (click)="todos.set(true)">
          Ver {{ cambios().archivos.length - visibles().length }} archivos más
        </button>
      }
    </section>
  `,
  styleUrl: "./cambios.css",
  // Contiene ag-md, que tampoco se encapsula. Todo cuelga de ag-cambios.
  encapsulation: ViewEncapsulation.None,
})
export class CambiosTurno {
  idChat = input.required<string>();
  cambios = input.required<Cambios>();
  /** La última respuesta muestra desplegado su primer archivo. */
  abierto = input(false);
  private api = inject(ARGOS);
  detalles = signal<Detalle[] | null>(null);
  fallo = signal(false);
  todos = signal(false);
  private registro = computed(() => this.cambios().registro);
  abiertos = linkedSignal<number, Set<number>>({
    source: this.registro,
    computation: () =>
      new Set(
        untracked(
          () => this.abierto() && this.cambios().archivos[0]?.mas != null,
        )
          ? [0]
          : [],
      ),
  });
  visibles = computed(() =>
    this.todos() ? this.cambios().archivos : this.cambios().archivos.slice(0, 12),
  );
  titulo = computed(() => {
    const n = this.cambios().archivos.length;
    // El módulo guarda 500 como máximo.
    if (n >= 500) return "500 archivos modificados o más";
    return n === 1 ? "1 archivo modificado" : n + " archivos modificados";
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
  nombre = nombreRuta;
  constructor() {
    effect((limpiar) => {
      const id = this.idChat(),
        registro = this.registro();
      if (!this.abiertos().size || untracked(this.detalles)) return;
      let vigente = true;
      limpiar(() => (vigente = false));
      this.fallo.set(false);
      this.api
        .invocar<Detalle[]>("cambiosTurno", { id, registro })
        .then((d) => vigente && this.detalles.set(d))
        .catch(() => vigente && this.fallo.set(true));
    });
  }
  alternar(i: number) {
    this.abiertos.update((v) => {
      const x = new Set(v);
      if (!x.delete(i)) x.add(i);
      return x;
    });
  }
}
