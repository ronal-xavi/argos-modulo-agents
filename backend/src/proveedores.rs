//! Descubrimiento mediante las CLI locales. No devolvemos credenciales ni la configuración MCP.
use super::*;
use std::io::{BufRead, BufReader};
use std::sync::mpsc::{self, Receiver};

// El Core limpia el entorno. Claude en macOS necesita USER para localizar
// la sesión en el llavero. Solo lo restituimos en el proceso de Claude.
pub(super) fn claude() -> Command {
    let mut cmd = Command::new("claude");
    if std::env::var_os("USER").is_none_or(|v| v.is_empty())
        && let Ok(out) = Command::new("/usr/bin/id").arg("-un").output()
        && out.status.success()
        && let Ok(nombre) = std::str::from_utf8(&out.stdout)
        && !nombre.trim().is_empty()
    {
        cmd.env("USER", nombre.trim());
    }
    cmd
}

struct Canal {
    proceso: std::process::Child,
    mensajes: Receiver<Value>,
}
impl Drop for Canal {
    fn drop(&mut self) {
        let _ = self.proceso.kill();
        let _ = self.proceso.wait();
    }
}
impl Canal {
    fn nuevo(agente: Agente, ruta: &Path) -> Result<Self, Error> {
        let mut cmd = match agente {
            Agente::Gemini | Agente::OpenCode => return Err(error("Sin canal de consulta")),
            Agente::Codex => {
                let mut cmd = Command::new("codex");
                cmd.arg("app-server");
                cmd
            }
            Agente::Claude => {
                let mut cmd = claude();
                cmd.args([
                    "-p",
                    "--input-format",
                    "stream-json",
                    "--output-format",
                    "stream-json",
                    "--verbose",
                    "--strict-mcp-config",
                    "--tools",
                    "",
                ]);
                cmd
            }
        };
        let mut proceso = cmd
            .current_dir(ruta)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| error("CLI no instalada o fuera del PATH de Argos"))?;
        let salida = proceso.stdout.take().unwrap();
        let (tx, mensajes) = mpsc::sync_channel(32);
        thread::spawn(move || {
            for l in BufReader::new(salida).lines().map_while(Result::ok) {
                if let Ok(v) = serde_json::from_str(&l)
                    && tx.send(v).is_err()
                {
                    break;
                }
            }
        });
        let mut canal = Self { proceso, mensajes };
        if agente == Agente::Codex {
            canal.rpc(1,"initialize",json!({"clientInfo":{"name":"argos_agents","title":"Argos Agents","version":env!("CARGO_PKG_VERSION")}}))?;
            canal.enviar(json!({"method":"initialized"}))?;
        }
        Ok(canal)
    }
    fn enviar(&mut self, v: Value) -> Result<(), Error> {
        writeln!(self.proceso.stdin.as_mut().unwrap(), "{v}").map_err(error)
    }
    fn rpc(&mut self, id: u32, metodo: &str, params: Value) -> Result<Value, Error> {
        self.enviar(if id == 0 {
            json!({"type":"control_request","request_id":metodo,"request":{"subtype":metodo}})
        } else {
            json!({"id":id,"method":metodo,"params":params})
        })?;
        let fin = Instant::now() + Duration::from_secs(8);
        loop {
            let v = self
                .mensajes
                .recv_timeout(fin.saturating_duration_since(Instant::now()))
                .map_err(|_| error("La CLI no respondió a tiempo. Comprueba tu sesión."))?;
            if id == 0 && v["type"] == "control_response" && v["response"]["request_id"] == metodo {
                return Ok(v["response"]["response"].clone());
            }
            if v["id"] == id {
                if v.get("error").is_some() {
                    return Err(error(format!("La CLI rechazó {metodo}")));
                }
                return Ok(v["result"].clone());
            }
        }
    }
}
#[derive(Deserialize)]
pub struct Consulta {
    #[serde(default)]
    archivadas: bool,
    agente: Agente,
    id: Option<String>,
    workspace: String,
}
fn ruta(c: &Contexto, p: &Consulta) -> Result<PathBuf, Error> {
    for permiso in ["workspace.read", "process.spawn", "network"] {
        c.exigir(permiso)?
    }
    let ws = c.exigir_workspace()?;
    if ws.id != p.workspace {
        return Err(error("Cambió el workspace"));
    }
    Ok(ws.ruta.clone())
}
fn items(v: &Value) -> &[Value] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
/// Ventanas de uso del plan de Claude, con la misma forma que las de Codex.
fn cuotas_claude(uso: &Value) -> Vec<Value> {
    [("five_hour", 300), ("seven_day", 10080)]
        .iter()
        .filter_map(|(ventana, minutos)| {
            let v = &uso["rate_limits"][ventana];
            let usado = v["utilization"].as_f64()?.round().clamp(0.0, 100.0);
            Some(json!({"usado":usado,"minutos":minutos,"reinicio":v["resets_at"]}))
        })
        .collect()
}
pub fn datos(c: &Contexto, p: Consulta) -> Result<Value, Error> {
    let dir = ruta(c, &p)?;
    if matches!(p.agente, Agente::Gemini | Agente::OpenCode) {
        let mut modelos = vec![];
        if p.agente == Agente::OpenCode {
            let lista = Command::new("opencode")
                .args(["models", "--pure"])
                .current_dir(&dir)
                .stdin(Stdio::null())
                .output()
                .map_err(error)?;
            if lista.status.success() {
                for id in String::from_utf8_lossy(&lista.stdout)
                    .lines()
                    .filter(|s| s.contains('/') && !s.contains(' '))
                    .take(250)
                {
                    modelos.push(json!({"id":id,"nombre":id,"esfuerzos":[]}))
                }
            }
        }
        return Ok(
            json!({"modelos":modelos,"cuotas":[],"comandos":[],"agentes":[],"cuenta":"CLI local"}),
        );
    }
    let mut canal = Canal::nuevo(p.agente, &dir)?;
    let mut modelos = vec![];
    let mut comandos = vec![];
    let mut agentes = vec![];
    let mut cuotas = vec![];
    let cuenta;
    match p.agente {
        Agente::Gemini | Agente::OpenCode => {
            return Err(error("El proveedor solo admite el historial de Agents"));
        }
        Agente::Codex => {
            let lista = canal.rpc(2, "model/list", json!({}))?;
            for m in items(&lista["data"]) {
                if m["hidden"] == true {
                    continue;
                }
                let esfuerzos: Vec<_> = items(&m["supportedReasoningEfforts"])
                    .iter()
                    .filter_map(|v| v["reasoningEffort"].as_str())
                    .collect();
                modelos.push(json!({"id":m["id"],"nombre":m["displayName"],"defecto":m["isDefault"],"esfuerzos":esfuerzos}))
            }
            let perfil = canal.rpc(3, "account/read", json!({})).unwrap_or_default();
            cuenta = perfil["account"]["planType"]
                .as_str()
                .or(perfil["account"]["type"].as_str())
                .unwrap_or("Sin identificar")
                .to_string();
            let limites = canal
                .rpc(4, "account/rateLimits/read", json!({}))
                .unwrap_or_default();
            for k in ["primary", "secondary"] {
                let v = &limites["rateLimits"][k];
                if let (Some(usado), Some(minutos)) =
                    (v["usedPercent"].as_f64(), v["windowDurationMins"].as_u64())
                {
                    cuotas.push(json!({"usado":usado,"minutos":minutos,"reinicio":v["resetsAt"]}))
                }
            }
        }
        Agente::Claude => {
            let info = canal.rpc(0, "initialize", Value::Null)?;
            cuenta = info["account"]["subscriptionType"]
                .as_str()
                .or(info["account"]["apiProvider"].as_str())
                .unwrap_or("Sin identificar")
                .to_string();
            for m in items(&info["models"]) {
                modelos.push(json!({"id":m["value"],"nombre":m["displayName"],"defecto":m["value"]=="default","esfuerzos":items(&m["supportedEffortLevels"])}))
            }
            for cmd in items(&info["commands"]) {
                if let Some(n) = cmd["name"].as_str() {
                    comandos.push(n.to_owned())
                }
            }
            for a in items(&info["agents"]) {
                if let Some(n) = a["name"].as_str() {
                    agentes.push(n.to_owned())
                }
            }
            // Las versiones de la CLI sin esta consulta, o las cuentas sin plan, no informan cuota.
            cuotas = cuotas_claude(&canal.rpc(0, "get_usage", Value::Null).unwrap_or_default());
        }
    }
    if modelos.is_empty() {
        return Err(error(
            "El proveedor no informó modelos. Puedes escribir un identificador.",
        ));
    }
    Ok(
        json!({"modelos":modelos,"cuotas":cuotas,"comandos":comandos,"agentes":agentes,"cuenta":cuenta}),
    )
}
fn texto(v: &Value) -> String {
    if let Some(s) = v.as_str() {
        return s.to_owned();
    }
    items(v)
        .iter()
        .filter(|x| x["type"] == "text")
        .filter_map(|x| x["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n")
}
fn mensajes(pares: Vec<(bool, String)>) -> Vec<String> {
    let mut salida: Vec<String> = vec![];
    for (usuario, m) in pares {
        if m.trim().is_empty() || (!usuario && salida.is_empty()) {
            continue;
        }
        if usuario == salida.len().is_multiple_of(2) {
            salida.push(m)
        } else if let Some(ultimo) = salida.last_mut() {
            ultimo.push('\n');
            ultimo.push_str(&m)
        }
    }
    salida
}
fn titulo_visible(t: &str) -> bool {
    !t.is_empty()
        && !t.starts_with('/')
        && !t.starts_with("This session is being continued from a previous conversation")
        && !t.starts_with("[Request interrupted by user")
        && ![
            "<command-",
            "<local-command-",
            "<system-reminder",
            "<task-notification",
            "<ide_",
            "<bash-",
            "<teammate-message",
            "<user-prompt-submit-hook",
        ]
        .iter()
        .any(|p| t.starts_with(p))
}

// Claude añade los cambios de nombre al JSONL, incluso después de compactar.
// Una vez localizada la primera petición solo interesa decodificar los títulos.
fn titulo_claude(f: fs::File, dir: &Path, id: &str) -> Option<String> {
    let mut manual = None;
    let mut automatico = None;
    let mut primera = None;
    let mut propia = false;
    let mut usuario = false;
    let mut registro = BufReader::new(f);
    let mut linea = Vec::new();
    loop {
        linea.clear();
        if registro
            .by_ref()
            .take(32_000_000)
            .read_until(b'\n', &mut linea)
            .ok()?
            == 0
        {
            break;
        }
        if linea.len() == 32_000_000 && !linea.ends_with(b"\n") {
            // Nunca interpretar un fragmento de un registro como otro mensaje.
            registro.skip_until(b'\n').ok()?;
            if !propia {
                return None;
            }
            continue;
        }
        let Ok(l) = std::str::from_utf8(&linea) else {
            continue;
        };
        if primera.is_some() && !l.contains("\"customTitle\"") && !l.contains("\"aiTitle\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(l) else {
            continue;
        };
        if v["sessionId"] != id || v["isSidechain"] == true {
            continue;
        }
        let tipo = v["type"].as_str();
        if !propia && matches!(tipo, Some("user" | "assistant")) {
            if !dentro(&v["cwd"], dir) {
                return None;
            }
            propia = true;
        }
        let campo = |k: &str| {
            v[k].as_str()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
        };
        match tipo {
            Some("custom-title") => manual = campo("customTitle"),
            Some("ai-title") => automatico = campo("aiTitle"),
            Some("user") if v["isMeta"] != true && primera.is_none() => {
                let contenido = texto(&v["message"]["content"]);
                let t = contenido.trim();
                usuario |= !t.is_empty();
                if v["isCompactSummary"] != true && titulo_visible(t) {
                    primera = Some(t.chars().take(120).collect::<String>());
                }
            }
            _ => {}
        }
    }
    (propia && usuario).then(|| {
        manual
            .or(automatico)
            .or(primera)
            .unwrap_or_else(|| "Claude Code".into())
    })
}

pub fn externas(c: &Contexto, p: Consulta) -> Result<Value, Error> {
    let dir = ruta(c, &p)?;
    if let Some(id) = &p.id {
        archivo(&dir, id)?;
    }
    let mut lista = vec![];
    match p.agente {
        Agente::Gemini | Agente::OpenCode => {
            return Err(error("El proveedor solo admite el historial de Agents"));
        }
        Agente::Codex => {
            let mut canal = Canal::nuevo(p.agente, &dir)?;
            if let Some(id) = &p.id {
                let r = canal.rpc(2, "thread/read", json!({"threadId":id,"includeTurns":true}))?;
                if r["thread"]["cwd"].as_str() != dir.to_str() {
                    return Err(error("La conversación pertenece a otro workspace"));
                }
                let mut pares = vec![];
                for turno in items(&r["thread"]["turns"]) {
                    for item in items(&turno["items"]) {
                        match item["type"].as_str() {
                            Some("userMessage") => pares.push((true, texto(&item["content"]))),
                            Some("agentMessage") => pares.push((false, texto(&item["text"]))),
                            _ => {}
                        }
                    }
                }
                return Ok(json!(mensajes(pares)));
            }
            let r = canal.rpc(
                2,
                "thread/list",
                json!({"cwd":dir,"limit":100,"archived":p.archivadas}),
            )?;
            for h in items(&r["data"]) {
                if h["cwd"].as_str() == dir.to_str() {
                    lista.push(json!({"id":h["id"],"titulo":h["name"].as_str().filter(|v|!v.is_empty()).or(h["preview"].as_str()).filter(|v|!v.is_empty()).unwrap_or("Codex").chars().take(120).collect::<String>(),"fecha":h["updatedAt"]}))
                }
            }
        }
        Agente::Claude => {
            let base = proyecto_claude(&dir)?;
            if let Ok(entries) = fs::read_dir(base) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if !entry.file_type().is_ok_and(|f| f.is_file())
                        || path.extension().is_none_or(|x| x != "jsonl")
                    {
                        continue;
                    }
                    let Some(id) = path.file_stem().and_then(|x| x.to_str()) else {
                        continue;
                    };
                    if archivo(&dir, id).is_err() || p.id.as_ref().is_some_and(|x| x != id) {
                        continue;
                    }
                    let mut pares = vec![];
                    let mut propia = false;
                    let Ok(f) = fs::File::open(&path) else {
                        continue;
                    };
                    if p.id.is_none() {
                        if let Some(titulo) = titulo_claude(f, &dir, id) {
                            let fecha = entry
                                .metadata()
                                .ok()
                                .and_then(|m| m.modified().ok())
                                .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
                                .map(|d| d.as_secs());
                            lista.push(json!({"id": id, "titulo": titulo, "fecha": fecha}));
                        }
                        continue;
                    }
                    // Sin tope: las capturas van dentro del registro y lo último que se dijo
                    // está al final. Se lee línea a línea y solo se conserva el texto.
                    for l in BufReader::new(f).split(b'\n').map_while(Result::ok) {
                        let Ok(v) = serde_json::from_slice::<Value>(&l) else {
                            continue;
                        };
                        // La sesión pertenece a la carpeta donde empezó, aunque después
                        // Claude trabaje en otras.
                        if !propia && matches!(v["type"].as_str(), Some("user" | "assistant")) {
                            if !dentro(&v["cwd"], &dir) {
                                break;
                            }
                            propia = true;
                        }
                        if v["isSidechain"] == true || v["isMeta"] == true || v["sessionId"] != id {
                            continue;
                        }
                        if v["type"] == "user" || v["type"] == "assistant" {
                            let t = texto(&v["message"]["content"]);
                            if t.is_empty() {
                                continue;
                            }
                            pares.push((v["type"] == "user", t))
                        }
                    }
                    if p.id.is_some() {
                        if !propia {
                            return Err(error("La conversación pertenece a otro workspace"));
                        }
                        return Ok(json!(mensajes(pares)));
                    }
                }
            }
        }
    }
    if p.id.is_some() {
        return Err(error("Conversación no disponible"));
    }
    lista.sort_by_key(|v| std::cmp::Reverse(v["fecha"].as_u64()));
    Ok(json!(lista))
}
pub fn importar(c: &Contexto, p: Consulta) -> Result<String, Error> {
    let id = p.id.clone().ok_or_else(|| error("Falta el hilo"))?;
    let agente = p.agente;
    let path = archivo(&carpeta(c)?, &id)?;
    let mut mensajes: Vec<String> = serde_json::from_value(externas(c, p)?).map_err(error)?;
    if mensajes.is_empty() {
        return Err(error("No se encontraron mensajes visibles"));
    }
    let trabajos = ACTIVOS.lock().unwrap();
    if path.exists() {
        // La conversación pudo seguir en la terminal desde la última copia.
        let mut chat = leer(&path)?;
        if agente == Agente::Claude
            && chat.agente == agente
            && chat.hilo.as_deref() == Some(id.as_str())
            && !trabajos.contains_key(&path)
        {
            // Tras /compact, el registro acaba en un resumen interno todavía sin respuesta.
            if mensajes.len() % 2 == 1 && mensajes.last().is_some_and(|m| !titulo_visible(m.trim()))
            {
                mensajes.pop();
            }
            if let Some((completa, posiciones)) = completar(&chat.mensajes, &mensajes) {
                chat.mensajes = completa;
                adjuntas::mover(&mut chat, &posiciones);
                chat.cambios_leidos = false;
                guardar(&path, &chat)?
            }
        }
    } else {
        guardar(
            &path,
            &Chat {
                id: id.clone(),
                agente,
                padre: None,
                modelo: String::new(),
                hilo: Some(id.clone()),
                mensajes,
                ocupado: false,
                archivada: false,
                pausado: false,
                fallo: None,
                opciones: Opciones::default(),
                uso: Value::Null,
                actividad: vec![],
                imagenes: HashMap::new(),
                adjuntas: HashMap::new(),
                cambios: HashMap::new(),
                cambios_leidos: false,
            },
        )?
    }
    Ok(id)
}
/// Un turno del registro de Claude: lo que se pidió, lo último que respondió y lo que editó.
#[derive(Default)]
struct Anterior {
    pedido: String,
    respuesta: String,
    cambios: Vec<cambios::Cambio>,
}
fn anteriores(registro: fs::File, id: &str, dir: &Path) -> Vec<Anterior> {
    let mut turnos: Vec<Anterior> = vec![];
    let mut propia = false;
    for l in BufReader::new(registro).split(b'\n').map_while(Result::ok) {
        let Ok(v) = serde_json::from_slice::<Value>(&l) else {
            continue;
        };
        let usuario = v["type"] == "user";
        if !usuario && v["type"] != "assistant" {
            continue;
        }
        if !propia && !dentro(&v["cwd"], dir) {
            break;
        }
        propia = true;
        if v["isSidechain"] == true || v["isMeta"] == true || v["sessionId"] != id {
            continue;
        }
        let t = texto(&v["message"]["content"]);
        let vacio = t.trim().is_empty();
        match turnos.last_mut() {
            Some(u) if usuario && !vacio && u.respuesta.is_empty() && u.cambios.is_empty() => {
                u.pedido.push('\n');
                u.pedido.push_str(&t)
            }
            _ if usuario && !vacio => turnos.push(Anterior {
                pedido: t,
                ..Default::default()
            }),
            Some(u) if usuario => cambios::anotar(Agente::Claude, &v, &mut u.cambios),
            Some(u) if !vacio => u.respuesta = t,
            _ => {}
        }
    }
    turnos
}
/// Repone los archivos modificados de las respuestas anteriores a que Agents los guardara.
/// Devuelve cuántas respuestas los tienen ahora.
pub fn recuperar_cambios(c: &Contexto, p: Consulta) -> Result<usize, Error> {
    let ws = ruta(c, &p)?;
    let id = p.id.ok_or_else(|| error("Falta la conversación"))?;
    let path = archivo(&carpeta(c)?, &id)?;
    let chat = leer(&path)?;
    let Some(hilo) = chat.hilo.filter(|h| {
        chat.agente == Agente::Claude && !chat.cambios_leidos && archivo(&ws, h).is_ok()
    }) else {
        return Ok(0);
    };
    let dir = herramientas::directorio(&ws, &chat.opciones.sub)?;
    // Sin resolver enlaces: el registro usa la ruta con la que se abrió.
    let abierta = ws.join(&chat.opciones.sub);
    let nombre = format!("{hilo}.jsonl");
    let turnos = [&dir, &ws]
        .into_iter()
        .find_map(|d| {
            Some((
                fs::File::open(proyecto_claude(d).ok()?.join(&nombre)).ok()?,
                d,
            ))
        })
        .map(|(f, d)| anteriores(f, &hilo, d))
        .unwrap_or_default();
    // El registro puede ser enorme: se lee sin bloquear y se guarda si nada cambió entretanto.
    let trabajos = ACTIVOS.lock().unwrap();
    let mut chat = leer(&path)?;
    if trabajos.contains_key(&path) {
        return Ok(0);
    }
    let mut turnos = turnos;
    let mut repuestas = 0;
    for i in (1..chat.mensajes.len()).rev().filter(|i| i % 2 == 1) {
        let pedido = chat.mensajes[i - 1].trim();
        let respuesta = chat.mensajes[i].trim();
        // Agents pudo añadir contexto al pedido. Con respuesta, manda que coincida su final.
        let Some(n) = turnos.iter().rposition(|t| {
            if respuesta.is_empty() {
                t.pedido.trim() == pedido
            } else {
                t.pedido.contains(pedido)
                    && !t.respuesta.trim().is_empty()
                    && respuesta.ends_with(t.respuesta.trim())
            }
        }) else {
            continue;
        };
        let turno = turnos.drain(n..).next().unwrap_or_default();
        let clave = i.to_string();
        if chat.cambios.contains_key(&clave) {
            continue;
        }
        // Lejos de los números que usan los turnos nuevos, para no pisar sus líneas.
        if let Some(mut x) = cambios::guardar(&path, 1_000_000 + i, &abierta, turno.cambios)? {
            x.recuperado = true;
            chat.cambios.insert(clave, x);
            repuestas += 1
        }
    }
    chat.cambios_leidos = true;
    // El historial se ordena por fecha: recuperar no es hablar.
    let fecha = path.metadata().and_then(|m| m.modified());
    guardar(&path, &chat)?;
    if let Ok(fecha) = fecha {
        let _ = fs::File::options()
            .write(true)
            .open(&path)
            .and_then(|f| f.set_modified(fecha));
    }
    Ok(repuestas)
}
/// Añade a la copia lo que solo está en el registro de la CLI. Los turnos hechos en Agents se
/// conservan como están; `None` si no hay nada que añadir o no se sabe dónde colocarlo.
/// Los índices pares son del usuario y los impares, del agente. También devuelve la posición
/// nueva de cada mensaje de la copia.
fn completar(copia: &[String], nueva: &[String]) -> Option<(Vec<String>, Vec<usize>)> {
    // Una respuesta copiada a medias cuenta como la misma.
    let mut n = copia
        .iter()
        .zip(nueva)
        .enumerate()
        .take_while(|(i, (a, b))| a == b || i % 2 == 1 && b.starts_with(a.as_str()))
        .count();
    if n == copia.len() {
        return (nueva != copia).then(|| (nueva.to_vec(), (0..n).collect()));
    }
    n -= n % 2;
    let mut posiciones: Vec<usize> = (0..n).collect();
    // Se busca desde el final: el registro guarda la respuesta entera y Agents, su último texto.
    let propios: Vec<&[String]> = copia[n..].chunks(2).collect();
    let mut lugares = vec![None; propios.len()];
    let mut hasta = nueva.len();
    for (par, lugar) in propios.iter().zip(&mut lugares).rev() {
        let pedido = par[0].trim();
        let contestado = par.get(1).map_or("", |r| r.trim());
        *lugar = (n..hasta).rev().filter(|j| j % 2 == 0).find(|&j| {
            if contestado.is_empty() {
                nueva[j].trim() == pedido
            } else {
                nueva[j].contains(pedido)
                    && nueva
                        .get(j + 1)
                        .is_some_and(|r| r.trim_end().ends_with(contestado))
            }
        });
        hasta = lugar.unwrap_or(hasta);
    }
    if lugares.iter().all(Option::is_none) {
        return None;
    }
    let mut salida = nueva[..n].to_vec();
    let mut leido = n;
    for (par, lugar) in propios.iter().zip(lugares) {
        if let Some(j) = lugar {
            salida.extend_from_slice(&nueva[leido..j]);
            leido = j + par.len();
        }
        posiciones.extend(salida.len()..salida.len() + par.len());
        salida.extend_from_slice(par);
    }
    let resto = nueva.get(leido..).unwrap_or_default();
    if !resto.is_empty() && salida.len() % 2 != leido % 2 {
        salida.push(String::new());
    }
    salida.extend_from_slice(resto);
    (salida != copia).then_some((salida, posiciones))
}
/// La carpeta del registro es la del workspace o está dentro de ella.
fn dentro(cwd: &Value, dir: &Path) -> bool {
    cwd.as_str().is_some_and(|c| Path::new(c).starts_with(dir))
}
fn proyecto_claude(dir: &Path) -> Result<PathBuf, Error> {
    let clave = dir
        .to_string_lossy()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>();
    let base = PathBuf::from(std::env::var_os("HOME").ok_or_else(|| error("Sin HOME"))?)
        .join(".claude/projects")
        .join(clave);
    Ok(base)
}

