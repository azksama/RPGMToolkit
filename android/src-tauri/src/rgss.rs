use base64::{engine::general_purpose::STANDARD as B64, Engine};
use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use serde_json::{json, Value};
use crate::marshal::{Data, Table, Value as Field};
use std::io::{Read, Write};

pub const CODE: &str = include_str!("../resources/RPGMToolkit.rb");
pub const LIMIT: usize = 16 * 1024 * 1024;
const NAME: &[u8] = b"RPGMToolkit";

struct Scripts {
    table: Table,
    root: Field,
    count: usize,
    toolkit: Option<(usize, Field)>,
}

impl Scripts {
    fn read(data: &[u8]) -> Result<Self, String> {
        let (table, root) = Table::decode(data)?;
        let Some(Data::Array(rows)) = table.data(root) else {
            return Err("Tableau de scripts absent.".into());
        };
        let mut count = 0;
        let mut toolkit = None;
        for (index, &entry) in rows.iter().enumerate() {
            if entry == Field::Nil { continue; }
            let problem = |code: &str| format!("RGSS_ROW_{code}#{}", index + 1);
            let Some(Data::Array(fields)) = table.data(entry) else { return Err(problem("ARRAY")); };
            let name = fields.get(1).copied().unwrap_or(Field::Nil);
            let body = fields.get(2).copied().unwrap_or(Field::Nil);
            if body == Field::Nil && (name == Field::Nil || table.string(name) == Some(b""))
                && fields.len() <= 3 {
                continue;
            }
            if !matches!(name, Field::Nil) && table.string(name).is_none() {
                return Err(problem("NAME"));
            }
            if table.string(body).is_none() { return Err(problem("BODY")); }
            count += 1;
            if table.string(name) == Some(NAME) && toolkit.replace((index, body)).is_some() {
                return Err("Plusieurs scripts RPGMToolkit existent.".into());
            }
        }
        if count == 0 && !rows.is_empty() { return Err("Aucune section de script RGSS lisible.".into()); }
        Ok(Self { table, root, count, toolkit })
    }

