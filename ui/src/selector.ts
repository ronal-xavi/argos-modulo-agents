import { Component, ElementRef, computed, inject, input, output, signal } from "@angular/core";

export interface Opcion {
  valor: string;
  texto: string;
}

/** Desplegable con el aspecto del selector de Argos Core, en vez del `<select>` del sistema. */
@Component({
  selector: "ag-selector",
  host: {
    "(document:pointerdown)": "fuera($event)",
    "(focusout)": "salir($event)",
    "(keydown)": "teclas($event)",
  },
  template: `
    <button type="button" class="disparador" aria-haspopup="listbox" [attr.aria-expanded]="abierto()"
      [attr.aria-label]="etiqueta() + ': ' + elegida()?.texto" (click)="abierto() ? cerrar() : abrir()">
      <span>{{ elegida()?.texto }}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    @if (abierto()) {
      <div class="pop" role="listbox" [attr.aria-label]="etiqueta()">
        @for (o of opciones(); track o.valor) {
          <button type="button" role="option" tabindex="-1" [attr.aria-selected]="o.valor === valor()" (click)="elegir(o)"
            (pointermove)="enfocar($any($event.currentTarget))">
            <span>{{ o.texto }}</span>
            @if (o.valor === valor()) {
              <svg class="ck" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            }
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host { position:relative; display:block; min-width:0; }
    button { display:flex; align-items:center; gap:9px; width:100%; margin:0; color:var(--fg); font:13px/1.4 var(--f-ui); text-align:left; cursor:pointer; }
    span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    svg { flex:none; width:14px; height:14px; margin-left:auto; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; color:var(--muted); }
    .disparador { min-height:30px; padding:4px 8px 4px 10px; background:var(--win); border:1px solid var(--line); border-radius:var(--r-md, 8px); }
    .disparador:hover { background:var(--raised, var(--sel)); }
    .disparador:focus-visible { outline:2px solid var(--accent); outline-offset:1px; }
    .pop { position:absolute; top:calc(100% + 4px); left:0; z-index:5; display:grid; gap:2px; box-sizing:border-box; min-width:max(100%, 205px); padding:6px; background:var(--win); border:1px solid var(--line); border-radius:var(--r-xl, 12px); box-shadow:var(--shadow-float, 0 14px 36px #0003); }
    .pop button { padding:6px 8px; background:none; border:0; border-radius:var(--r-md, 8px); }
    .pop button:focus { background:var(--sel); outline:none; }
    .ck { color:var(--accent); }
  `,
})
export class Selector {
  opciones = input.required<Opcion[]>();
  valor = input.required<string>();
  etiqueta = input("");
  elegido = output<string>();
  abierto = signal(false);
  elegida = computed(() => this.opciones().find((o) => o.valor === this.valor()));
  private el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  abrir() {
    this.abierto.set(true);
    // La lista aparece en el siguiente repintado.
    setTimeout(() => this.enfocar(this.el.querySelector('[aria-selected="true"]')));
  }
  cerrar() {
    if (!this.abierto()) return;
    this.enfocar(this.el.querySelector(".disparador"));
    this.abierto.set(false);
  }
  elegir(o: Opcion) {
    this.cerrar();
    if (o.valor !== this.valor()) this.elegido.emit(o.valor);
  }
  enfocar(b: HTMLElement | null) {
    b?.focus({ preventScroll: true });
  }
  fuera(e: Event) {
    if (!this.el.contains(e.target as Node)) this.abierto.set(false);
  }
  salir(e: FocusEvent) {
    if (e.relatedTarget && !this.el.contains(e.relatedTarget as Node)) this.abierto.set(false);
  }
  teclas(e: KeyboardEvent) {
    if (!this.abierto()) return;
    const paso = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (paso) {
      e.preventDefault();
      const lista = [...this.el.querySelectorAll<HTMLElement>("[role=option]")];
      const i = lista.indexOf(document.activeElement as HTMLElement);
      this.enfocar(lista[(i + paso + lista.length) % lista.length]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.cerrar();
    }
  }
}
