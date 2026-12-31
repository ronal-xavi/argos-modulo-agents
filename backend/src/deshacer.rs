//! Deja los archivos como estaban antes de una respuesta, y al revés. Solo toca los que siguen
//! exactamente como ella los dejó: el trabajo posterior no se pisa nunca.
use super::*;
use std::os::unix::fs::PermissionsExt;

#[derive(Deserialize)]
pub(super) struct Solicitud {
    id: String,
    registro: usize,
    #[serde(default)]
    rehacer: bool,
}
#[derive(Serialize)]
struct Omitido {
    ruta: String,
    motivo: String,
}
/// Contenido a cada lado de la operación. `None` es que el archivo no existe.
#[derive(Clone, Deserialize, Serialize)]
struct Copia {
    /// Como lo dejó la respuesta.
    con: Option<String>,
    /// Como estaba antes de ella.
    sin: Option<String>,
    permisos: Option<u32>,
}
type Copias = HashMap<String, Copia>;

const CAMBIO: &str = "Cambió después de esta respuesta";

struct Tramo<'a> {
    inicio: usize,
    lineas: Vec<&'a str>,
}
fn tramos(diff: &str) -> Option<Vec<Tramo<'_>>> {
    let mut lista: Vec<Tramo> = vec![];
    // Con split y no con lines(), que se comería los finales de línea de Windows.
    for l in diff.strip_suffix('\n').unwrap_or(diff).split('\n') {
        if l.starts_with("@@ ") {
            let nuevo = l.split(' ').nth(2)?.strip_prefix('+')?;
            let (inicio, n) = nuevo.split_once(',').unwrap_or((nuevo, "1"));
            let inicio: usize = inicio.parse().ok()?;
            // Con cero líneas, la cabecera indica la anterior al hueco.
            lista.push(Tramo {
                inicio: if n == "0" { inicio } else { inicio.checked_sub(1)? },
                lineas: vec![],
            });
        } else {
            lista.last_mut()?.lineas.push(l);
        }
    }
    Some(lista)
}

/// Quita del texto lo que añadió el diff y repone lo que quitó. `None` si no encaja a la letra.
fn revertir(texto: &str, diff: &str) -> Option<String> {
    // Un carácter ilegible se perdió al guardar el diff: no se puede reponer.
    if diff.contains('\u{FFFD}') {
        return None;
    }
    let mut final_nl = texto.is_empty() || texto.ends_with('\n');
    let mut lineas: Vec<String> = if texto.is_empty() {
        vec![]
    } else {
        texto
            .strip_suffix('\n')
            .unwrap_or(texto)
            .split('\n')
            .map(str::to_owned)
            .collect()
    };
    let windows = !lineas.is_empty() && lineas.iter().all(|l| l.ends_with('\r'));
    let limpia = |l: &str| l.strip_suffix('\r').unwrap_or(l).to_owned();
    // Del último al primero: así valen las posiciones, también si fueron ediciones sucesivas.
    for t in tramos(diff)?.iter().rev() {
        let (mut antes, mut ahora) = (vec![], vec![]);
        let (mut antes_sin_nl, mut ahora_sin_nl) = (false, false);
        let mut previa = ' ';
        for l in &t.lineas {
            let signo = l.chars().next().unwrap_or(' ');
            let resto = l.get(1..).unwrap_or("");
            match signo {
                '-' => antes.push(resto),
                '+' => ahora.push(resto),
                ' ' => {
                    antes.push(resto);
                    ahora.push(resto)
                }
                '\\' => {
                    antes_sin_nl |= previa != '+';
                    ahora_sin_nl |= previa != '-';
                }
                _ => return None,
            }
            previa = signo;
        }
        let fin = t.inicio.checked_add(ahora.len())?;
        let actuales = lineas.get(t.inicio..fin)?;
        if actuales
            .iter()
            .zip(&ahora)
            .any(|(a, b)| limpia(a) != limpia(b))
        {
            return None;
        }
        if antes_sin_nl || ahora_sin_nl {
            if fin != lineas.len() || (fin > 0 && final_nl == ahora_sin_nl) {
                return None;
            }
            final_nl = !antes_sin_nl;
        }
        // Lo que no cambió conserva su final de línea.
        let mut iguales = lineas[t.inicio..fin].iter().cloned();
        let mut repuestas = vec![];
        for l in &t.lineas {
            match l.chars().next().unwrap_or(' ') {
                '-' => {
                    let l = &l[1..];
                    repuestas.push(if windows && !l.ends_with('\r') {
                        format!("{l}\r")
                    } else {
                        l.to_owned()
                    })
                }
                '+' => {
                    iguales.next();
                }
                ' ' => repuestas.extend(iguales.next()),
                _ => {}
            }
        }
        lineas.splice(t.inicio..fin, repuestas);
    }
    let mut salida = lineas.join("\n");
    if final_nl && !lineas.is_empty() {
        salida.push('\n')
    }
    Some(salida)
}

