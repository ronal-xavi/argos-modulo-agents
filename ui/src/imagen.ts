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
        <header>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4 18 5-5 3 3 4-5 4 5" /></svg>
          <strong>{{ texto() }}</strong><small>{{ medida() }}</small>
          <button type="button" autofocus title="Cerrar" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>
        @if (visor.open) {
          <div><img #grande [src]="url" [alt]="texto()" (load)="medida.set(grande.naturalWidth + ' × ' + grande.naturalHeight)" /></div>
        }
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
    /* Como los demás diálogos de Argos: panel, cabecera teñida y fondo atenuado. */
    dialog { margin:auto; padding:0; max-width:94vw; max-height:94vh; overflow:hidden; background:var(--panel); color:var(--fg); border:1px solid var(--line); border-radius:var(--r-xl, 14px); box-shadow:var(--shadow, 0 18px 50px #0006); font:13px/1.5 var(--f-ui); }
    dialog::backdrop { background:#0009; backdrop-filter:blur(4px); }
    header { display:flex; align-items:center; gap:9px; padding:9px 10px 9px 16px; background:var(--tint, var(--panel)); border-bottom:1px solid var(--line); }
    header strong { font-weight:600; }
    header small { color:var(--muted); font-variant-numeric:tabular-nums; }
    svg { flex:none; width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; color:var(--muted); }
    dialog button { display:grid; place-items:center; width:30px; height:30px; margin-left:auto; padding:0; cursor:pointer; background:none; border:0; border-radius:var(--r-sm, 7px); }
    dialog button:hover { background:var(--sel); }
    dialog button:hover svg { color:var(--fg); }
    dialog div { padding:14px; background:var(--win); }
    dialog img { margin:auto; max-height:calc(94vh - 80px); max-width:min(100%, calc(94vw - 30px)); border:1px solid var(--line); border-radius:var(--r-sm, 7px); cursor:zoom-out; }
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
  medida = signal("");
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