    fn code(&self) -> Result<Option<String>, String> {
        self.toolkit.map(|(_, body)| unpack_code(self.table.string(body).unwrap())).transpose()
    }
}
pub fn unpack_code(data: &[u8]) -> Result<String, String> {
    let mut bytes = Vec::new();
    ZlibDecoder::new(data)
        .take((LIMIT + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > LIMIT {
        return Err("Script décompressé trop volumineux.".into());
    }
    String::from_utf8(bytes).map_err(|_| "Script Toolkit non UTF-8.".into())
}
pub fn inspect_scripts(data: &[u8]) -> Result<(usize, Option<String>), String> {
    let scripts = Scripts::read(data)?;
    Ok((scripts.count, scripts.code()?))
}
pub fn patch_scripts(data: &[u8], uninstall: bool) -> Result<Vec<u8>, String> {
    let mut scripts = Scripts::read(data)?;
    let old = scripts.code()?;
    if (uninstall && old.is_none()) || (!uninstall && old.as_deref() == Some(CODE)) {
        return Ok(data.to_vec());
    }
    let table = &mut scripts.table;
    if let Some((index, _)) = scripts.toolkit {
        table.array_mut(scripts.root).unwrap().remove(index);
    }
    if !uninstall {
        let mut z = ZlibEncoder::new(Vec::new(), Compression::default());
        z.write_all(CODE.as_bytes()).map_err(|e| e.to_string())?;
        let name = table.add(Data::String(NAME.to_vec()));
        let body = table.add(Data::String(z.finish().map_err(|e| e.to_string())?));
        let row = table.add(Data::Array(vec![Field::Int(1600001), name, body]));
        table.array_mut(scripts.root).unwrap().insert(0, row);
    }
    table.encode(scripts.root)
}
pub fn decode(s: &str) -> Result<Vec<u8>, String> {
    if s.len() > LIMIT * 2 {
        return Err("Données RGSS trop volumineuses.".into());
    }
    B64.decode(s).map_err(|_| "Données RGSS invalides.".into())
}
pub fn b64(bytes: &[u8]) -> String {
    B64.encode(bytes)
}
pub fn bundle(ini: &[u8], original: &[u8], scripts: &[u8]) -> String {
    json!({"ini":b64(ini),"originalIni":b64(original),"scripts":b64(scripts)}).to_string()
}
pub fn fields(registry: &str) -> Result<(Vec<u8>, Vec<u8>, Vec<u8>), String> {
    let v: Value = serde_json::from_str(registry).map_err(|_| "État RGSS invalide.")?;
    let get = |k: &str| decode(v[k].as_str().ok_or("Champ RGSS absent.")?);
    Ok((get("ini")?, get("originalIni")?, get("scripts")?))
}
pub fn script_path(ini: &[u8]) -> Result<(String, String), String> {
    let mut section = false;
    let mut found = None;
    for line in ini.split(|b| *b == b'\n') {
        let s = String::from_utf8_lossy(line);
        let s = s.trim().trim_start_matches('\u{feff}');
        if s.starts_with('[') {
            section = s.eq_ignore_ascii_case("[Game]");
            continue;
        }
        if section {
            if let Some((key, value)) = s.split_once('=') {
                if key.trim().eq_ignore_ascii_case("Scripts") {
                    if found.is_some() {
                        return Err("Plusieurs chemins Scripts dans Game.ini.".into());
                    }
                    let path = value.trim().replace('\\', "/");
                    if !path.is_ascii()
                        || path.starts_with('/')
                        || path.contains(':')
                        || path
                            .split('/')
                            .any(|p| p.is_empty() || p == ".." || p == ".")
                    {
                        return Err("Chemin des scripts non pris en charge.".into());
                    }
                    let lower = path.to_lowercase();
                    let engine = if lower.ends_with(".rvdata2") {
                        "VX Ace"
                    } else if lower.ends_with(".rvdata") {
                        "VX"
                    } else if lower.ends_with(".rxdata") {
                        "XP"
                    } else {
                        return Err("Extension de scripts RGSS inconnue.".into());
                    };
                    found = Some((path, engine.into()));
                }
            }
        }
    }
    found.ok_or("Chemin Scripts absent de Game.ini.".into())
}
pub fn target(ini: &[u8]) -> Result<String, String> {
    let (p, _) = script_path(ini)?;
    Ok(format!(
        "RPGMToolkit/Scripts.{}",
        p.rsplit('.').next().unwrap()
    ))
}
pub fn redirect(ini: &[u8]) -> Result<Vec<u8>, String> {
    let path = target(ini)?;
    let mut out = Vec::new();
    let mut section = false;
    for line in ini.split_inclusive(|b| *b == b'\n') {
        let text = String::from_utf8_lossy(line);
        let trimmed = text.trim().trim_start_matches('\u{feff}');
        if trimmed.starts_with('[') {
            section = trimmed.eq_ignore_ascii_case("[Game]")
        }
        if section
            && trimmed
                .split_once('=')
                .is_some_and(|(k, _)| k.trim().eq_ignore_ascii_case("Scripts"))
        {
            let eq = line.iter().position(|b| *b == b'=').unwrap();
            out.extend_from_slice(&line[..=eq]);
            out.extend(path.replace('/', "\\").as_bytes());
            if line.ends_with(b"\r\n") {
                out.extend(b"\r\n")
            } else if line.ends_with(b"\n") {
                out.push(b'\n')
            }
        } else {
            out.extend_from_slice(line)
        }
    }
    Ok(out)
}
pub fn inspect(
    registry: String,
    mut info: crate::engine::Inspection,
) -> Result<crate::engine::Snapshot, String> {
    let (ini, original, scripts) = fields(&registry)?;
    let (_, engine) = script_path(&original)?;
    let (count, code) = inspect_scripts(&scripts)?;
    info.engine = engine;
    info.plugin_count = count;
    info.status = if code.is_some() && ini == redirect(&original)? {
        "installed"
    } else if code.is_some() {
        "incomplete"
    } else {
        "absent"
    }
    .into();
    info.fingerprint = crate::engine::fingerprint(&registry, None);
    Ok(crate::engine::Snapshot {
        info,
        registry,
        previous_mod: code,
    })
}
pub fn patch(registry: &str, uninstall: bool) -> Result<String, String> {
    let (_, original, scripts) = fields(registry)?;
    let ini = if uninstall {
        original.clone()
    } else {
        redirect(&original)?
    };
    let scripts = patch_scripts(&scripts, uninstall)?;
    Ok(bundle(&ini, &original, &scripts))
}
pub fn legacy(engine: &str) -> bool {
    matches!(engine, "XP" | "VX" | "VX Ace")
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    pub fn fixture() -> Vec<u8> {
        let mut table = Table::default();
        let mut z = ZlibEncoder::new(Vec::new(), Compression::default());
        z.write_all(b"$original = true").unwrap();
        let name = table.add(Data::String(b"Main".to_vec()));
        let body = table.add(Data::String(z.finish().unwrap()));
        let row = table.add(Data::Array(vec![Field::Int(42), name, body]));
        let root = table.add(Data::Array(vec![row]));
        table.encode(root).unwrap()
    }
    #[test]
    fn scripts_roundtrip() {
        let original = fixture();
        let installed = patch_scripts(&original, false).unwrap();
        assert_eq!(inspect_scripts(&installed).unwrap(), (2, Some(CODE.into())));
        assert_eq!(patch_scripts(&installed, false).unwrap(), installed);
        assert_eq!(patch_scripts(&installed, true).unwrap(), original);
    }
    #[test]
    fn ini_roundtrip() {
        for (ext, engine) in [("rxdata", "XP"), ("rvdata", "VX"), ("rvdata2", "VX Ace")] {
            let ini = format!(
                "[Game]\r\nLibrary=RGSS.dll\r\nScripts=Data\\Scripts.{ext}\r\nTitle=Test\r\n"
            );
            assert_eq!(script_path(ini.as_bytes()).unwrap().1, engine);
            let state = bundle(ini.as_bytes(), ini.as_bytes(), &fixture());
            let installed = patch(&state, false).unwrap();
            let (current, original, _) = fields(&installed).unwrap();
            assert_eq!(original, ini.as_bytes());
            assert!(String::from_utf8(current)
                .unwrap()
                .contains("Scripts=RPGMToolkit\\Scripts."));
            assert_eq!(
                fields(&patch(&installed, true).unwrap()).unwrap().0,
                ini.as_bytes()
            );
        }
    }
    #[test]
    fn preserves_large_script_ids_and_object_links() {
        // Marshal.dump([[2**31, "Main", ""], [2**31, "Main", ""]]) on 32-bit Ruby.
        let data = [4, 8, b'[', 7, b'[', 8, b'l', b'+', 7, 0, 0, 0, 128,
            b'"', 9, b'M', b'a', b'i', b'n', b'"', 0,
            b'[', 8, b'@', 7, b'@', 8, b'@', 9];
        assert_eq!(inspect_scripts(&data).unwrap(), (2, None));
        let installed = patch_scripts(&data, false).unwrap();
        assert_eq!(inspect_scripts(&installed).unwrap(), (3, Some(CODE.into())));
        assert_eq!(patch_scripts(&installed, true).unwrap(), data);
    }
    #[test]
    fn ruby_sections_keep_metadata_encodings_and_shared_objects() {
        // Ruby Marshal.dump of separators and two four-column rows sharing their name, body and hash.
        let original = decode("BAhbCjBbAFsJMEkiC1NoYXJlZAY6DWVuY29kaW5nIgpDUDg1MCIXeJxTVkjLrCgpLUrlAgARqQNVewc6C2xvY2FsZUkiB2phBjsAQAk6CnJhdGlvZggwLjVbCUkiC2N1c3RvbQY7AEAJQAhACkALWwhpL0kiAAY7AEAJMA==").unwrap();
        assert_eq!(inspect_scripts(&original).unwrap(), (2, None));
        let installed = patch_scripts(&original, false).unwrap();
        assert_eq!(inspect_scripts(&installed).unwrap(), (3, Some(CODE.into())));
        assert_eq!(patch_scripts(&installed, true).unwrap(), original);
    }

    #[test]
    fn invalid_rows_report_only_the_field_and_ordinal() {
        let mut table = Table::default();
        let private = table.add(Data::String(b"PRIVATE section".to_vec()));
        let invalid = table.add(Data::Array(vec![Field::Int(1), private, Field::Bool(false)]));
        let root = table.add(Data::Array(vec![Field::Nil, invalid]));
        let data = table.encode(root).unwrap();
        assert_eq!(inspect_scripts(&data).unwrap_err(), "RGSS_ROW_BODY#2");
        assert_eq!(patch_scripts(&data, false).unwrap_err(), "RGSS_ROW_BODY#2");
    }
    #[test]
    fn rejects_truncated_and_invalid_bignums() {
        for bytes in [vec![4, 8, b'l', b'?', 0], vec![4, 8, b'l', b'+', 7, 0]] {
            assert!(inspect_scripts(&bytes).is_err());
        }
    }
    #[test]
    fn rejects_bad_data() {
        for b in [vec![], vec![4, 8, b'o'], vec![4, 8, b'[', 6, b'@', 0]] {
            assert!(inspect_scripts(&b).is_err())
        }
        assert!(script_path(b"[Game]\nScripts=../Scripts.rvdata2").is_err());
    }
}
