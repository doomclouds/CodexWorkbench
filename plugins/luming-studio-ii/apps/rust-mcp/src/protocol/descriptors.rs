use prost_reflect::DescriptorPool;
use std::sync::{LazyLock, Mutex, OnceLock};

use super::DESCRIPTOR_ASSET;

#[derive(Default)]
pub(super) struct Catalog {
    pub(super) pool: DescriptorPool,
    pub(super) loaded: Vec<usize>,
}

static CATALOG: LazyLock<Mutex<Catalog>> = LazyLock::new(Mutex::default);
static ASSET: OnceLock<Result<Asset, String>> = OnceLock::new();

struct Asset {
    index: &'static str,
    descriptors: &'static [u8],
}

impl Asset {
    fn load() -> Result<Self, String> {
        let bad = "Invalid Studio descriptor catalog";
        let (length, payload) = DESCRIPTOR_ASSET.split_at_checked(4).ok_or(bad)?;
        let length = u32::from_le_bytes(length.try_into().map_err(|_| bad)?) as usize;
        let (index, descriptors) = payload.split_at_checked(length).ok_or(bad)?;
        let index = std::str::from_utf8(index).map_err(|error| error.to_string())?;

        Ok(Self { index, descriptors })
    }

    fn locations(&self, symbol: &str) -> Option<&'static str> {
        self.index.lines().find_map(|line| {
            let (name, files) = line.split_once(' ')?;
            (name == symbol).then_some(files)
        })
    }
}

impl Catalog {
    fn attach(&mut self, entry: &str, blob: &[u8]) -> Result<(), String> {
        let (offset, size) = entry.split_once(':').ok_or("Invalid descriptor location")?;
        let offset = offset.parse::<usize>().map_err(|error| error.to_string())?;
        if self.loaded.contains(&offset) {
            return Ok(());
        }

        let size = size.parse::<usize>().map_err(|error| error.to_string())?;
        let end = offset
            .checked_add(size)
            .ok_or("Invalid descriptor length")?;
        let bytes = blob.get(offset..end).ok_or("Missing descriptor bytes")?;
        self.pool
            .decode_file_descriptor_proto(bytes)
            .map_err(|error| error.to_string())?;
        self.loaded.push(offset);

        Ok(())
    }

    pub(super) fn resolve(&mut self, symbol: &str) -> Result<(), String> {
        let asset = ASSET
            .get_or_init(Asset::load)
            .as_ref()
            .map_err(Clone::clone)?;
        let files = asset
            .locations(symbol)
            .ok_or_else(|| format!("Unknown Studio protobuf symbol {symbol}"))?;
        for entry in files.split_ascii_whitespace() {
            self.attach(entry, asset.descriptors)?;
        }

        Ok(())
    }
}

pub(super) fn with<T>(
    symbol: &str,
    operation: impl FnOnce(&DescriptorPool) -> T,
) -> Result<T, String> {
    let mut catalog = CATALOG.lock().map_err(|error| error.to_string())?;
    catalog.resolve(symbol)?;

    Ok(operation(&catalog.pool))
}
