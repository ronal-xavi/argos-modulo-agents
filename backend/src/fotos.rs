//! Compara los repositorios antes y después de un turno, para saber qué archivos cambió aunque lo
//! hiciera un comando. El índice y los objetos van a una carpeta temporal: los repositorios del
//! usuario solo se leen.
use super::cambios::Cambio;
use std::{
    collections::HashSet,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use tempfile::TempDir;

const ESPERA: Duration = Duration::from_secs(8);
const MAX_REPOS: usize = 40;
const MAX_CARPETAS: usize = 3000;
const MAX_ARCHIVOS: usize = 500;
/// Los archivos sin seguimiento más grandes, como vídeos o volcados, no se comparan.
const MAX_SUELTO: u64 = 5_000_000;
const MAX_SALIDA: u64 = 40_000_000;

struct Repo {
    /// Carpeta que se compara: la raíz del repositorio o el workspace, si está dentro de uno.
    base: PathBuf,
    temporal: TempDir,
    objetos: PathBuf,
    antes: String,
}
pub(super) struct Fotos(Vec<Repo>);

/// Ejecuta Git sin ganchos y con límite de tiempo. La salida va a un archivo para no bloquearse.
fn git(base: &Path, entorno: &[(&str, &Path)], args: &[&str], entrada: &[u8]) -> Option<Vec<u8>> {
    let mut lectura = tempfile::tempfile().ok()?;
    std::io::Write::write_all(&mut lectura, entrada).ok()?;
    std::io::Seek::rewind(&mut lectura).ok()?;
    let salida = tempfile::NamedTempFile::new().ok()?;
    let mut hijo = Command::new("git")
        .current_dir(base)
        .args([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "core.compression=0",
            "-c",
            "core.safecrlf=false",
            "--no-pager",
        ])
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .envs(entorno.iter().copied())
        .stdin(lectura)
        .stdout(salida.reopen().ok()?)
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let limite = Instant::now() + ESPERA;
    let bien = loop {
        match hijo.try_wait() {
            Ok(Some(fin)) => break fin.success(),
            Ok(None) if Instant::now() < limite => thread::sleep(Duration::from_millis(4)),
            _ => {
                let _ = hijo.kill();
                let _ = hijo.wait();
                break false;
            }
        }
    };
    let mut datos = vec![];
    File::open(salida.path())
        .ok()?
        .take(MAX_SALIDA)
        .read_to_end(&mut datos)
        .ok()?;
    bien.then_some(datos)
}
fn texto(datos: Vec<u8>) -> String {
    String::from_utf8_lossy(&datos).trim_end().to_owned()
}

/// El workspace, si es un repositorio, y los que contenga hasta tres niveles.
fn buscar(raiz: &Path) -> Vec<PathBuf> {
    let mut repos = vec![raiz.to_path_buf()];
    let mut nivel = vec![raiz.to_path_buf()];
    let mut vistas = 0;
    for _ in 0..3 {
        let mut siguiente = vec![];
        for carpeta in nivel {
            for e in fs::read_dir(carpeta).into_iter().flatten().flatten() {
                vistas += 1;
                if vistas > MAX_CARPETAS || repos.len() >= MAX_REPOS {
                    return repos;
                }
                let nombre = e.file_name();
                let nombre = nombre.to_string_lossy();
                if !e.file_type().is_ok_and(|t| t.is_dir())
                    || nombre.starts_with('.')
                    || matches!(&*nombre, "node_modules" | "target" | "dist" | "Library")
                {
                    continue;
                }
                if e.path().join(".git").exists() {
                    repos.push(e.path())
                } else {
                    siguiente.push(e.path())
                }
            }
        }
        nivel = siguiente;
    }
    repos
}

impl Repo {
    fn abrir(base: PathBuf) -> Option<Self> {
        let ruta = |que: &str| {
            let r = texto(git(&base, &[], &["rev-parse", "--git-path", que], b"")?);
            Some(base.join(r))
        };
        let objetos = ruta("objects")?.canonicalize().ok()?;
        let temporal = TempDir::with_prefix("argos-agents-").ok()?;
        fs::create_dir(temporal.path().join("objetos")).ok()?;
        let indice = ruta("index")?;
        if indice.exists() {
            fs::copy(indice, temporal.path().join("indice")).ok()?;
        }
        let mut repo = Self {
            base,
            temporal,
            objetos,
            antes: String::new(),
        };
        repo.antes = repo.foto()?;
        Some(repo)
    }
    fn git(&self, args: &[&str], entrada: &[u8]) -> Option<Vec<u8>> {
        let t = self.temporal.path();
        git(
            &self.base,
            &[
                ("GIT_INDEX_FILE", &t.join("indice")),
                ("GIT_OBJECT_DIRECTORY", &t.join("objetos")),
                ("GIT_ALTERNATE_OBJECT_DIRECTORIES", &self.objetos),
            ],
            args,
            entrada,
        )
    }
    /// Identificador del contenido actual, con lo nuevo y sin lo ignorado.
    fn foto(&self) -> Option<String> {
        self.git(&["add", "-u", "--", "."], b"")?;
        let sueltos = self.git(
            &["ls-files", "-o", "--exclude-standard", "-z", "--", "."],
            b"",
        )?;
        let mut lista = vec![];
        for r in sueltos.split(|b| *b == 0).filter(|r| !r.is_empty()) {
            // Con una barra final es otro repositorio, que se compara aparte.
            let apto = std::str::from_utf8(r).is_ok_and(|r| {
                !r.ends_with('/')
                    && fs::symlink_metadata(self.base.join(r)).is_ok_and(|m| m.len() <= MAX_SUELTO)
            });
            if apto {
                lista.extend_from_slice(r);
                lista.push(0);
            }
        }
        if !lista.is_empty() {
            self.git(&["update-index", "-z", "--add", "--stdin"], &lista)?;
        }
        Some(texto(self.git(&["write-tree"], b"")?))
    }
    fn comparar(&self) -> Option<Vec<Cambio>> {
        let ahora = self.foto()?;
        if ahora == self.antes {
            return Some(vec![]);
        }
        let diff = |formato: &[&str]| {
            let mut args = vec![
                "diff",
                "--no-ext-diff",
                "--no-textconv",
                "--no-renames",
                "--no-color",
                "--ignore-submodules",
                "--relative",
            ];
            args.extend(formato);
            args.extend([self.antes.as_str(), ahora.as_str()]);
            self.git(&args, b"")
        };
        let nombres = String::from_utf8_lossy(&diff(&["--name-status", "-z"])?).into_owned();
        let parche = String::from_utf8_lossy(&diff(&["--unified=3"])?).into_owned();
        Some(leer(&self.base, &nombres, &parche))
    }
}

/// Une los nombres, que no van escapados, con su tramo del parche: Git los da en el mismo orden.
fn leer(base: &Path, nombres: &str, parche: &str) -> Vec<Cambio> {
    let mut secciones: Vec<Vec<&str>> = vec![];
    // Con split y no con lines(), que se comería los finales de línea de Windows.
    for l in parche.strip_suffix('\n').unwrap_or(parche).split('\n') {
        if l.starts_with("diff --git ") {
            secciones.push(vec![])
        } else if let Some(s) = secciones.last_mut() {
            s.push(l)
        }
    }
    let mut secciones = secciones.into_iter();
    let mut campos = nombres.split('\0');
    let mut lista = vec![];
    while let (Some(estado), Some(ruta)) = (campos.next(), campos.next()) {
        let mut c = Cambio::de(
            base.join(ruta).to_string_lossy().into_owned(),
            estado == "A",
            estado == "D",
        );
        let mut tramo: Option<(String, Vec<String>)> = None;
        for l in secciones.next().unwrap_or_default() {
            if let Some(resto) = l.strip_prefix("@@ ") {
                if let Some((cabecera, lineas)) = tramo.take() {
                    c.tramo(cabecera, &lineas)
                }
                // Sin el texto que Git añade tras la cabecera.
                let fin = resto.find(" @@").map_or(l.len(), |i| i + 6);
                tramo = Some((l[..fin].to_owned(), vec![]));
            } else if let Some((_, lineas)) = &mut tramo {
                lineas.push(l.to_owned())
            }
        }
        if let Some((cabecera, lineas)) = tramo {
            c.tramo(cabecera, &lineas)
        }
        lista.push(c);
        if lista.len() == MAX_ARCHIVOS {
            break;
        }
    }
    lista
}

/// Un hilo por repositorio: el turno no espera a la suma de todos.
fn en_paralelo<T: Send, R: Send>(lista: Vec<T>, f: impl Fn(T) -> R + Sync) -> Vec<R> {
    thread::scope(|s| {
        let hilos: Vec<_> = lista.into_iter().map(|x| s.spawn(|| f(x))).collect();
        hilos.into_iter().filter_map(|h| h.join().ok()).collect()
    })
}

/// Si Argos se cierra a mitad de un turno, su carpeta temporal queda atrás. Un turno dura una hora.
fn limpiar() {
    for e in fs::read_dir(std::env::temp_dir())
        .into_iter()
        .flatten()
        .flatten()
    {
        if e.file_name().to_string_lossy().starts_with("argos-agents-")
            && e.metadata().is_ok_and(|m| {
                m.is_dir()
                    && m.modified()
                        .is_ok_and(|f| f.elapsed().is_ok_and(|t| t > Duration::from_secs(86_400)))
            })
        {
            let _ = fs::remove_dir_all(e.path());
        }
    }
}

impl Fotos {
    pub(super) fn tomar(raiz: &Path) -> Self {
        limpiar();
        let raiz = raiz.canonicalize().unwrap_or_else(|_| raiz.to_path_buf());
        Self(
            en_paralelo(buscar(&raiz), Repo::abrir)
                .into_iter()
                .flatten()
                .collect(),
        )
    }
    /// Lo que cambió en los repositorios, más lo que informó la CLI fuera de ellos o en
    /// archivos que Git ignora.
    pub(super) fn completar(self, informados: Vec<Cambio>) -> Vec<Cambio> {
        let mut lista = vec![];
        let mut comparados = vec![];
        for (repo, cambios) in en_paralelo(self.0, |r| {
            let c = r.comparar();
            (r, c)
        }) {
            if let Some(c) = cambios {
                lista.extend(c);
                comparados.push(repo)
            }
        }
        let vistos: HashSet<PathBuf> = lista.iter().map(|c| PathBuf::from(c.ruta())).collect();
        let raiz = comparados.first().map(|r| r.base.clone());
        for c in informados {
            let mut p = PathBuf::from(c.ruta());
            if p.is_relative()
                && let Some(r) = &raiz
            {
                p = r.join(p)
            }
            let p = p
                .parent()
                .and_then(|d| Some(d.canonicalize().ok()?.join(p.file_name()?)))
                .unwrap_or(p);
            if vistos.contains(&p) {
                continue;
            }
            // El repositorio más interior que lo contiene. Sin diferencia, quedó como estaba.
            let repo = comparados
                .iter()
                .filter(|r| p.starts_with(&r.base))
                .max_by_key(|r| r.base.as_os_str().len());
            let ignorado = |r: &Repo| {
                let ruta = p.to_string_lossy();
                git(&r.base, &[], &["check-ignore", "-q", "--", &ruta], b"").is_some()
            };
            if repo.is_none_or(ignorado) {
                lista.push(c)
            }
        }
        lista.truncate(MAX_ARCHIVOS);
        lista
    }
}
