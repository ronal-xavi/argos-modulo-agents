use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use std::os::unix::fs::OpenOptionsExt;

#[derive(Deserialize)]
pub(super) struct Solicitud {
    id: String,
    nombre: String,
}

fn directorio(s: &Chat) -> Option<PathBuf> {
    let hilo = s.hilo.as_deref()?;
    if s.agente != Agente::Codex || !hilo_valido(s.agente, hilo) {
        return None;
    }
    let mut p = PathBuf::from(std::env::var_os("HOME")?).join(".codex");
    for parte in ["generated_images", hilo] {
        p.push(parte);
        if !p.symlink_metadata().ok()?.is_dir() {
            return None;
        }
    }
    Some(p)
}

// Los chats anteriores no registraban el turno. Mostrarlos en una galería
// del hilo evita atribuir las imágenes antiguas al siguiente mensaje.
pub(super) fn descubrir(s: &mut Chat, clave: &str) {
    let Some(dir) = directorio(s).and_then(|p| fs::read_dir(p).ok()) else {
        return;
    };
    let mut nuevas = Vec::new();
    for f in dir.flatten() {
        let Ok(nombre) = f.file_name().into_string() else {
            continue;
        };
        if nombre.ends_with(".png")
            && nombre.len() <= 160
            && nombre
                .trim_end_matches(".png")
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            && f.file_type().is_ok_and(|t| t.is_file())
            && !s.imagenes.values().flatten().any(|n| n == &nombre)
        {
            nuevas.push(nombre);
        }
    }
    if !nuevas.is_empty() {
        nuevas.sort();
        s.imagenes.entry(clave.into()).or_default().extend(nuevas);
    }
}

pub(super) fn obtener(c: &Contexto, t: Solicitud) -> Result<String, Error> {
    let mut s = leer(&archivo(&carpeta(c)?, &t.id)?)?;
    s.imagenes.clear();
    descubrir(&mut s, "galeria");
    if !s.imagenes.values().flatten().any(|n| n == &t.nombre) {
        return Err(error("Imagen no disponible en esta conversación"));
    }
    let dir = directorio(&s).ok_or_else(|| error("Hilo no disponible"))?;
    let mut datos = Vec::new();
    const MAX: u64 = 12 * 1024 * 1024;
    fs::File::options()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(dir.join(t.nombre))
        .map_err(error)?
        .take(MAX + 1)
        .read_to_end(&mut datos)
        .map_err(error)?;
    if datos.len() as u64 > MAX || !datos.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(error("PNG inválido o mayor de 12 MiB"));
    }
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(datos)))
}
