use super::*;
use std::io::BufReader;

pub fn recursos(c: &Contexto, _: Value) -> Result<Vec<Value>, Error> {
    c.exigir("workspace.read")?;
    let ws = &c.exigir_workspace()?.ruta;
    let mut salida = vec![];
    for (base, origen) in [
        (ws.clone(), "Workspace"),
        (
            PathBuf::from(std::env::var_os("HOME").ok_or_else(|| error("Sin HOME"))?),
            "Personal",
        ),
    ] {
        for (sub, tipo) in [
            (".agents/skills", "Skill"),
            (".codex/skills", "Codex"),
            (".claude/skills", "Claude"),
            (".claude/agents", "Agente"),
            (".claude/commands", "Comando"),
            (".codex/agents", "Agente Codex"),
        ] {
            let Ok(entries) = fs::read_dir(base.join(sub)) else {
                continue;
            };
            for entry in entries.flatten().take(300) {
                let mut ruta = entry.path();
                if sub.ends_with("skills") {
                    ruta = ruta.join("SKILL.md")
                } else if !matches!(
                    ruta.extension().and_then(|x| x.to_str()),
                    Some("md" | "toml")
                ) {
                    continue;
                }
                if !ruta.is_file() {
                    continue;
                }
                let Some(nombre) = entry.file_name().to_str().map(|s| {
                    s.trim_end_matches(".md")
                        .trim_end_matches(".toml")
                        .to_owned()
                }) else {
                    continue;
                };
                if nombre.starts_with('.') || nombre.contains('\n') {
                    continue;
                }
                salida.push(json!({"nombre":nombre,"tipo":tipo,"origen":origen,"ruta":ruta}))
            }
        }
    }
    Ok(salida)
}

fn git(ruta: &Path, args: &[&str]) -> Result<String, Error> {
    let mut child = Command::new("git")
        .current_dir(ruta)
        .args([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "core.fsmonitor=false",
            "--no-pager",
        ])
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(error)?;
    let mut buf = vec![];
    BufReader::new(child.stdout.take().unwrap())
        .take(250001)
        .read_to_end(&mut buf)
        .map_err(error)?;
    if !child.wait().map_err(error)?.success() {
        return Err(error(
            "Git no pudo completar la operación en este repositorio",
        ));
    }
    if buf.len() > 250000 {
        return Err(error("El diff es demasiado grande. Abre el módulo Git."));
    }
    Ok(String::from_utf8_lossy(&buf).into_owned())
}
pub fn directorio(base: &Path, sub: &str) -> Result<PathBuf, Error> {
    let root = base.canonicalize().map_err(error)?;
    let dir = root.join(sub).canonicalize().map_err(error)?;
    if !dir.starts_with(root) || !dir.is_dir() {
        return Err(error("La carpeta debe estar dentro del workspace"));
    }
    Ok(dir)
}
#[derive(Deserialize)]
pub struct Repo {
    workspace: String,
    sub: String,
    id: Option<String>,
}
pub fn cambios(c: &Contexto, p: Repo) -> Result<String, Error> {
    c.exigir("workspace.read")?;
    c.exigir("process.spawn")?;
    let ws = c.exigir_workspace()?;
    if p.workspace != ws.id {
        return Err(error("Workspace incorrecto"));
    }
    let dir = directorio(&ws.ruta, &p.sub)?;
    let paths = git(&dir, &["diff", "--name-only", "-z", "HEAD", "--", "."])?;
    let mut salida = git(&dir, &["status", "--short", "--", "."])?;
    for path in paths.split('\0').filter(|s| !s.is_empty()).take(50) {
        if path.split('/').any(argos_sidecar::protegidos::es_protegido) {
            continue;
        }
        salida.push_str(&git(
            &dir,
            &[
                "diff",
                "--no-ext-diff",
                "--no-textconv",
                "HEAD",
                "--",
                &format!(":(top,literal){path}"),
            ],
        )?);
        if salida.len() > 250000 {
            break;
        }
    }
    Ok(salida)
}
pub fn aislar(c: &Contexto, p: Repo) -> Result<String, Error> {
    c.exigir("workspace.read")?;
    c.exigir("workspace.write")?;
    c.exigir("process.spawn")?;
    let ws = c.exigir_workspace()?;
    if p.workspace != ws.id {
        return Err(error("Workspace incorrecto"));
    }
    let dir = directorio(&ws.ruta, &p.sub)?;
    let id = p.id.ok_or_else(|| error("Falta la conversación"))?;
    archivo(&dir, &id)?;
    let nombre = format!(".argos-worktree-{id}");
    if dir.join(&nombre).exists() {
        return Err(error("Ya existe este worktree"));
    }
    git(
        &dir,
        &[
            "worktree",
            "add",
            "-b",
            &format!("argos/{id}"),
            &nombre,
            "HEAD",
        ],
    )?;
    Ok(dir
        .join(nombre)
        .strip_prefix(ws.ruta.canonicalize().map_err(error)?)
        .map_err(error)?
        .to_string_lossy()
        .into_owned())
}
pub fn mcp(c: &Contexto, _: Value) -> Result<Vec<String>, Error> {
    c.exigir("process.spawn")?;
    c.exigir("workspace.read")?;
    let out = Command::new("codex")
        .current_dir(&c.exigir_workspace()?.ruta)
        .args(["mcp", "list", "--json"])
        .stdin(Stdio::null())
        .output()
        .map_err(error)?;
    if !out.status.success() {
        return Err(error("No se pudo consultar MCP"));
    }
    let lista: Vec<Value> = serde_json::from_slice(&out.stdout).map_err(error)?;
    Ok(lista
        .iter()
        .filter(|v| v["enabled"] != false)
        .filter_map(|v| v["name"].as_str().map(str::to_owned))
        .collect())
}

