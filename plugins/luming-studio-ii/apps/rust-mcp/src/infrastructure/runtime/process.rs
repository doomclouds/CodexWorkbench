use super::super::platform_path::external_path;
use super::http;
use super::identity::{self, Release, Service};
use super::lock::StartLock;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use std::env;
use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};
#[cfg(windows)]
use sysinfo::{Pid, ProcessRefreshKind, ProcessStatus, ProcessesToUpdate, System};

const START_TIMEOUT: Duration = Duration::from_secs(15);
const HANDOFF_TIMEOUT: Duration = Duration::from_secs(8);

pub(super) struct Launch<'a> {
    pub(super) runtime: &'a Path,
    pub(super) data: &'a Path,
    pub(super) actor: &'a str,
    pub(super) release: &'a Release,
    pub(super) client: &'a ureq::Agent,
}

pub(super) fn setup_data_root(path: &Path) -> io::Result<PathBuf> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)?;
    fs::canonicalize(path)
}

#[cfg(unix)]
pub(super) fn alive(pid: u32) -> bool {
    let Some(pid) = i32::try_from(pid)
        .ok()
        .and_then(rustix::process::Pid::from_raw)
    else {
        return false;
    };
    matches!(
        rustix::process::test_kill_process(pid),
        Ok(()) | Err(rustix::io::Errno::PERM)
    )
}

#[cfg(windows)]
pub(super) fn alive(pid: u32) -> bool {
    let pid = Pid::from_u32(pid);
    let mut system = System::new();
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        true,
        ProcessRefreshKind::nothing(),
    );
    system.process(pid).is_some_and(|process| {
        !matches!(
            process.status(),
            ProcessStatus::Dead | ProcessStatus::Zombie
        )
    })
}

pub(super) fn wait_for_handoff(pid: u32) -> Result<(), String> {
    let started = Instant::now();
    while alive(pid) {
        if started.elapsed() >= HANDOFF_TIMEOUT {
            return Err(String::from("现有 Studio 后台正在退出，请稍后重新连接。"));
        }
        thread::sleep(Duration::from_millis(100));
    }
    Ok(())
}

impl Launch<'_> {
    pub(super) fn start(
        &self,
        prior: Option<&Service>,
        state: &Path,
        lock: &StartLock,
    ) -> Result<Service, String> {
        let credentials = Credentials::allocate()?;
        let mut child = self
            .command(&credentials)
            .map_err(|error| error.to_string())?
            .spawn()
            .map_err(|error| format!("Unable to start the Studio background service: {error}"))?;
        let result = self.authenticate(&mut child, credentials, prior, state, lock);
        finish_child(child, result.is_ok());
        result
    }

    fn command(&self, credentials: &Credentials) -> io::Result<Command> {
        let log = private_file(&self.data.join("backend.log"), false)?;
        let node = env::var_os("LUMING_STUDIO_II_NODE").unwrap_or_else(|| OsString::from("node"));
        let mut command = Command::new(node);
        command
            .arg(external_path(&self.runtime.join("backend.mjs")).as_os_str())
            .current_dir(external_path(self.runtime).as_ref())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::from(log))
            .env(
                "LUMING_STUDIO_II_DB",
                external_path(&self.data.join("studio.sqlite")).as_os_str(),
            )
            .env("LUMING_STUDIO_II_ACTOR", self.actor)
            .env("LUMING_STUDIO_II_TOKEN", &credentials.token)
            .env("LUMING_STUDIO_II_AGENT_TOKEN", &credentials.agent)
            .env("LUMING_STUDIO_II_PORT", "0")
            .env(
                "LUMING_STUDIO_II_WEB_ROOT",
                external_path(&self.runtime.join("web")).as_os_str(),
            )
            .env("LUMING_STUDIO_II_SERVICE_INSTANCE", &credentials.instance)
            .env("LUMING_STUDIO_II_SERVICE_VERSION", &self.release.version);
        detach(&mut command);
        Ok(command)
    }

    fn authenticate(
        &self,
        child: &mut Child,
        credentials: Credentials,
        prior: Option<&Service>,
        state: &Path,
        lock: &StartLock,
    ) -> Result<Service, String> {
        let origin = ready_origin(child)?;
        let identity = self
            .release
            .identity(self.actor, credentials.instance, child.id());
        let service = Service::new(
            origin,
            credentials.token,
            credentials.agent,
            identity,
            self.release.superseded(prior),
        );
        http::verify(self.client, &service)?;
        lock.verify().map_err(|error| error.to_string())?;
        write_service(state, &service).map_err(|error| error.to_string())?;
        Ok(service)
    }
}

struct Credentials {
    instance: String,
    token: String,
    agent: String,
}

impl Credentials {
    fn allocate() -> Result<Self, String> {
        let mut bytes = [0; 64];
        getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
        Ok(Self {
            instance: identity::instance_id(),
            token: URL_SAFE_NO_PAD.encode(&bytes[..32]),
            agent: URL_SAFE_NO_PAD.encode(&bytes[32..]),
        })
    }
}

fn ready_origin(child: &mut Child) -> Result<String, String> {
    let output = child
        .stdout
        .take()
        .ok_or("Studio background service has no readiness channel.")?;
    let (send, receive) = mpsc::sync_channel(1);
    thread::Builder::new()
        .name(String::from("studio-backend-ready"))
        .spawn(move || {
            let mut reader = BufReader::new(output).take(128);
            let mut line = String::new();
            let outcome = reader.read_line(&mut line).map(|_| line);
            send.send(outcome)
        })
        .map_err(|error| error.to_string())?;
    let origin = receive
        .recv_timeout(START_TIMEOUT)
        .map_err(|_| String::from("Studio background service did not become ready."))?
        .map_err(|error| error.to_string())?;
    let origin = origin.trim_end_matches(['\r', '\n']);
    if !identity::valid_origin(origin) {
        return Err(String::from(
            "Studio must listen on a private loopback port.",
        ));
    }
    Ok(origin.to_owned())
}

fn finish_child(mut child: Child, running: bool) {
    if running {
        thread::spawn(move || {
            if let Err(error) = child.wait() {
                eprintln!("Studio background process could not be reaped: {error}");
            }
        });
    } else {
        if let Err(error) = child.kill() {
            eprintln!("Studio failed to stop its incomplete background process: {error}");
        }
        if let Err(error) = child.wait() {
            eprintln!("Studio incomplete background process could not be reaped: {error}");
        }
    }
}

fn private_file(path: &Path, exclusive: bool) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.write(true);
    if exclusive {
        options.create_new(true);
    } else {
        options.create(true).append(true);
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path)
}

fn write_service(path: &Path, service: &Service) -> io::Result<()> {
    let file_name = format!("service.json.{}", identity::instance_id());
    let temporary = path.with_file_name(file_name);
    update(&temporary, path, service).inspect_err(|_| {
        if let Err(error) = fs::remove_file(&temporary)
            && error.kind() != io::ErrorKind::NotFound
        {
            eprintln!("Studio temporary service record cleanup failed: {error}");
        }
    })
}

fn update(temporary: &Path, path: &Path, service: &Service) -> io::Result<()> {
    let mut file = private_file(temporary, true)?;
    serde_json::to_writer(&mut file, service)?;
    file.flush()?;
    drop(file);
    fs::rename(temporary, path)
}

#[cfg(unix)]
fn detach(command: &mut Command) {
    use std::os::unix::process::CommandExt;
    command.process_group(0);
}

#[cfg(windows)]
fn detach(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const DETACHED_PROCESS: u32 = 0x08;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0200;
    command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
}
