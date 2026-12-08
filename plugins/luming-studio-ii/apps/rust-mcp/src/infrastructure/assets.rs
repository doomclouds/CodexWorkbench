use super::platform_path::external_path;
use crate::domain::ToolError;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

fn invalid(message: &str) -> ToolError {
    ToolError::new("INVALID_ARGUMENT", message)
}

fn normalized(path: &Path) -> PathBuf {
    let mut result = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => (),
            Component::ParentDir => {
                result.pop();
            }
            _ => result.push(component.as_os_str()),
        }
    }
    result
}

#[cfg(windows)]
fn same_path(left: &Path, right: &Path) -> bool {
    let left = left.to_string_lossy().to_lowercase();
    let right = right.to_string_lossy().to_lowercase();
    left.trim_start_matches(r"\\?\").replace('/', "\\")
        == right.trim_start_matches(r"\\?\").replace('/', "\\")
}

#[cfg(not(windows))]
fn same_path(left: &Path, right: &Path) -> bool {
    left == right
}

fn local_path(name: &str) -> bool {
    if name.starts_with("//") || name.starts_with(r"\\") {
        return false;
    }
    if cfg!(windows) {
        let Some(path) = name.get(2..) else {
            return false;
        };
        if name.as_bytes().get(1) != Some(&b':') || path.contains(':') {
            return false;
        }
    }
    Path::new(name).is_absolute()
}

#[cfg(unix)]
fn same_version(a: &fs::Metadata, b: &fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    (
        a.dev(),
        a.ino(),
        a.len(),
        a.mtime(),
        a.mtime_nsec(),
        a.ctime(),
        a.ctime_nsec(),
    ) == (
        b.dev(),
        b.ino(),
        b.len(),
        b.mtime(),
        b.mtime_nsec(),
        b.ctime(),
        b.ctime_nsec(),
    )
}

#[cfg(windows)]
fn same_version(a: &fs::Metadata, b: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    (
        a.creation_time(),
        a.last_write_time(),
        a.file_size(),
        a.file_attributes(),
    ) == (
        b.creation_time(),
        b.last_write_time(),
        b.file_size(),
        b.file_attributes(),
    )
}

fn open_local(path: &Path) -> std::io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(0x00200000);
    }
    options.open(path)
}

fn safe_read(name: &str, limit: u64) -> Result<Vec<u8>, ToolError> {
    if !local_path(name) {
        return Err(invalid("请提供本机文件的绝对路径。"));
    }
    let path = Path::new(name);
    let before = fs::symlink_metadata(path).map_err(ToolError::unavailable)?;
    let canonical = path.canonicalize().map_err(ToolError::unavailable)?;
    if before.is_symlink() || !same_path(&canonical, &normalized(path)) {
        return Err(invalid("请选择文件的真实路径，不能通过符号链接导入。"));
    }
    if !before.is_file() {
        return Err(invalid("请选择本机常规文件。"));
    }
    if !(1..=limit).contains(&before.len()) {
        return Err(invalid("文件大小不符合当前导入要求。"));
    }
    read_checked(&canonical, &before)
}

fn read_checked(path: &Path, before: &fs::Metadata) -> Result<Vec<u8>, ToolError> {
    let mut file = open_local(path).map_err(ToolError::unavailable)?;
    let opened = file.metadata().map_err(ToolError::unavailable)?;
    if !opened.is_file() || !same_version(before, &opened) {
        return Err(invalid("文件在读取前发生变化，请重新导入。"));
    }
    let mut bytes = Vec::new();
    (&mut file)
        .take(opened.len() + 1)
        .read_to_end(&mut bytes)
        .map_err(ToolError::unavailable)?;
    let after = file.metadata().map_err(ToolError::unavailable)?;
    if bytes.len() as u64 != opened.len() || !same_version(&opened, &after) {
        return Err(invalid("文件在读取时发生变化，请重新导入。"));
    }
    Ok(bytes)
}

pub(super) fn read_archive(path: &str) -> Result<Vec<u8>, ToolError> {
    if !Path::new(path)
        .extension()
        .and_then(|v| v.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"))
    {
        return Err(invalid("请选择 Studio ZIP 归档。"));
    }
    safe_read(path, 128 * 1024 * 1024)
}

pub(super) fn read_asset(path: &str) -> Result<Vec<u8>, ToolError> {
    safe_read(path, 20 * 1024 * 1024)
}

fn reserved(name: &str) -> bool {
    let prefix = name.split(['.', ' ']).next().unwrap_or("").to_uppercase();
    if matches!(
        prefix.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) {
        return true;
    }
    ["COM", "LPT"]
        .iter()
        .filter_map(|p| prefix.strip_prefix(p))
        .any(|suffix| {
            matches!(
                suffix,
                "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
}

fn safe_filename(name: &str) -> bool {
    let unsafe_char = name
        .chars()
        .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c));
    !name.trim().is_empty() && !unsafe_char && !name.ends_with(['.', ' ']) && !reserved(name)
}

pub(super) fn write_export(root: &Path, name: &str, bytes: &[u8]) -> Result<String, ToolError> {
    if !safe_filename(name) {
        return Err(invalid("导出文件名称无效。"));
    }
    let exports = root
        .canonicalize()
        .map_err(ToolError::unavailable)?
        .join("exports");
    let mut directory = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        directory.mode(0o700);
    }
    directory
        .recursive(true)
        .create(&exports)
        .map_err(ToolError::unavailable)?;
    if !same_path(
        &exports,
        &exports.canonicalize().map_err(ToolError::unavailable)?,
    ) {
        return Err(invalid("导出目录不在 Studio 数据根内。"));
    }
    let temporary = tempfile::Builder::new()
        .prefix("board-")
        .tempdir_in(&exports)
        .map_err(ToolError::unavailable)?;
    let resolved = temporary
        .path()
        .canonicalize()
        .map_err(ToolError::unavailable)?;
    if !same_path(temporary.path(), &resolved) {
        return Err(invalid("导出目录不在 Studio 数据根内。"));
    }
    let mut options = OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let path = temporary.path().join(name);
    options
        .create_new(true)
        .write(true)
        .open(&path)
        .and_then(|mut f| f.write_all(bytes))
        .map_err(ToolError::unavailable)?;
    let output = temporary.keep().join(name);
    Ok(external_path(&output).to_string_lossy().into_owned())
}
