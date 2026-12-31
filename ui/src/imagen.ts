import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from "@angular/core";
import { ARGOS } from "@argos/ui";

/** Imagen de una conversación: generada por Codex o, con `adjunta`, enviada por la persona. */
@Component({
  selector: "ag-imagen",
  host: { "[class.mini]": "adjunta()" },
  template: `
    @if (src(); as url) {
      <button type="button" (click)="visor.showModal()" [attr.aria-label]="'Ampliar ' + texto().toLowerCase()">
        <img [src]="url" [alt]="texto()" (error)="fallo.set(true)" />
      </button>
      <dialog #visor [attr.aria-label]="texto()" (click)="visor.close()">
        <button type="button" autofocus>Cerrar</button>
        @if (visor.open) { <img [src]="url" [alt]="texto()" /> }
      </dialog>
    }
    @if (fallo()) {
      <small>No se pudo mostrar la imagen.</small>
    } @else if (!src()) {
      <small>Cargando imagen…</small>
    }
  `,
  styles: `
    :host { display:block; margin:10px 0; }
    :host(.mini) { margin:0; }
    button { display:block; cursor:zoom-in; padding:0; color:var(--fg); background:var(--panel); border:1px solid var(--line); border-radius:9px; overflow:hidden; }
    button:focus-visible { outline:2px solid var(--accent); }
    img { display:block; max-width:100%; max-height:48vh; object-fit:contain; }
    :host > button { max-width:100%; }
    :host(.mini) > button img { height:130px; max-width:260px; object-fit:cover; }
    dialog { margin:auto; background:var(--win); border:1px solid var(--line); border-radius:12px; padding:12px; }
    dialog::backdrop { background:#0009; }
    dialog img { max-height:80vh; max-width:88vw; cursor:zoom-out; }
    dialog button { cursor:pointer; margin:0 0 8px auto; padding:5px 10px; font:inherit; }
  `,
})
export class ImagenGenerada {
  idChat = input.required<string>();
  nombre = input.required<string>();
  adjunta = input(false);
  texto = computed(() =>
    this.adjunta() ? "Imagen enviada" : "Imagen generada por Codex",
  );
  src = signal("");
  fallo = signal(false);
  private api = inject(ARGOS);
  constructor() {
    effect((limpiar) => {
      let vigente = true;
      limpiar(() => { vigente = false; });
      this.src.set("");
      this.fallo.set(false);
      this.api.invocar<string>(this.adjunta() ? "imagenAdjunta" : "imagenGenerada", {
        id: this.idChat(), nombre: this.nombre(),
      }).then(url => {
        if (vigente) this.src.set(url);
      }).catch(() => { if (vigente) this.fallo.set(true); });
    });
  }
}
