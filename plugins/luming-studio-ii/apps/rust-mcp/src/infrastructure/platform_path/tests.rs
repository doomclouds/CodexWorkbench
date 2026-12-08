use super::{Path, external_path};

#[test]
fn exposes_an_ordinary_drive_path_with_its_original_unicode() {
    assert_eq!(
        external_path(Path::new(r"\\?\C:\工作台\backend.mjs")).as_ref(),
        Path::new(r"C:\工作台\backend.mjs")
    );
}

#[test]
fn preserves_ordinary_and_network_paths() {
    let ordinary = Path::new(r"C:\工作台\backend.mjs");
    let network = Path::new(r"\\?\UNC\server\share\runtime");
    assert_eq!(external_path(ordinary).as_ref(), ordinary);
    assert_eq!(external_path(network).as_ref(), network);
}
