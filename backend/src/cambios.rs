//! Archivos que modificó cada respuesta. El resumen va en la conversación y las líneas, aparte,
//! para no enviarlas cada vez que se lista el historial.
use super::*;

/// Por archivo y respuesta. A partir de aquí se siguen contando líneas, pero no se guardan.
const MAX_DIFF: usize = 200_000;

/// Lo que informa la CLI sobre un archivo durante el turno.
#[derive(Default)]
pub(super) struct Cambio {
    ruta: String,
    nuevo: bool,
    borrado: bool,
    /// Codex solo informa los nombres.
    lineas: Option<(usize, usize)>,
    diff: String,
    parcial: bool,
}
#[derive(Deserialize, Serialize)]
pub(super) struct Resumen {
    pub(super) ruta: String,
    pub(super) nuevo: bool,
    #[serde(default)]
    pub(super) borrado: bool,
    /// La persona lo devolvió a como estaba antes de la respuesta.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(super) deshecho: bool,
    mas: Option<usize>,
    menos: Option<usize>,
}
#[derive(Deserialize, Serialize)]
pub(super) struct Cambios {
    /// Posición original de la respuesta: da nombre al archivo con las líneas.
    pub(super) registro: usize,
    pub(super) archivos: Vec<Resumen>,
    /// Salió del registro de Claude, que no detalla lo que cambió un comando.
    #[serde(default)]
    pub(super) recuperado: bool,
}
#[derive(Deserialize, Serialize)]
pub(super) struct Detalle {
    pub(super) diff: String,
    pub(super) parcial: bool,
    pub(super) protegido: bool,
}
#[derive(Deserialize)]
pub(super) struct Solicitud {
    id: String,
    registro: usize,
}

fn entrada<'a>(lista: &'a mut Vec<Cambio>, ruta: &str) -> &'a mut Cambio {
    let i = lista
        .iter()
        .position(|c| c.ruta == ruta)
        .unwrap_or_else(|| {
            lista.push(Cambio {
                ruta: ruta.into(),
                ..Default::default()
            });
            lista.len() - 1
        });
    &mut lista[i]
}
impl Cambio {
    pub(super) fn de(ruta: String, nuevo: bool, borrado: bool) -> Self {
        Self {
            ruta,
            nuevo,
            borrado,
            ..Default::default()
        }
    }
    pub(super) fn ruta(&self) -> &str {
        &self.ruta
    }
    pub(super) fn tramo(&mut self, cabecera: String, lineas: &[String]) {
        let (mas, menos) = self.lineas.get_or_insert_default();
        *mas += lineas.iter().filter(|l| l.starts_with('+')).count();
        *menos += lineas.iter().filter(|l| l.starts_with('-')).count();
        let largo = cabecera.len() + lineas.iter().map(|l| l.len() + 1).sum::<usize>() + 1;
        // Un tramo entra entero o no entra: cortado no se podría leer.
        if self.parcial || self.diff.len() + largo > MAX_DIFF {
            self.parcial = true;
            return;
        }
        self.diff.push_str(&cabecera);
        self.diff.push('\n');
        for l in lineas {
            self.diff.push_str(l);
            self.diff.push('\n');
        }
    }
}

/// Solo cuenta lo que la CLI confirma como hecho, no lo que el agente intentó.
pub(super) fn anotar(agente: Agente, v: &Value, lista: &mut Vec<Cambio>) {
    match agente {
        Agente::Claude if v["type"] == "user" => {
            // En directo y en el registro de la sesión el campo se escribe distinto.
            let r = match &v["tool_use_result"] {
                Value::Null => &v["toolUseResult"],
                r => r,
            };
            let (Some(ruta), Some(tramos)) =
                (r["filePath"].as_str(), r["structuredPatch"].as_array())
            else {
                return;
            };
            if r["type"] == "create" {
                let lineas: Vec<String> = r["content"]
                    .as_str()
                    .unwrap_or_default()
                    .lines()
                    .map(|l| format!("+{l}"))
                    .collect();
                let c = entrada(lista, ruta);
                c.nuevo = true;
                c.tramo(format!("@@ -0,0 +1,{} @@", lineas.len()), &lineas);
                return;
            }
            for t in tramos {
                let lineas: Vec<String> = t["lines"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|l| l.as_str().map(str::to_owned))
                    .collect();
                let n = |k: &str| t[k].as_u64().unwrap_or_default();
                entrada(lista, ruta).tramo(
                    format!(
                        "@@ -{},{} +{},{} @@",
                        n("oldStart"),
                        n("oldLines"),
                        n("newStart"),
                        n("newLines")
                    ),
                    &lineas,
                );
            }
        }
        Agente::Codex
            if v["type"] == "item.completed"
                && v["item"]["type"] == "file_change"
                && v["item"]["status"] != "failed" =>
        {
            for x in v["item"]["changes"].as_array().into_iter().flatten() {
                if let Some(ruta) = x["path"].as_str() {
                    let nuevo = x["kind"] == "add" || x["kind"]["type"] == "add";
                    entrada(lista, ruta).nuevo |= nuevo;
                }
            }
        }
        _ => {}
    }
}

/// Guarda las líneas junto a la conversación y devuelve el resumen. `raiz` acorta las rutas.
pub(super) fn guardar(
    chat: &Path,
    registro: usize,
    raiz: &Path,
    lista: Vec<Cambio>,
) -> Result<Option<Cambios>, Error> {
    if lista.is_empty() {
        return Ok(None);
    }
    // La CLI puede informar la ruta real aunque el workspace se abriera por un enlace.
    let real = raiz.canonicalize().unwrap_or_else(|_| raiz.to_path_buf());
    let mut archivos = vec![];
    let mut detalles = vec![];
    for c in lista {
        let p = Path::new(&c.ruta);
        let ruta = p
            .strip_prefix(raiz)
            .or_else(|_| p.strip_prefix(&real))
            .unwrap_or(p)
            .to_string_lossy()
            .into_owned();
        // Las líneas de un .env o una llave no se copian a la conversación.
        let protegido = ruta.split('/').any(argos_sidecar::protegidos::es_protegido);
        archivos.push(Resumen {
            ruta,
            nuevo: c.nuevo,
            borrado: c.borrado,
            deshecho: false,
            mas: c.lineas.map(|l| l.0),
            menos: c.lineas.map(|l| l.1),
        });
        detalles.push(Detalle {
            diff: if protegido { String::new() } else { c.diff },
            parcial: c.parcial,
            protegido,
        });
    }
    let dir = adjuntas::carpeta_de(chat);
    fs::create_dir_all(&dir).map_err(error)?;
    let datos = serde_json::to_vec(&detalles).map_err(error)?;
    fs::write(dir.join(format!("cambios-{registro}.json")), datos).map_err(error)?;
    Ok(Some(Cambios {
        registro,
        archivos,
        recuperado: false,
    }))
}

pub(super) fn obtener(c: &Contexto, t: Solicitud) -> Result<Value, Error> {
    let path = archivo(&carpeta(c)?, &t.id)?;
    if !leer(&path)?
        .cambios
        .values()
        .any(|x| x.registro == t.registro)
    {
        return Err(error("Cambios no disponibles en esta conversación"));
    }
    Ok(json!(detalles(&path, t.registro)?))
}
pub(super) fn detalles(chat: &Path, registro: usize) -> Result<Vec<Detalle>, Error> {
    let archivo = adjuntas::carpeta_de(chat).join(format!("cambios-{registro}.json"));
    serde_json::from_slice(&fs::read(archivo).map_err(error)?).map_err(error)
}
