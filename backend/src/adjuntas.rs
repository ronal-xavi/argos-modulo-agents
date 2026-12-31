//! Imágenes que la persona envía. Se guardan junto a la conversación para volver a mostrarlas.
use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};

/// La API admite 32 MB por petición: se deja margen para el texto y el historial.
const MAX_TOTAL: usize = 24_000_000;

#[derive(Deserialize)]
pub(super) struct Solicitud {
    id: String,
    nombre: String,
}

pub(super) fn carpeta_de(chat: &Path) -> PathBuf {
    chat.with_extension("adjuntos")
}

pub(super) fn validar(datos: Vec<String>) -> Result<Vec<Imagen>, Error> {
    if datos.iter().map(String::len).sum::<usize>() > MAX_TOTAL {
        return Err(error(
            "Las imágenes suman demasiado para un solo mensaje. Envía algunas en el siguiente.",
        ));
    }
    datos.into_iter().map(imagen).collect()
}

/// `indice` es la posición del mensaje y no se repite: las conversaciones solo crecen.
pub(super) fn guardar(
    chat: &Path,
    indice: usize,
    imagenes: &[Imagen],
) -> Result<Vec<String>, Error> {
    let dir = carpeta_de(chat);
    fs::create_dir_all(&dir).map_err(error)?;
    let mut nombres = vec![];
    for (i, img) in imagenes.iter().enumerate() {
        let ext = if img.mime == "image/png" {
            "png"
        } else {
            "jpg"
        };
        let nombre = format!("{indice}-{i}.{ext}");
        fs::write(dir.join(&nombre), &img.bytes).map_err(error)?;
        nombres.push(nombre)
    }
    Ok(nombres)
}

pub(super) fn borrar(chat: &Path) -> Result<(), Error> {
    match fs::remove_dir_all(carpeta_de(chat)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(error(e)),
        _ => Ok(()),
    }
}

/// Al completar una copia, los mensajes cambian de posición y sus imágenes y archivos van con ellos.
pub(super) fn mover(s: &mut Chat, posiciones: &[usize]) {
    s.adjuntas = reubicar(std::mem::take(&mut s.adjuntas), posiciones);
    s.cambios = reubicar(std::mem::take(&mut s.cambios), posiciones);
}
fn reubicar<T>(mapa: HashMap<String, T>, posiciones: &[usize]) -> HashMap<String, T> {
    mapa.into_iter()
        .map(|(clave, valor)| {
            let nueva = clave
                .parse::<usize>()
                .ok()
                .and_then(|i| posiciones.get(i))
                .map_or(clave, usize::to_string);
            (nueva, valor)
        })
        .collect()
}

pub(super) fn obtener(c: &Contexto, t: Solicitud) -> Result<String, Error> {
    let path = archivo(&carpeta(c)?, &t.id)?;
    // Solo se sirven los nombres que anotó Agents, nunca una ruta recibida.
    if t.nombre.contains(['/', '\\'])
        || !leer(&path)?
            .adjuntas
            .values()
            .flatten()
            .any(|n| n == &t.nombre)
    {
        return Err(error("Imagen no disponible en esta conversación"));
    }
    let bytes = fs::read(carpeta_de(&path).join(&t.nombre)).map_err(error)?;
    let mime = if t.nombre.ends_with(".png") {
        "image/png"
    } else {
        "image/jpeg"
    };
    Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}