/// Ruta real del archivo, solo si está dentro del workspace y no es un enlace ni un secreto.
fn ubicar(ws: &Path, dir: &Path, ruta: &str) -> Result<PathBuf, String> {
    let p = dir.join(ruta);
    let raro = p.components().any(|c| {
        matches!(c, std::path::Component::ParentDir)
            || c.as_os_str().eq_ignore_ascii_case(".git")
    });
    if raro || ruta.split('/').any(argos_sidecar::protegidos::es_protegido) {
        return Err("Archivo protegido".into());
    }
    let nombre = p.file_name().ok_or("Ruta inválida")?;
    // La carpeta pudo desaparecer con el archivo: se comprueba la más cercana que exista.
    let padre = p.parent().ok_or("Ruta inválida")?;
    let existe = padre
        .ancestors()
        .find(|a| a.exists())
        .ok_or("Ruta inválida")?;
    let real = existe.canonicalize().map_err(|e| e.to_string())?;
    if !real.starts_with(ws) {
        return Err("Está fuera del workspace".into());
    }
    let resto = padre.strip_prefix(existe).map_err(|e| e.to_string())?;
    Ok(real.join(resto).join(nombre))
}
/// Contenido y permisos, o `None` si no existe.
fn abrir(p: &Path) -> Result<Option<(String, u32)>, String> {
    let m = match fs::symlink_metadata(p) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        r => r.map_err(|e| e.to_string())?,
    };
    if !m.is_file() {
        return Err("No es un archivo normal".into());
    }
    let datos = fs::read(p).map_err(|e| e.to_string())?;
    let texto = String::from_utf8(datos).map_err(|_| "No es un archivo de texto")?;
    Ok(Some((texto, m.permissions().mode())))
}
fn escribir(p: &Path, texto: Option<&str>, permisos: Option<u32>) -> io::Result<()> {
    let Some(texto) = texto else {
        return fs::remove_file(p);
    };
    let carpeta = p.parent().unwrap_or(p);
    fs::create_dir_all(carpeta)?;
    // Se sustituye de una vez: a medias, el archivo quedaría roto.
    let mut f = NamedTempFile::new_in(carpeta)?;
    f.write_all(texto.as_bytes())?;
    fs::set_permissions(
        f.path(),
        fs::Permissions::from_mode(permisos.unwrap_or(0o644)),
    )?;
    f.persist(p)?;
    Ok(())
}

fn preparar(p: &Path, r: &cambios::Resumen, d: &cambios::Detalle) -> Result<Copia, String> {
    if d.protegido {
        return Err("Archivo protegido".into());
    }
    if d.parcial {
        return Err("Tuvo demasiados cambios para guardarlos todos".into());
    }
    if d.diff.is_empty() {
        return Err("No se guardaron sus líneas".into());
    }
    let actual = abrir(p)?;
    if r.borrado != actual.is_none() {
        return Err(CAMBIO.into());
    }
    let (texto, permisos) = actual.map_or((None, None), |(t, m)| (Some(t), Some(m)));
    let previo = revertir(texto.as_deref().unwrap_or(""), &d.diff).ok_or(CAMBIO)?;
    if r.nuevo && !previo.is_empty() {
        return Err(CAMBIO.into());
    }
    let sin = (!r.nuevo).then_some(previo);
    if sin == texto {
        return Err("Solo cambiaron sus finales de línea".into());
    }
    Ok(Copia {
        con: texto,
        sin,
        permisos,
    })
}

