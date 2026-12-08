use std::env;
use std::path::{Path, PathBuf};

fn main() {
    let cargo = Path::new(env!("CARGO"));
    for tool in [
        sibling(cargo, "rustfmt"),
        sibling(cargo, "cargo-clippy"),
        sibling(cargo, "clippy-driver"),
    ] {
        println!("cargo::rerun-if-changed={}", tool.display());
    }
    println!("cargo::rerun-if-changed=.");
}

fn sibling(cargo: &Path, name: &str) -> PathBuf {
    cargo.with_file_name(format!("{name}{}", env::consts::EXE_SUFFIX))
}
