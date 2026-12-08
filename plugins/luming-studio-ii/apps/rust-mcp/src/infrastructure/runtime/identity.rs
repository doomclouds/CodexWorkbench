use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use uuid::Uuid;

const BUILD_FILES: &[&str] = &[
    "app.html",
    "backend.mjs",
    "resvg.wasm",
    "server.mjs",
    "svg-preview-worker.mjs",
];

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Identity {
    pub(super) protocol: u32,
    pub(super) instance_id: String,
    pub(super) build: String,
    pub(super) version: String,
    pub(super) actor_id: String,
    pub(super) pid: u32,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Service {
    pub(super) origin: String,
    pub(super) token: String,
    pub(super) agent_token: String,
    #[serde(default)]
    pub(super) protocol: Option<u32>,
    #[serde(default)]
    pub(super) instance_id: Option<String>,
    #[serde(default)]
    pub(super) build: Option<String>,
    version: String,
    pub(super) actor_id: String,
    pub(super) pid: u32,
    #[serde(default)]
    pub(super) superseded: Vec<String>,
}

impl Service {
    pub(super) fn new(
        origin: String,
        token: String,
        agent_token: String,
        identity: Identity,
        superseded: Vec<String>,
    ) -> Self {
        Self {
            origin,
            token,
            agent_token,
            protocol: Some(identity.protocol),
            instance_id: Some(identity.instance_id),
            build: Some(identity.build),
            version: identity.version,
            actor_id: identity.actor_id,
            pid: identity.pid,
            superseded,
        }
    }

    pub(super) fn identity(&self) -> Option<Identity> {
        let identity = Identity {
            protocol: self.protocol?,
            instance_id: self.instance_id.clone()?,
            build: self.build.clone()?,
            version: self.version.clone(),
            actor_id: self.actor_id.clone(),
            pid: self.pid,
        };
        (identity.protocol == 1
            && valid_instance(&identity.instance_id)
            && valid_hash(&identity.build))
        .then_some(identity)
    }

    fn valid(&self) -> bool {
        self.pid > 0
            && valid_version(&self.version)
            && valid_origin(&self.origin)
            && valid_token(&self.token)
            && valid_token(&self.agent_token)
            && self.token != self.agent_token
            && self.superseded.iter().all(|key| valid_release_key(key))
    }
}

#[derive(Deserialize)]
struct Manifest {
    name: String,
    version: String,
}

pub(super) struct Release {
    pub(super) version: String,
    pub(super) build: String,
    pub(super) html: super::snapshot::PanelSnapshot,
}

impl Release {
    pub(super) fn read(runtime: &Path) -> Result<Self, String> {
        let version = read_version(runtime)?;
        let file = runtime.join("app.html");
        let (html, html_hash) = super::snapshot::PanelSnapshot::capture(&file)
            .map_err(|error| format!("{}: {error}", file.display()))?;
        let build = fingerprint(runtime, &html_hash)
            .map_err(|error| format!("{}: {error}", runtime.display()))?;
        Ok(Self {
            version,
            build,
            html,
        })
    }

    pub(super) fn key(&self) -> String {
        release_key(&self.version, &self.build)
    }

    pub(super) fn matches(&self, identity: &Identity) -> bool {
        self.version == identity.version && self.build == identity.build
    }

    pub(super) fn identity(&self, actor: &str, instance_id: String, pid: u32) -> Identity {
        Identity {
            protocol: 1,
            instance_id,
            build: self.build.clone(),
            version: self.version.clone(),
            actor_id: actor.to_owned(),
            pid,
        }
    }

    pub(super) fn superseded(&self, existing: Option<&Service>) -> Vec<String> {
        let Some(existing) = existing else {
            return Vec::new();
        };
        let mut keys = Vec::new();
        for key in &existing.superseded {
            if !keys.contains(key) {
                keys.push(key.clone());
            }
        }
        if let Some(prior) = existing.identity() {
            let key = release_key(&prior.version, &prior.build);
            if !keys.contains(&key) {
                keys.push(key);
            }
        }
        let release = self.key();
        keys.retain(|key| key != &release);
        keys
    }
}

pub(super) fn release_key(version: &str, build: &str) -> String {
    format!("{version}:{build}")
}

fn valid_release_key(key: &str) -> bool {
    key.split_once(':')
        .is_some_and(|(version, hash)| valid_version(version) && valid_hash(hash))
}

fn valid_hash(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(lower_hex)
}

fn lower_hex(byte: u8) -> bool {
    byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)
}