#[derive(Deserialize)]
pub struct Gestion {
    #[serde(flatten)]
    consulta: Consulta,
    accion: String,
    local: bool,
}

fn eliminar_claude(dir: &Path, hilo: &str) -> Result<(), Error> {
    let base = proyecto_claude(dir)?;
    let path = base.join(format!("{hilo}.jsonl"));
    if !path.try_exists().map_err(error)? {
        let real = dir.canonicalize().unwrap_or_else(|_| dir.to_path_buf());
        if real != dir {
            return eliminar_claude(&real, hilo);
        }
        return Ok(());
    }
    for p in [base.parent().unwrap(), &base] {
        if !p.symlink_metadata().map_err(error)?.is_dir() {
            return Err(error("Directorio de Claude inválido"));
        }
    }
    let meta = path.symlink_metadata().map_err(error)?;
    if !meta.is_file() || meta.len() > 64_000_000 {
        return Err(error("No puedo validar el historial de Claude"));
    }
    let mut coincide = false;
    for linea in BufReader::new(fs::File::open(&path).map_err(error)?).lines() {
        let v: Value = serde_json::from_str(&linea.map_err(error)?)
            .map_err(|_| error("Registro incompleto de Claude"))?;
        if matches!(v["type"].as_str(), Some("user" | "assistant")) {
            // Basta con la carpeta de inicio: durante la sesión Claude puede cambiar a otras.
            if v["sessionId"] != hilo || (!coincide && !dentro(&v["cwd"], dir)) {
                return Err(error("El historial incluye otra sesión o carpeta"));
            }
            coincide = true;
        }
    }
    if !coincide
        || path.metadata().map_err(error)?.modified().map_err(error)?
            != meta.modified().map_err(error)?
    {
        return Err(error("No se pudo confirmar la sesión de Claude"));
    }
    // Subagentes y resultados de herramientas. Va antes que el registro para poder reintentar.
    let anexos = base.join(hilo);
    match anexos.symlink_metadata() {
        Ok(m) if m.is_dir() => fs::remove_dir_all(anexos).map_err(error)?,
        Ok(_) => return Err(error("Directorio de la sesión inválido")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(error(e)),
    }
    fs::remove_file(path).map_err(error)
}

/// Carpeta del hilo. Si ya no existe (por ejemplo, un worktree retirado) se deduce su ruta
/// para poder gestionar el historial.
fn carpeta_del_hilo(raiz: &Path, sub: &str) -> Result<PathBuf, Error> {
    let real = raiz.canonicalize().map_err(error)?;
    let ruta = real.join(sub);
    let dentro = Path::new(sub)
        .components()
        .all(|c| matches!(c, std::path::Component::Normal(_)));
    if dentro && !ruta.try_exists().map_err(error)? {
        return Ok(ruta);
    }
    herramientas::directorio(raiz, sub)
}

pub fn gestionar(c: &Contexto, g: Gestion) -> Result<(), Error> {
    let p = g.consulta;
    let raiz = ruta(c, &p)?;
    c.exigir("workspace.write")?;
    let dir = carpeta(c)?;
    let id =
        p.id.as_deref()
            .ok_or_else(|| error("Falta la conversación"))?;
    let path = archivo(&dir, id)?;
    let chats = listar(c, Value::Null)?;
    let local = if g.local {
        let chat = chats
            .iter()
            .find(|s| s.id == id && s.agente == p.agente && s.padre.is_none())
            .ok_or_else(|| error("Conversación no disponible"))?;
        Some(chat)
    } else {
        None
    };
    let hilo = match &local {
        Some(s) => s.hilo.clone(),
        None => Some(id.to_owned()),
    };
    let sub = local
        .as_ref()
        .map(|s| s.opciones.sub.clone())
        .unwrap_or_default();
    let cwd = if sub.is_empty() {
        raiz.clone()
    } else {
        carpeta_del_hilo(&raiz, &sub)?
    };
    if !g.local
        && chats
            .iter()
            .any(|s| s.agente == p.agente && s.hilo.as_deref() == Some(id))
    {
        return Err(error(
            "Gestiona esta conversación desde el historial de Agents",
        ));
    }
    let trabajos = ACTIVOS.lock().unwrap();
    let mut hijos = vec![];
    for chat in &chats {
        if chat.padre.as_deref() == Some(id) {
            hijos.push(archivo(&dir, &chat.id)?);
        }
    }
    if trabajos.contains_key(&path) || hijos.iter().any(|h| trabajos.contains_key(h)) {
        return Err(error(
            "Espera a que finalicen la conversación y sus subtareas",
        ));
    }
    if let Some(h) = &hilo {
        archivo(&dir, h)?;
    }
    match (p.agente, g.accion.as_str()) {
        (Agente::Codex, "archivar" | "restaurar") => {
            let archivar = g.accion == "archivar";
            if let Some(h) = hilo {
                let mut canal = Canal::nuevo(p.agente, if cwd.is_dir() { &cwd } else { &raiz })?;
                let params = json!({"threadId":h});
                let info = canal.rpc(2, "thread/read", params.clone())?;
                let thread = &info["thread"];
                if thread["id"] != h
                    || thread["cwd"].as_str().is_none_or(|ruta| {
                        Path::new(ruta) != cwd && !matches!((fs::canonicalize(ruta),fs::canonicalize(&cwd)), (Ok(a), Ok(b)) if a==b)
                    })
                    || thread["status"]["type"] == "active"
                {
                    return Err(error("Hilo activo o ajeno a la carpeta seleccionada"));
                }
                canal.rpc(
                    3,
                    if archivar {
                        "thread/archive"
                    } else {
                        "thread/unarchive"
                    },
                    params,
                )?;
            }
            if g.local {
                let mut chat = leer(&path)?;
                chat.archivada = archivar;
                guardar(&path, &chat)?;
            }
        }
        (Agente::Claude, "eliminar") => {
            if let Some(h) = hilo {
                eliminar_claude(&cwd, &h)?;
            }
            if g.local {
                for hijo in hijos {
                    adjuntas::borrar(&hijo)?;
                    fs::remove_file(hijo).map_err(error)?;
                }
                adjuntas::borrar(&path)?;
                fs::remove_file(path).map_err(error)?;
            }
        }
        _ => return Err(error("Acción de historial no admitida")),
    }
    Ok(())
}

#[cfg(test)]
mod copias {
    use super::completar;

    fn v(m: &[&str]) -> Vec<String> {
        m.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn agrega_lo_que_falta_al_final() {
        let nueva = v(&["hola", "uno\ndos", "sigue", "hecho"]);
        assert_eq!(
            completar(&v(&["hola", "uno"]), &nueva),
            Some((nueva.clone(), vec![0, 1]))
        );
        assert_eq!(completar(&nueva, &nueva), None);
    }

    #[test]
    fn intercala_lo_que_falta_y_conserva_los_turnos_de_agents() {
        let copia = v(&["hola", "uno", "por que?", "final", "/compact", "Listo"]);
        let nueva = v(&[
            "hola",
            "uno\ndos",
            "si",
            "publicado",
            "por que?",
            "leo\nfinal",
            "despues",
            "ok",
        ]);
        let completa = v(&[
            "hola",
            "uno\ndos",
            "si",
            "publicado",
            "por que?",
            "final",
            "/compact",
            "Listo",
            "despues",
            "ok",
        ]);
        assert_eq!(
            completar(&copia, &nueva),
            Some((completa.clone(), vec![0, 1, 4, 5, 6, 7]))
        );
        assert_eq!(completar(&completa, &nueva), None);
    }

    #[test]
    fn no_toca_una_copia_que_no_reconoce() {
        let nueva = v(&["hola", "uno", "otra", "cosa"]);
        assert_eq!(
            completar(&v(&["hola", "uno", "propio", "mío"]), &nueva),
            None
        );
    }
}

#[cfg(test)]
mod cuotas {
    use super::*;

    #[test]
    fn lee_las_ventanas_del_plan_de_claude() {
        let uso = json!({"rate_limits":{
            "five_hour":{"utilization":5,"resets_at":"2026-12-31T02:00:00+00:00"},
            "seven_day":{"utilization":104.2,"resets_at":null},
            "seven_day_opus":null}});
        assert_eq!(
            cuotas_claude(&uso),
            vec![
                json!({"usado":5.0,"minutos":300,"reinicio":"2026-12-31T02:00:00+00:00"}),
                json!({"usado":100.0,"minutos":10080,"reinicio":null}),
            ]
        );
        assert!(cuotas_claude(&Value::Null).is_empty());
        assert!(cuotas_claude(&json!({"rate_limits":null})).is_empty());
    }
}