pub(super) fn deshacer(c: &Contexto, t: Solicitud) -> Result<Value, Error> {
    c.exigir("workspace.write")?;
    let path = archivo(&carpeta(c)?, &t.id)?;
    let raiz = &c.exigir_workspace()?.ruta;
    let ws = raiz.canonicalize().map_err(error)?;
    // Mientras dura, no puede empezar otro turno de esta conversación.
    let trabajos = ACTIVOS.lock().unwrap();
    if trabajos.contains_key(&path) {
        return Err(error("Espera a que termine la respuesta en curso"));
    }
    let mut chat = leer(&path)?;
    let dir = herramientas::directorio(raiz, &chat.opciones.sub)?;
    let detalles = cambios::detalles(&path, t.registro)?;
    let guardadas = adjuntas::carpeta_de(&path).join(format!("deshechos-{}.json", t.registro));
    let mut copias: Copias = fs::read(&guardadas)
        .ok()
        .and_then(|d| serde_json::from_slice(&d).ok())
        .unwrap_or_default();
    let turno = chat
        .cambios
        .values_mut()
        .find(|x| x.registro == t.registro)
        .ok_or_else(|| error("Cambios no disponibles en esta conversación"))?;

    let mut omitidos = vec![];
    let mut listos = vec![];
    for (i, (r, d)) in turno.archivos.iter().zip(&detalles).enumerate() {
        if r.deshecho != t.rehacer {
            continue;
        }
        let copia = ubicar(&ws, &dir, &r.ruta).and_then(|p| {
            if !t.rehacer {
                return Ok((preparar(&p, r, d)?, p));
            }
            let copia = copias
                .get(&r.ruta)
                .cloned()
                .ok_or("No se guardó su contenido")?;
            if abrir(&p)?.map(|(t, _)| t) != copia.sin {
                return Err("Cambió después de deshacerlo".into());
            }
            Ok((copia, p))
        });
        match copia {
            Ok((copia, p)) => listos.push((i, p, copia)),
            Err(motivo) => omitidos.push(Omitido {
                ruta: r.ruta.clone(),
                motivo,
            }),
        }
    }
    // La copia va primero: si algo falla después, el contenido no se pierde.
    if !t.rehacer && !listos.is_empty() {
        for (i, _, copia) in &listos {
            copias.insert(turno.archivos[*i].ruta.clone(), copia.clone());
        }
        let mut f = NamedTempFile::new_in(adjuntas::carpeta_de(&path)).map_err(error)?;
        serde_json::to_writer(&mut f, &copias).map_err(error)?;
        f.persist(&guardadas).map_err(error)?;
    }
    let mut hechos = vec![];
    for (i, p, copia) in listos {
        let destino = if t.rehacer { &copia.con } else { &copia.sin };
        match escribir(&p, destino.as_deref(), copia.permisos) {
            Ok(()) => {
                turno.archivos[i].deshecho = !t.rehacer;
                hechos.push((p, copia))
            }
            Err(e) => omitidos.push(Omitido {
                ruta: turno.archivos[i].ruta.clone(),
                motivo: e.to_string(),
            }),
        }
    }
    if !hechos.is_empty()
        && let Err(e) = guardar_sin_fecha(&path, &chat)
    {
        // Sin anotarlo, la tarjeta diría lo contrario de lo que hay en el disco.
        for (p, copia) in hechos {
            let origen = if t.rehacer { &copia.sin } else { &copia.con };
            let _ = escribir(&p, origen.as_deref(), copia.permisos);
        }
        return Err(e);
    }
    Ok(json!({"hechos": hechos.len(), "omitidos": omitidos}))
}

#[cfg(test)]
mod pruebas {
    use super::revertir;

    #[test]
    fn revierte_a_la_letra() {
        let d = "@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n@@ -9,1 +9,2 @@\n i\n+j\n";
        let ahora = "a\nB\nc\nd\ne\nf\ng\nh\ni\nj\n";
        assert_eq!(revertir(ahora, d).unwrap(), "a\nb\nc\nd\ne\nf\ng\nh\ni\n");
        assert!(revertir("x\na\nB\nc\n", d).is_none());
        // Ediciones sucesivas: la segunda, más arriba que la primera.
        let d = "@@ -3,1 +3,1 @@\n-c\n+C\n@@ -1,1 +1,2 @@\n a\n+nueva\n";
        assert_eq!(revertir("a\nnueva\nb\nC\n", d).unwrap(), "a\nb\nc\n");
        // Líneas quitadas sin contexto.
        assert_eq!(revertir("a\nc\n", "@@ -2,1 +1,0 @@\n-b\n").unwrap(), "a\nb\nc\n");
    }
    #[test]
    fn respeta_los_finales() {
        let d = "@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n";
        assert_eq!(revertir("a\n", d).unwrap(), "a");
        assert!(revertir("a", d).is_none());
        let d = "@@ -1,2 +1,2 @@\n a\n-b\n+B\n\\ No newline at end of file\n";
        assert_eq!(revertir("a\nB", d).unwrap(), "a\nb\n");
        // Windows, con el diff que los trae y con el que no.
        assert_eq!(revertir("a\r\nB\r\n", "@@ -1,2 +1,2 @@\n a\r\n-b\r\n+B\r\n").unwrap(), "a\r\nb\r\n");
        assert_eq!(revertir("a\r\nB\r\n", "@@ -1,2 +1,2 @@\n a\n-b\n+B\n").unwrap(), "a\r\nb\r\n");
        // Un archivo nuevo queda en nada; uno borrado, entero.
        assert_eq!(revertir("a\nb\n", "@@ -0,0 +1,2 @@\n+a\n+b\n").unwrap(), "");
        assert_eq!(revertir("", "@@ -1,2 +0,0 @@\n-a\n-b\n").unwrap(), "a\nb\n");
        assert!(revertir("\u{FFFD}\n", "@@ -1 +1 @@\n-a\n+\u{FFFD}\n").is_none());
    }
}