#[derive(Deserialize)]
pub struct Skill {
    workspace: String,
    nombre: String,
    agente: Agente,
    contenido: Option<String>,
    anterior: Option<String>,
}
// Solo se escriben skills del workspace. Nunca se siguen enlaces al perfil personal.
pub fn skill(c: &Contexto, p: Skill) -> Result<String, Error> {
    c.exigir("workspace.read")?;
    let ws = c.exigir_workspace()?;
    if p.workspace != ws.id
        || p.nombre.is_empty()
        || p.nombre.len() > 64
        || !p
            .nombre
            .bytes()
            .all(|v| v.is_ascii_lowercase() || v.is_ascii_digit() || v == b'-')
    {
        return Err(error("Usa letras minúsculas, números y guiones"));
    }
    let mut dir = ws.ruta.canonicalize().map_err(error)?;
    if p.contenido.is_some() {
        c.exigir("workspace.write")?
    }
    for parte in [
        if p.agente == Agente::Claude {
            ".claude"
        } else {
            ".agents"
        },
        "skills",
        &p.nombre,
    ] {
        dir.push(parte);
        if p.contenido.is_some() && !dir.exists() {
            fs::create_dir(&dir).map_err(error)?
        }
        if !dir.symlink_metadata().map_err(error)?.is_dir() {
            return Err(error("Ruta de skill no admitida"));
        }
    }
    let path = dir.join("SKILL.md");
    let original = match path.symlink_metadata() {
        Ok(m) if m.is_file() && m.len() <= 64000 => Some(fs::read_to_string(&path).map_err(error)?),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        _ => return Err(error("El archivo de skill no se puede editar")),
    };
    let Some(texto) = p.contenido else {
        return original.ok_or_else(|| error("No existe la skill"));
    };
    if original != p.anterior {
        return Err(error("La skill ya existe o cambió. Vuelve a abrirla."));
    }
    if texto.len() > 64000
        || !texto.starts_with("---\n")
        || !texto.lines().any(|l| l == format!("name: {}", p.nombre))
        || !texto
            .lines()
            .any(|l| l.starts_with("description: ") && l.len() > 13)
    {
        return Err(error(
            "Revisa name y description en la cabecera de SKILL.md",
        ));
    }
    let mut tmp = NamedTempFile::new_in(&dir).map_err(error)?;
    tmp.write_all(texto.as_bytes()).map_err(error)?;
    if original.is_none() {
        tmp.persist_noclobber(path).map_err(error)?;
    } else {
        tmp.persist(path).map_err(error)?;
    }
    Ok(texto)
}
