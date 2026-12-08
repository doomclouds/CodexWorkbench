use std::env;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

mod schema;

const CLIPPY_DIRECTORY: &str = "STUDIO_RUST_MCP_INTERNAL_CLIPPY_DIRECTORY";

fn main() -> ExitCode {
    match check() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

fn check() -> Result<(), String> {
    let crate_root = PathBuf::from(variable("CARGO_MANIFEST_DIR")?);
    let output = PathBuf::from(variable("OUT_DIR")?);
    if let Some(directory) = env::var_os(CLIPPY_DIRECTORY) {
        verify_clippy_invocation(&output, Path::new(&directory))?;
        return schema::generate();
    }

    let cargo = variable("CARGO")?;
    check_format(&cargo, &crate_root)?;
    studio_rust_lint::check(&crate_root)?;

    let clippy_directory = output.join("clippy");
    check_product_clippy(&cargo, &crate_root, &clippy_directory)?;
    let mut checker = clippy_command(&cargo, &crate_root.join("lint"), &clippy_directory);
    run(checker.args(["--", "--deny", "warnings"]), "checker Clippy")?;
    schema::generate()
}

fn check_format(cargo: &OsStr, crate_root: &Path) -> Result<(), String> {
    let rustfmt = Path::new(cargo).with_file_name(format!("rustfmt{}", env::consts::EXE_SUFFIX));
    let sources = studio_rust_lint::rust_sources(crate_root)?;
    for paths in sources.chunks(32) {
        let mut command = Command::new(&rustfmt);
        command
            .current_dir(crate_root)
            .args([
                "--edition",
                "2024",
                "--check",
                "--config",
                "skip_children=true",
            ])
            .args(paths);
        run(&mut command, "rustfmt")?;
    }
    Ok(())
}

fn verify_clippy_invocation(output: &Path, directory: &Path) -> Result<(), String> {
    let output = output
        .canonicalize()
        .map_err(|error| format!("Could not resolve the Cargo output directory: {error}"))?;
    let directory = directory
        .canonicalize()
        .map_err(|error| format!("Could not resolve the internal Clippy directory: {error}"))?;
    let wrapper = env::var_os("RUSTC_WORKSPACE_WRAPPER");
    if output.starts_with(directory)
        && wrapper
            .as_deref()
            .and_then(|path| Path::new(path).file_stem())
            == Some(OsStr::new("clippy-driver"))
    {
        Ok(())
    } else {
        Err("Invalid internal Rust MCP Clippy invocation.".to_owned())
    }
}

fn clippy_command(cargo: &OsStr, directory: &Path, target_directory: &Path) -> Command {
    let clippy =
        Path::new(cargo).with_file_name(format!("cargo-clippy{}", env::consts::EXE_SUFFIX));
    let mut command = Command::new(clippy);
    command
        .current_dir(directory)
        .args([
            "clippy",
            "--offline",
            "--locked",
            "--jobs",
            "1",
            "--all-targets",
        ])
        .arg("--target-dir")
        .arg(target_directory)
        .env("CARGO", cargo)
        .env("CARGO_BUILD_BUILD_DIR", target_directory)
        .env("CLIPPY_CONF_DIR", directory)
        .env_remove("CARGO_MAKEFLAGS")
        .env_remove("MAKEFLAGS")
        .env_remove("MFLAGS");
    command
}

fn check_product_clippy(cargo: &OsStr, crate_root: &Path, directory: &Path) -> Result<(), String> {
    let mut command = clippy_command(cargo, crate_root, directory);
    command
        .arg("--no-default-features")
        .env(CLIPPY_DIRECTORY, directory);
    let target = variable("TARGET")?;
    if target != variable("HOST")? {
        command.arg("--target").arg(target);
    }
    if variable("PROFILE")? == "release" {
        command.arg("--release");
    }
    if let Some(features) = env::var_os("CARGO_CFG_FEATURE").filter(|value| !value.is_empty()) {
        command.arg("--features").arg(features);
    }
    run(command.args(["--", "--deny", "warnings"]), "Clippy")
}

fn variable(name: &str) -> Result<OsString, String> {
    env::var_os(name).ok_or_else(|| format!("Missing Cargo environment variable {name}."))
}

fn run(command: &mut Command, stage: &str) -> Result<(), String> {
    let output = command
        .output()
        .map_err(|error| format!("Could not start the Rust MCP {stage} check: {error}"))?;
    if output.status.success() {
        return Ok(());
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    Err(format!(
        "Rust MCP {stage} check failed with {}.\n{stdout}{stderr}",
        output.status
    ))
}
