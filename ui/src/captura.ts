/** La API rechaza imágenes mayores en mensajes con muchas. */
const LADO = 2000;
const PESO = 3_500_000;
/** Tamaño conjunto que acepta un mensaje, ya codificado. */
export const TOTAL = 24_000_000;

/** Lee una imagen PNG o JPEG y la reduce si es demasiado grande para el proveedor. */
export async function prepararCaptura(archivo: File) {
  const mapa = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO / Math.max(mapa.width, mapa.height));
  let salida: Blob = archivo;
  if (escala < 1 || archivo.size > PESO) {
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(mapa.width * escala));
    lienzo.height = Math.max(1, Math.round(mapa.height * escala));
    const ctx = lienzo.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
    salida = await exportar(lienzo, archivo.type);
    if (salida.size > PESO) {
      // JPEG no tiene transparencia: sin fondo saldría negra.
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      salida = await exportar(lienzo, "image/jpeg");
    }
  }
  mapa.close();
  return leer(salida);
}
function exportar(lienzo: HTMLCanvasElement, tipo: string) {
  return new Promise<Blob>((bien, mal) =>
    lienzo.toBlob((b) => (b ? bien(b) : mal(Error("Sin imagen"))), tipo, 0.88),
  );
}
function leer(b: Blob) {
  return new Promise<string>((bien, mal) => {
    const lector = new FileReader();
    lector.onload = () => bien(String(lector.result));
    lector.onerror = () => mal(lector.error);
    lector.readAsDataURL(b);
  });
}
