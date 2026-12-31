/**
 * Core quita el elemento del módulo al ir a otro y crea uno nuevo al volver. Para no perder
 * borradores, cola, permisos pendientes ni el turno en curso, <argos-agents> es solo un marco:
 * la vista real se aparta, oculta y viva, y el siguiente marco la recupera.
 */
const CERCA_DEL_FINAL = 120;

export function definirMarco(marco: string, interior: string) {
  if (customElements.get(marco)) return;
  let vista: (HTMLElement & { argos?: unknown }) | null = null;
  /** Mover un elemento pone a cero su desplazamiento: se anota mientras se ve. */
  let posiciones = new Map<Element, { top: number; left: number; final: boolean }>();
  const anotar = (e: Event) => {
    const el = e.target;
    if (!(el instanceof Element) || !el.clientHeight) return;
    posiciones.set(el, {
      top: el.scrollTop,
      left: el.scrollLeft,
      final: el.scrollHeight - el.scrollTop - el.clientHeight < CERCA_DEL_FINAL,
    });
  };
  const recolocar = () => {
    for (const [el, p] of posiciones) {
      if (!el.isConnected) {
        posiciones.delete(el);
        continue;
      }
      // Quien leía el final de una conversación ve lo que llegó mientras tanto.
      el.scrollTop = p.final && el.matches(".stream") ? el.scrollHeight : p.top;
      el.scrollLeft = p.left;
    }
  };

  class Marco extends HTMLElement {
    argos?: unknown;
    connectedCallback() {
      this.style.display = "block";
      this.style.height = "100%";
      const vuelve = !!vista?.isConnected;
      if (!vuelve) {
        posiciones = new Map();
        vista = document.createElement(interior);
        vista.argos = this.argos;
        vista.addEventListener("scroll", anotar, true);
      }
      this.append(vista!);
      if (vuelve) recolocar();
    }
    disconnectedCallback() {
      if (!vista || vista.parentElement !== this) return;
      // En el mismo paso: Angular destruye la vista si pasa 10 ms fuera del documento.
      let reserva = document.getElementById(interior + "-reserva");
      if (!reserva) {
        reserva = document.createElement("div");
        reserva.id = interior + "-reserva";
        reserva.style.display = "none";
        document.body.append(reserva);
      }
      reserva.append(vista);
    }
  }
  customElements.define(marco, Marco);
}
