import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";

/** Selector con la identidad de Argos: el del Core no se comparte con los módulos. */
@Component({
  selector: "ag-selector",
  host: {
    "(document:pointerdown)": "fuera($event)",
    "(keydown)": "teclado($event)",
    "(focusout)": "salir($event)",
  },
  template: `
    <button
      #boton
      type="button"
      class="disparador"
      aria-haspopup="listbox"
      [attr.aria-expanded]="abierto()"
      [attr.aria-label]="etiqueta() + ': ' + actual()"
      (click)="abierto() ? cerrar() : abrir()"
    >
      <span>{{ actual() }}</span><svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m7 10 5 5 5-5" />
      </svg>
    </button>
    @if (abierto()) {
      <div
        #lista
        class="lista"
        role="listbox"
        tabindex="-1"
        [attr.aria-label]="etiqueta()"
        [attr.aria-activedescendant]="'ag-opcion-' + indice()"
      >
        @for (o of opciones(); track o[0]; let i = $index) {
          <div
            role="option"
            [id]="'ag-opcion-' + i"
            [class.on]="i === indice()"
            [attr.aria-selected]="o[0] === valor()"
            (pointermove)="indice.set(i)"
            (click)="elegir(i)"
          >
            <span>{{ o[1] }}</span>
            @if (o[0] === valor()) {
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12 5 5 9-10" />
              </svg>
            }
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
    }
    .disparador {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 136px;
      height: 28px;
      padding: 0 8px 0 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-md, 7px);
      background: var(--win);
      color: var(--fg);
      font: inherit;
      cursor: pointer;
    }
    .disparador:hover,
    .disparador[aria-expanded="true"] {
      background: var(--raised, var(--sel));
      color: var(--fg);
    }
    svg {
      flex: none;
      width: 14px;
      height: 14px;
      fill: none;
      stroke: var(--muted);
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .lista {
      position: absolute;
      top: calc(100% + 4px);
      right: 0;
      z-index: 10;
      display: grid;
      gap: 2px;
      width: 190px;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-xl, 12px);
      background: var(--win);
      box-shadow: var(--shadow-float, 0 14px 36px #0005);
      color: var(--fg);
      font-size: 13px;
      outline: none;
    }
    .lista:focus-visible {
      outline: none;
    }
    [role="option"] {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 8px;
      border-radius: var(--r-md, 7px);
      cursor: pointer;
    }
    [role="option"].on {
      background: var(--sel);
    }
    [role="option"] svg {
      stroke: var(--accent);
      stroke-width: 2.2;
    }
  `,
})
export class Selector {
  /** Cada opción es [valor, nombre]. */
  readonly opciones = input.required<string[][]>();
  readonly valor = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly elegido = output<string>();
  readonly abierto = signal(false);
  readonly indice = signal(0);
  readonly actual = computed(
    () => this.opciones().find((o) => o[0] === this.valor())?.[1] ?? "",
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly boton =
    viewChild.required<ElementRef<HTMLButtonElement>>("boton");
  private readonly lista = viewChild<ElementRef<HTMLElement>>("lista");

  abrir() {
    this.indice.set(
      Math.max(
        0,
        this.opciones().findIndex((o) => o[0] === this.valor()),
      ),
    );
    this.abierto.set(true);
    setTimeout(() => this.lista()?.nativeElement.focus());
  }
  cerrar() {
    if (!this.abierto()) return;
    this.abierto.set(false);
    this.boton().nativeElement.focus();
  }
  elegir(i: number) {
    this.cerrar();
    this.elegido.emit(this.opciones()[i][0]);
  }
  fuera(ev: Event) {
    // composedPath: el módulo puede vivir dentro de un shadow root.
    if (!ev.composedPath().includes(this.host.nativeElement))
      this.abierto.set(false);
  }
  salir(ev: FocusEvent) {
    const a = ev.relatedTarget as Node | null;
    if (a && !this.host.nativeElement.contains(a)) this.abierto.set(false);
  }
  teclado(ev: KeyboardEvent) {
    const paso = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (!this.abierto()) {
      if (!paso) return;
      this.abrir();
    } else if (paso) {
      const n = this.opciones().length;
      this.indice.update((i) => (i + paso + n) % n);
    } else if (ev.key === "Enter" || ev.key === " ") this.elegir(this.indice());
    else if (ev.key === "Escape") this.cerrar();
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  }
}
