use argos_sidecar::{Contexto, Error, Modulo};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        Arc, LazyLock, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use tempfile::NamedTempFile;

type Trabajos = HashMap<PathBuf, Arc<AtomicBool>>;
static ACTIVOS: LazyLock<Mutex<Trabajos>> = LazyLock::new(Default::default);
fn error(m: impl ToString) -> Error {
    Error::new("agents", m.to_string())
}
#[derive(Deserialize, Serialize, Clone, Copy, PartialEq)]
enum Agente {
    Codex,
    Claude,
}
#[derive(Deserialize, Serialize)]
struct Chat {
    id: String,
    padre: Option<String>,
    agente: Agente,
    modelo: String,
    hilo: Option<String>,
    mensajes: Vec<String>,
    fallo: Option<String>,
    #[serde(default)]
    ocupado: bool,
}
#[derive(Deserialize)]
struct Turno {
    id: String,
    padre: Option<String>,
    agente: Agente,
    modelo: String,
    texto: String,
    workspace: String,
}
#[derive(Deserialize)]
struct Id {
    id: String,
}
fn archivo(dir: &Path, id: &str) -> Result<PathBuf, Error> {
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err(error("Identificador inválido"));
    }
    Ok(dir.join(format!("{id}.json")))
}
fn carpeta(c: &Contexto) -> Result<PathBuf, Error> {
    c.exigir("workspace.read")?;
    let ws = c.exigir_workspace()?;
    let clave = ws
        .id
        .as_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    let dir = c.datos().join(format!("ws-{clave}"));
    fs::create_dir_all(&dir).map_err(error)?;
    Ok(dir)
}
fn leer(p: &Path) -> Result<Chat, Error> {
    serde_json::from_reader(fs::File::open(p).map_err(error)?).map_err(error)
}
fn guardar(p: &Path, s: &Chat) -> Result<(), Error> {
    let mut f = NamedTempFile::new_in(p.parent().unwrap()).map_err(error)?;
    serde_json::to_writer(&mut f, s).map_err(error)?;
    f.persist(p).map_err(error)?;
    Ok(())
}
fn listar(c: &Contexto, _: Value) -> Result<Vec<Chat>, Error> {
    let dir = carpeta(c)?;
    let trabajos = ACTIVOS.lock().unwrap();
    let mut lista = vec![];
    for entry in fs::read_dir(dir).map_err(error)? {
        let p = entry.map_err(error)?.path();
        if p.extension().is_some_and(|x| x == "json") {
            let mut s = leer(&p)?;
            if s.ocupado && !trabajos.contains_key(&p) {
                s.ocupado = false;
                s.fallo = Some("La ejecución se interrumpió.".into())
            }
            lista.push(s)
        }
    }
    Ok(lista)
}
fn respuesta(agente: Agente, datos: &str) -> Result<(String, String), String> {
    let mut hilo = String::new();
    let mut texto = vec![];
    match agente {
        Agente::Codex => {
            for linea in datos.lines() {
                let Ok(v) = serde_json::from_str::<Value>(linea) else {
                    continue;
                };
                if v["type"] == "thread.started" {
                    hilo = v["thread_id"].as_str().unwrap_or_default().into()
                }
                if v["type"] == "item.completed" && v["item"]["type"] == "agent_message" {
                    if let Some(t) = v["item"]["text"].as_str() {
                        texto.push(t.to_string())
                    }
                }
                if v["type"] == "turn.failed" {
                    return Err("Codex no completó el turno. Comprueba tu sesión y cuota.".into());
                }
            }
        }
        Agente::Claude => {
            let v: Value =
                serde_json::from_str(datos).map_err(|_| "Respuesta inválida de Claude")?;
            if v["is_error"] == true {
                return Err("Claude rechazó la solicitud. Comprueba tu sesión y cuota.".into());
            }
            hilo = v["session_id"].as_str().unwrap_or_default().into();
            if let Some(t) = v["result"].as_str() {
                texto.push(t.into())
            }
        }
    }
    let texto = texto.join("\n\n");
    if texto.trim().is_empty() || archivo(Path::new("."), &hilo).is_err() {
        return Err("Respuesta incompleta del proveedor.".into());
    }
    Ok((hilo, texto))
}
fn ejecutar(s: &Chat, ruta: &Path, cancelar: &AtomicBool) -> Result<(String, String), String> {
    let mut cmd = match s.agente {
        Agente::Codex => {
            let mut cmd = Command::new("codex");
            cmd.args([
                "exec",
                "--json",
                "--skip-git-repo-check",
                "--sandbox",
                "read-only",
                "--ignore-user-config",
            ]);
            cmd
        }
        Agente::Claude => {
            let mut cmd = Command::new("claude");
            cmd.args([
                "-p",
                "--output-format",
                "json",
                "--permission-mode",
                "dontAsk",
                "--tools",
                "Read,Grep,Glob",
                "--allowedTools",
                "Read,Grep,Glob",
                "--strict-mcp-config",
                "--disable-slash-commands",
            ]);
            cmd
        }
    };
    if !s.modelo.is_empty() {
        cmd.args(["--model", &s.modelo]);
    }
    if let Some(h) = &s.hilo {
        archivo(ruta, h).map_err(|_| "Sesión inválida")?;
        cmd.args([
            if s.agente == Agente::Codex {
                "resume"
            } else {
                "--resume"
            },
            h,
        ]);
    }
    if s.agente == Agente::Codex {
        cmd.arg("-");
    }
    let mut hijo = cmd
        .current_dir(ruta)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "No se pudo iniciar la CLI. Comprueba la instalación y el PATH de Argos.")?;
    let mut salida = hijo.stdout.take().unwrap();
    let lector = thread::spawn(move || {
        let mut datos = String::new();
        salida
            .by_ref()
            .take(8_000_000)
            .read_to_string(&mut datos)
            .map(|_| datos)
    });
    let mut entrada = hijo.stdin.take().unwrap();
    let prompt = s.mensajes.last().unwrap().clone();
    thread::spawn(move || {
        let _ = entrada.write_all(prompt.as_bytes());
    });
    let inicio = Instant::now();
    loop {
        if cancelar.load(Ordering::Relaxed) || inicio.elapsed() > Duration::from_secs(600) {
            let _ = hijo.kill();
            let _ = hijo.wait();
            return Err(if cancelar.load(Ordering::Relaxed) {
                "Cancelado"
            } else {
                "Se agotó el tiempo de espera"
            }
            .into());
        }
        if let Some(fin) = hijo.try_wait().map_err(|e| e.to_string())? {
            if !fin.success() {
                return Err(format!(
                    "La CLI terminó con {fin}. Verifica la autenticación, el modelo y la cuota en la terminal."
                ));
            }
            return respuesta(
                s.agente,
                &lector
                    .join()
                    .map_err(|_| "Error al leer")?
                    .map_err(|e| e.to_string())?,
            );
        }
        thread::sleep(Duration::from_millis(150));
    }
}
fn enviar(c: &Contexto, t: Turno) -> Result<(), Error> {
    c.exigir("process.spawn")?;
    c.exigir("network")?;
    let dir = carpeta(c)?;
    let ws = c.exigir_workspace()?;
    if ws.id != t.workspace
        || t.texto.trim().is_empty()
        || t.texto.len() > 64000
        || t.modelo.len() > 96
        || t.modelo.starts_with('-')
        || !t
            .modelo
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
    {
        return Err(error(
            "Revisa el workspace, el modelo y el mensaje (máximo 64 KB).",
        ));
    }
    let ruta = ws.ruta.clone();
    let path = archivo(&dir, &t.id)?;
    let mut trabajos = ACTIVOS.lock().unwrap();
    if trabajos.contains_key(&path) {
        return Err(error("Ya hay un turno en curso"));
    }
    if let Some(id) = &t.padre {
        if leer(&archivo(&dir, id)?)?.padre.is_some() || id == &t.id {
            return Err(error("Solo puede delegar el orquestador"));
        }
    }
    let mut s = if path.exists() {
        leer(&path)?
    } else {
        Chat {
            id: t.id,
            padre: t.padre.clone(),
            agente: t.agente,
            modelo: String::new(),
            hilo: None,
            mensajes: vec![],
            fallo: None,
            ocupado: false,
        }
    };
    if s.agente != t.agente || s.padre != t.padre {
        return Err(error("La sesión pertenece a otro agente"));
    }
    if s.mensajes.len() % 2 == 1 {
        s.mensajes.push(String::new())
    }
    s.modelo = t.modelo;
    s.ocupado = true;
    s.fallo = None;
    s.mensajes.push(t.texto);
    guardar(&path, &s)?;
    let cancelar = Arc::new(AtomicBool::new(false));
    trabajos.insert(path.clone(), cancelar.clone());
    let emisor = c.emisor();
    thread::spawn(move || {
        let resultado = ejecutar(&s, &ruta, &cancelar);
        match resultado {
            Ok((h, texto)) => {
                s.hilo = Some(h);
                s.mensajes.push(texto)
            }
            Err(m) => {
                s.fallo = Some(m);
                s.mensajes.push(String::new())
            }
        }
        s.ocupado = false;
        let mut trabajos = ACTIVOS.lock().unwrap();
        let guardado = guardar(&path, &s).is_ok();
        trabajos.remove(&path);
        drop(trabajos);
        emisor.emitir(
            "fin",
            json!({"id":s.id,"workspace":t.workspace,"guardado":guardado}),
        );
    });
    Ok(())
}
fn main() -> io::Result<()> {
    let resultado = Modulo::new()
        .metodo("listar", listar)
        .metodo("enviar", enviar)
        .metodo("cancelar", |c, t: Id| {
            let p = archivo(&carpeta(c)?, &t.id)?;
            if let Some(b) = ACTIVOS.lock().unwrap().get(&p) {
                b.store(true, Ordering::Relaxed)
            }
            Ok(())
        })
        .servir();
    // El SDK espera los manejadores RPC, pero los turnos se ejecutan en segundo plano.
    for cancelar in ACTIVOS.lock().unwrap().values() {
        cancelar.store(true, Ordering::Relaxed);
    }
    for _ in 0..40 {
        if ACTIVOS.lock().unwrap().is_empty() {
            break;
        }
        thread::sleep(Duration::from_millis(25));
    }
    resultado
}
