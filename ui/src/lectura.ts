import { DestroyRef, Directive, ElementRef, afterRenderEffect, inject, input } from "@angular/core";

/** Más cerca que esto cuenta como estar leyendo el final. */
const CERCA = 120;
/** Dónde se quedó leyendo cada conversación. Sin anotar, se abre por el final. */
const sitios = new Map<string, number>();

/**
 * Abre cada conversación por su último mensaje y la mantiene ahí mientras termina de cargar
 * (imágenes, letra) o hasta que se vea por primera vez. En cuanto la persona la mueve, manda ella.
 */
@Directive({
  selector: "[agLectura]",
  host: {
    "(scroll)": "anotar()",
    "(wheel)": "soltar()",
    "(pointerdown)": "soltar()",
    "(keydown)": "soltar()",
    "(ag-final)": "alFinal()",
  },
})
export class Lectura {
  id = input.required<string>({ alias: "agLectura" });
  private el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private sigue = true;
  /** Última posición puesta aquí: si aparece más arriba, la movió la persona. */
  private puesto = 0;

  constructor() {
    afterRenderEffect(() => {
      const sitio = sitios.get(this.id());
      this.puesto = 0;
      this.sigue = sitio === undefined;
      if (sitio === undefined) this.pegar();
      else this.el.scrollTop = sitio;
    });
    const observador = new ResizeObserver(() => this.pegar());
    observador.observe(this.el);
    afterRenderEffect(() => {
      if (this.el.firstElementChild) observador.observe(this.el.firstElementChild);
    });
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }
  soltar() {
    this.sigue = false;
  }
  alFinal() {
    sitios.delete(this.id());
    this.puesto = 0;
    this.sigue = true;
    this.pegar();
  }
  private lejos() {
    const { scrollHeight, scrollTop, clientHeight } = this.el;
    return scrollHeight - scrollTop - clientHeight >= CERCA;
  }
  private pegar() {
    // Con el módulo apartado no mide nada: se coloca al volver a verse.
    if (!this.el.clientHeight) {
      this.puesto = 0;
      return;
    }
    if (this.el.scrollTop < this.puesto - 2 && this.lejos()) this.sigue = false;
    if (!this.sigue) return;
    this.el.scrollTop = this.el.scrollHeight;
    this.puesto = this.el.scrollTop;
  }
  anotar() {
    if (!this.el.clientHeight) return;
    if (!this.lejos()) sitios.delete(this.id());
    else if (!this.sigue || this.el.scrollTop < this.puesto - 2) {
      this.sigue = false;
      sitios.set(this.id(), this.el.scrollTop);
    }
  }
}
