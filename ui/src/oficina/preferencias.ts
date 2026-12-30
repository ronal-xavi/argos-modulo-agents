/** Lo que la Oficina recuerda en este equipo. */
export interface Preferencias {
  abierta?: boolean;
  tema?: string;
  paseos?: boolean;
  /** Traje elegido a mano por conversación. */
  trajes?: Record<string, string>;
  /** Ancho de los paneles laterales; 0 es oculto. */
  anchos?: { equipo?: number; lado?: number };
}
const CLAVE = "argos.agents.oficina";

export function leerPreferencias(): Preferencias {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) || "{}") ?? {};
  } catch {
    return {};
  }
}
export function guardarPreferencias(cambios: Preferencias) {
  try {
    localStorage.setItem(
      CLAVE,
      JSON.stringify({ ...leerPreferencias(), ...cambios }),
    );
  } catch {}
}
