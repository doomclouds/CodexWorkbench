use std::fs::{self, FileTimes};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, SystemTime};

const STALE: Duration = Duration::from_secs(10);
const REFRESH: Duration = Duration::from_secs(5);
const RETRIES: usize = 185;
const RETRY_DELAY: Duration = Duration::from_millis(150);

pub(super) struct StartLock {
    path: PathBuf,
    owned_time: Arc<Mutex<SystemTime>>,
    stop: Sender<()>,
    refresh: Option<JoinHandle<io::Result<()>>>,
}

impl StartLock {
    pub(super) fn acquire(root: &Path) -> io::Result<Self> {
        let path = root.join("service-start.lock");
        for attempt in 0..=RETRIES {
            if try_acquire(&path)? {
                return Self::start(path);
            }
            if attempt < RETRIES {
                thread::sleep(RETRY_DELAY);
            }
        }
        Err(io::Error::other(
            "Timed out waiting for the Studio service start lock.",
        ))
    }

    fn start(path: PathBuf) -> io::Result<Self> {
        let modified = lock_time(&path)?;
        let owned_time = Arc::new(Mutex::new(modified));
        let (stop, receiver) = mpsc::channel();
        let refresh = {
            let path = path.clone();
            let owned_time = owned_time.clone();
            thread::Builder::new()
                .name(String::from("studio-service-lock"))
                .spawn(move || refresh_lock(path, owned_time, receiver))
        };
        match refresh {
            Ok(refresh) => Ok(Self {
                path,
                owned_time,
                stop,
                refresh: Some(refresh),
            }),
            Err(error) => {
                remove_if_owned(&path, modified)?;
                Err(error)
            }
        }
    }

    pub(super) fn verify(&self) -> io::Result<()> {
        let expected = self.owned_time.lock().map_err(|_| lost_lock())?;
        check_time(&self.path, *expected)
    }

    pub(super) fn release(mut self) -> io::Result<()> {
        self.finish()
    }

    fn finish(&mut self) -> io::Result<()> {
        let Some(refresh) = self.refresh.take() else {
            return Ok(());
        };
        if self.stop.send(()).is_err() {
            return refresh.join().map_err(|_| lost_lock())?;
        }
        refresh.join().map_err(|_| lost_lock())??;
        let expected = self.owned_time.lock().map_err(|_| lost_lock())?;
        remove_if_owned(&self.path, *expected)
    }
}

impl Drop for StartLock {
    fn drop(&mut self) {
        if let Err(error) = self.finish() {
            eprintln!("Studio service lock cleanup failed: {error}");
        }
    }
}

fn lost_lock() -> io::Error {
    io::Error::other("The Studio service start lock is no longer owned.")
}

fn lock_time(path: &Path) -> io::Result<SystemTime> {
    let meta = fs::symlink_metadata(path)?;
    if !meta.is_dir() {
        return Err(io::Error::other(
            "The Studio service start lock must be a directory.",
        ));
    }
    meta.modified()
}

fn check_time(path: &Path, expected: SystemTime) -> io::Result<()> {
    if lock_time(path)? != expected {
        return Err(lost_lock());
    }
    Ok(())
}

fn try_acquire(path: &Path) -> io::Result<bool> {
    match fs::create_dir(path) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => remove_stale(path),
        Err(error) => Err(error),
    }
}

fn remove_stale(path: &Path) -> io::Result<bool> {
    let observed = match lock_time(path) {
        Ok(time) => time,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    };
    let stale = observed.elapsed().is_ok_and(|age| age > STALE);
    if stale && lock_time(path).is_ok_and(|current| current == observed) {
        match fs::remove_dir(path) {
            Ok(()) => (),
            Err(error) if error.kind() == io::ErrorKind::NotFound => (),
            Err(error) => return Err(error),
        }
    }
    Ok(false)
}

fn remove_if_owned(path: &Path, expected: SystemTime) -> io::Result<()> {
    check_time(path, expected)?;
    fs::remove_dir(path)
}

fn refresh_lock(
    path: PathBuf,
    owned_time: Arc<Mutex<SystemTime>>,
    receiver: Receiver<()>,
) -> io::Result<()> {
    while matches!(
        receiver.recv_timeout(REFRESH),
        Err(RecvTimeoutError::Timeout)
    ) {
        let mut expected = owned_time.lock().map_err(|_| lost_lock())?;
        check_time(&path, *expected)?;
        let timestamp = SystemTime::now();
        let times = FileTimes::new()
            .set_accessed(timestamp)
            .set_modified(timestamp);
        fs::set_times(&path, times)?;
        *expected = lock_time(&path)?;
    }
    Ok(())
}
