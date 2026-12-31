//! Cuánto ocupa una conversación. La CLI la relee entera en cada paso, así que es lo que más gasta.
use super::*;
use std::io::{Seek, SeekFrom};

#[derive(Clone, Copy, Default, Deserialize, Serialize, PartialEq, Debug)]
#[serde(default)]
pub(super) struct Tamano {
    /// Cero cuando se acaba de compactar y aún no se ha vuelto a usar.
    pub tokens: u64,
    /// Máximo del modelo, si la CLI lo informó.
    pub ventana: u64,
}

fn suma(v: &Value, claves: &[&str]) -> u64 {
    claves.iter().filter_map(|k| v[*k].as_u64()).sum()
}
/// Sirve para la salida de la CLI y para su registro, que comparten forma. Dice si cambió algo.
pub(super) fn anotar(agente: Agente, v: &Value, t: &mut Option<Tamano>) -> bool {
    let antes = *t;
    match agente {
        Agente::Claude if v["type"] == "assistant" => {
            // Un subagente interno tiene su propia conversación.
            let ajeno = v["isSidechain"] == true || !v["parent_tool_use_id"].is_null();
            let n = suma(
                &v["message"]["usage"],
                &[
                    "input_tokens",
                    "cache_creation_input_tokens",
                    "cache_read_input_tokens",
                    "output_tokens",
                ],
            );
            if !ajeno && n > 0 {
                t.get_or_insert_default().tokens = n
            }
        }
        Agente::Claude if v["subtype"] == "compact_boundary" => {
            t.get_or_insert_default().tokens = 0
        }
        Agente::Claude if v["type"] == "result" => {
            let ventana = v["modelUsage"]
                .as_object()
                .into_iter()
                .flat_map(|m| m.values())
                .filter_map(|m| m["contextWindow"].as_u64())
                .max();
            if let (Some(t), Some(ventana)) = (t.as_mut(), ventana) {
                t.ventana = ventana
            }
        }
        Agente::Codex if v["payload"]["type"] == "token_count" => {
            let info = &v["payload"]["info"];
            let n = suma(
                &info["last_token_usage"],
                &["input_tokens", "output_tokens"],
            );
            if n > 0 {
                *t = Some(Tamano {
                    tokens: n,
                    ventana: info["model_context_window"].as_u64().unwrap_or_default(),
                })
            }
        }
        _ => {}
    }
    *t != antes
}
/// Los registros de Codex se guardan por fecha y su nombre acaba en el hilo.
fn registro_codex(hilo: &str) -> Option<PathBuf> {
    let fin = format!("-{hilo}.jsonl");
    let mut nivel = vec![PathBuf::from(std::env::var_os("HOME")?).join(".codex/sessions")];
    for _ in 0..3 {
        nivel = nivel
            .iter()
            .filter_map(|d| fs::read_dir(d).ok())
            .flat_map(|d| d.flatten())
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .map(|e| e.path())
            .collect();
    }
    nivel.sort_unstable_by(|a, b| b.cmp(a));
    nivel
        .iter()
        .filter_map(|d| fs::read_dir(d).ok())
        .flat_map(|d| d.flatten())
        .find(|e| e.file_name().to_string_lossy().ends_with(&fin))
        .map(|e| e.path())
}
/// Lo último que anotó la CLI en su registro. Basta el final: puede ocupar cientos de MB.
pub(super) fn leer(agente: Agente, carpetas: &[&Path], hilo: &str) -> Option<Tamano> {
    const FINAL: u64 = 12_000_000;
    if !hilo_valido(agente, hilo) {
        return None;
    }
    let path = match agente {
        Agente::Codex => registro_codex(hilo)?,
        Agente::Claude => carpetas
            .iter()
            .filter_map(|d| proveedores::proyecto_claude(d).ok())
            .map(|d| d.join(format!("{hilo}.jsonl")))
            .find(|p| p.is_file())?,
        _ => return None,
    };
    let mut f = fs::File::open(path).ok()?;
    let desde = f.metadata().ok()?.len().saturating_sub(FINAL);
    f.seek(SeekFrom::Start(desde)).ok()?;
    let mut t = None;
    for l in BufReader::new(f).split(b'\n').map_while(Result::ok) {
        if let Ok(v) = serde_json::from_slice(&l) {
            anotar(agente, &v, &mut t);
        }
    }
    t
}
#[derive(Deserialize)]
pub(super) struct Pedido {
    id: String,
}
/// Para conversaciones que todavía no han tenido un turno desde que se guarda este dato.
pub(super) fn obtener(c: &Contexto, p: Pedido) -> Result<Option<Tamano>, Error> {
    let chat = super::leer(&archivo(&carpeta(c)?, &p.id)?)?;
    let ws = &c.exigir_workspace()?.ruta;
    let Some(hilo) = &chat.hilo else {
        return Ok(None);
    };
    let dir = herramientas::directorio(ws, &chat.opciones.sub)?;
    Ok(leer(chat.agente, &[&dir, Path::new(ws)], hilo))
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn sigue_el_ultimo_paso_y_la_compactacion() {
        let mut t = None;
        let paso = |n: u64| json!({"type":"assistant","message":{"usage":{"input_tokens":2,"cache_read_input_tokens":n,"output_tokens":8}}});
        assert!(anotar(Agente::Claude, &paso(90), &mut t));
        let mut ajeno = paso(5000);
        ajeno["parent_tool_use_id"] = json!("x");
        assert!(!anotar(Agente::Claude, &ajeno, &mut t));
        assert_eq!(t.unwrap().tokens, 100);
        anotar(
            Agente::Claude,
            &json!({"type":"result","modelUsage":{"a":{"contextWindow":200},"b":{"contextWindow":1000}}}),
            &mut t,
        );
        anotar(
            Agente::Claude,
            &json!({"type":"system","subtype":"compact_boundary"}),
            &mut t,
        );
        assert_eq!(
            t,
            Some(Tamano {
                tokens: 0,
                ventana: 1000
            })
        );
    }
}
