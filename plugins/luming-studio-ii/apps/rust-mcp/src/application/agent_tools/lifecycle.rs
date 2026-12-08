use std::collections::HashMap;
use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};

#[derive(Default)]
pub(crate) struct ActivityState {
    status: Mutex<Status>,
    changed: Condvar,
}

#[derive(Default)]
struct Status {
    joined: bool,
    closing: bool,
    reads: HashMap<String, bool>,
}

impl ActivityState {
    pub(super) fn join(&self) -> bool {
        let mut status = self.lock();
        if status.closing {
            return false;
        }
        status.joined = true;

        true
    }

    pub(super) fn closing(&self) -> bool {
        self.lock().closing
    }

    pub(super) fn register_read(&self, id: &str) -> bool {
        let mut status = self.lock();
        if status.closing {
            return false;
        }
        status.joined = true;
        status.reads.entry(id.to_owned()).or_insert(false);

        true
    }

    pub(super) fn read_finished(&self, id: &str) {
        if let Some(finished) = self.lock().reads.get_mut(id) {
            *finished = true;
            self.changed.notify_all();
        }
    }

    pub(super) fn wait_for_read(&self, id: &str) -> bool {
        let status = self
            .changed
            .wait_while(self.lock(), |status| {
                !status.closing && status.reads.get(id) == Some(&false)
            })
            .unwrap_or_else(PoisonError::into_inner);

        !status.closing
    }

    pub(super) fn unregister_read(&self, id: &str) {
        if self.lock().reads.remove(id).is_some() {
            self.changed.notify_all();
        }
    }

    pub(super) fn close(&self) -> bool {
        let mut status = self.lock();
        if status.closing {
            return false;
        }
        status.closing = true;
        self.changed.notify_all();
        let status = self
            .changed
            .wait_while(status, |status| !status.reads.is_empty())
            .unwrap_or_else(PoisonError::into_inner);

        status.joined
    }

    fn lock(&self) -> MutexGuard<'_, Status> {
        self.status.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests;
