use crate::Source;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Default)]
pub(crate) struct Files {
    pub(crate) rust: Vec<PathBuf>,
    pub(crate) manifests: Vec<PathBuf>,
}

fn output_directory(root: &Path, path: &Path) -> bool {
    path == root.join("target") || path == root.join("lint").join("target")
}

fn scan(root: &Path, directory: &Path, files: &mut Files) -> io::Result<()> {
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        let path = entry.path();
        let kind = entry.file_type()?;

        if kind.is_symlink() {
            return Err(io::Error::other(format!(
                "symbolic links are prohibited in the Rust source tree: {}",
                path.display()
            )));
        }
        if kind.is_dir() && !output_directory(root, &path) {
            scan(root, &path, files)?;
        }
        if kind.is_file() {
            files.record(path);
        }
    }

    Ok(())
}

impl Files {
    fn record(&mut self, path: PathBuf) {
        if path.extension().is_some_and(|extension| extension == "rs") {
            self.rust.push(path);
        } else if path.file_name().is_some_and(|name| name == "Cargo.toml") {
            self.manifests.push(path);
        }
    }
}

pub(crate) fn discover(root: &Path) -> io::Result<Files> {
    let mut files = Files::default();
    scan(root, root, &mut files)?;
    files.rust.sort();
    files.manifests.sort();

    Ok(files)
}

pub(crate) fn source(root: &Path, path: PathBuf) -> io::Result<Source> {
    let text = fs::read_to_string(&path)?;

    Ok(Source {
        root: root.to_owned(),
        path,
        text,
    })
}