pub(super) fn valid_instance(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(index, byte)| {
            if [8, 13, 18, 23].contains(&index) {
                byte == b'-'
            } else {
                lower_hex(byte)
            }
        })
}

fn valid_version(value: &str) -> bool {
    (1..=96).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".+-".contains(&byte))
}

fn valid_token(value: &str) -> bool {
    value.len() == 43
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

pub(super) fn valid_origin(value: &str) -> bool {
    let Some(port) = value.strip_prefix("http://127.0.0.1:") else {
        return false;
    };
    port.parse::<u16>().is_ok_and(|port_number| {
        port_number > 0 && port_number != 80 && port_number.to_string() == port
    })
}

pub(super) fn read_service(path: &Path) -> Result<Option<Service>, String> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string()),
    };
    let service: Service = serde_json::from_slice(&bytes)
        .map_err(|_| String::from("Invalid Studio service record."))?;
    if !service.valid() {
        return Err(String::from("Invalid Studio service record."));
    }
    Ok(Some(service))
}

fn read_version(runtime: &Path) -> Result<String, String> {
    let file = runtime.join("../plugin.json");
    let bytes = fs::read(&file).map_err(|error| format!("{}: {error}", file.display()))?;
    let manifest: Manifest = serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
    if manifest.name != "luming-studio-ii" || !valid_version(&manifest.version) {
        return Err(String::from(
            "The Studio runtime plugin manifest is missing or incompatible.",
        ));
    }
    Ok(manifest.version)
}

fn fingerprint(runtime: &Path, html: &[u8; 32]) -> io::Result<String> {
    let mut files: Vec<_> = BUILD_FILES
        .iter()
        .map(|name| PathBuf::from(*name))
        .collect();
    collect_web_files(runtime, &PathBuf::from("web"), &mut files)?;
    let mut entries = files
        .iter()
        .map(|path| (normalized(path), path))
        .collect::<Vec<_>>();
    entries.sort_by(|left, right| left.0.encode_utf16().cmp(right.0.encode_utf16()));
    let mut digest = Sha256::new();
    for (name, path) in entries {
        digest.update(name.as_bytes());
        digest.update([0]);
        digest.update(file_digest(runtime, path, html)?);
    }
    Ok(format!("{:x}", digest.finalize()))
}

fn collect_web_files(root: &Path, directory: &Path, files: &mut Vec<PathBuf>) -> io::Result<()> {
    if !fs::symlink_metadata(root.join(directory))?.is_dir() {
        return Err(io::Error::other(
            "The managed Studio Web root must be a regular directory.",
        ));
    }
    for entry in fs::read_dir(root.join(directory))? {
        let entry = entry?;
        let path = directory.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_symlink() {
            return Err(io::Error::other(
                "The managed Studio Web build must contain regular files.",
            ));
        }
        if kind.is_dir() {
            collect_web_files(root, &path, files)?;
        } else if kind.is_file() {
            files.push(path);
        }
    }
    Ok(())
}

fn file_digest(root: &Path, path: &Path, html: &[u8; 32]) -> io::Result<[u8; 32]> {
    if path == Path::new("app.html") {
        return Ok(*html);
    }
    let mut digest = Sha256::new();
    let mut input = fs::File::open(root.join(path))?;
    io::copy(&mut input, &mut digest)?;
    Ok(digest.finalize().into())
}

fn normalized(path: &Path) -> String {
    path.iter()
        .map(|part| part.to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

pub(super) fn instance_id() -> String {
    Uuid::new_v4().to_string()
}
