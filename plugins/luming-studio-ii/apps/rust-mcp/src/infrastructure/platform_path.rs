use std::borrow::Cow;
use std::path::Path;

#[cfg(windows)]
pub(super) fn external_path(path: &Path) -> Cow<'_, Path> {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::path::{Component, Prefix};

    if matches!(path.components().next(), Some(Component::Prefix(prefix))
        if matches!(prefix.kind(), Prefix::VerbatimDisk(_)))
    {
        let drive_path: Vec<_> = path.as_os_str().encode_wide().skip(4).collect();
        return Cow::Owned(OsString::from_wide(&drive_path).into());
    }
    Cow::Borrowed(path)
}

#[cfg(not(windows))]
pub(super) fn external_path(path: &Path) -> Cow<'_, Path> {
    Cow::Borrowed(path)
}

#[cfg(all(test, windows))]
mod tests;
