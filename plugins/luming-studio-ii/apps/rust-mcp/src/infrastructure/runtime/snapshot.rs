use flate2::Compression;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};

type SnapshotFile = Arc<Mutex<File>>;

pub(super) struct PanelSnapshot(SnapshotFile);

impl PanelSnapshot {
    pub(super) fn capture(path: &Path) -> io::Result<(Self, [u8; 32])> {
        let mut source = File::open(path)?;
        let mut compressed = DeflateEncoder::new(tempfile::tempfile()?, Compression::fast());
        let mut digest = Sha256::new();
        let mut buffer = [0u8; 16 * 1024];
        loop {
            let count = source.read(&mut buffer)?;
            if count == 0 {
                break;
            }
            let chunk = &buffer[..count];
            compressed.write_all(chunk)?;
            digest.update(chunk);
        }
        let snapshot = Arc::new(Mutex::new(compressed.finish()?));
        Ok((Self(snapshot), digest.finalize().into()))
    }

    pub(super) fn reader(&self) -> Box<dyn Read + Send> {
        let reader = SnapshotReader {
            file: self.0.clone(),
            offset: 0,
        };
        Box::new(DeflateDecoder::new(reader))
    }
}

struct SnapshotReader {
    file: SnapshotFile,
    offset: u64,
}

impl Read for SnapshotReader {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let mut file = self
            .file
            .lock()
            .map_err(|_| io::Error::other("Cannot read Studio panel snapshot"))?;
        file.seek(SeekFrom::Start(self.offset))?;
        let count = file.read(buffer)?;
        self.offset += count as u64;
        Ok(count)
    }
}
