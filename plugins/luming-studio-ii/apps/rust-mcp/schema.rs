use prost::Message;
use protox::prost_reflect::prost_types::{DescriptorProto, FileDescriptorProto, FileDescriptorSet};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write;
use std::path::{Path, PathBuf};

const ROOT: &str = "../../packages/contracts/proto";
type Schema = (&'static str, &'static [u8]);
const SCHEMAS: &[Schema] = &[
    (
        "luming/studio/v1/board_agent_write_service.proto",
        include_bytes!(
            "../../packages/contracts/proto/luming/studio/v1/board_agent_write_service.proto"
        ),
    ),
    (
        "luming/studio/v1/board_archive_service.proto",
        include_bytes!(
            "../../packages/contracts/proto/luming/studio/v1/board_archive_service.proto"
        ),
    ),
    (
        "luming/studio/v1/board_catalog_service.proto",
        include_bytes!(
            "../../packages/contracts/proto/luming/studio/v1/board_catalog_service.proto"
        ),
    ),
    (
        "luming/studio/v1/board_room_service.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/board_room_service.proto"),
    ),
    (
        "luming/studio/v1/board_sharing_service.proto",
        include_bytes!(
            "../../packages/contracts/proto/luming/studio/v1/board_sharing_service.proto"
        ),
    ),
    (
        "luming/studio/v1/board_suggestion_service.proto",
        include_bytes!(
            "../../packages/contracts/proto/luming/studio/v1/board_suggestion_service.proto"
        ),
    ),
    (
        "luming/studio/v1/feedback_service.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/feedback_service.proto"),
    ),
    (
        "luming/studio/v1/html_page_service.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/html_page_service.proto"),
    ),
    (
        "luming/studio/v1/whiteboard_edits.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/whiteboard_edits.proto"),
    ),
    (
        "luming/studio/v1/whiteboard_history.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/whiteboard_history.proto"),
    ),
    (
        "luming/studio/v1/whiteboard_payload.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/whiteboard_payload.proto"),
    ),
    (
        "luming/studio/v1/whiteboard_scene.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/whiteboard_scene.proto"),
    ),
    (
        "luming/studio/v1/whiteboard_service.proto",
        include_bytes!("../../packages/contracts/proto/luming/studio/v1/whiteboard_service.proto"),
    ),
];

struct CompiledFile {
    schema: FileDescriptorProto,
    offset: usize,
    size: usize,
}

type CompiledFiles = BTreeMap<String, CompiledFile>;

fn collect_files(schemas: FileDescriptorSet, bytes: &mut Vec<u8>) -> Result<CompiledFiles, String> {
    let mut files = CompiledFiles::new();
    for schema in schemas.file {
        let name = schema.name().to_owned();
        let offset = bytes.len();
        schema.encode(bytes).map_err(|error| error.to_string())?;
        let size = bytes.len() - offset;
        files.insert(
            name,
            CompiledFile {
                schema,
                offset,
                size,
            },
        );
    }

    Ok(files)
}

fn descriptor_ranges(
    entry: &CompiledFile,
    files: &CompiledFiles,
    visited: &mut BTreeSet<usize>,
    text: &mut String,
) -> Result<(), String> {
    if !visited.insert(entry.offset) {
        return Ok(());
    }

    for dependency in &entry.schema.dependency {
        let dependency = files
            .get(dependency)
            .ok_or_else(|| format!("Missing protobuf dependency {dependency}"))?;
        descriptor_ranges(dependency, files, visited, text)?;
    }
    write!(text, " {}:{}", entry.offset, entry.size).map_err(|error| error.to_string())
}

fn message_ranges(
    messages: &[DescriptorProto],
    parent: &str,
    ranges: &str,
    index: &mut String,
) -> Result<(), String> {
    for message in messages {
        let symbol = format!("{parent}{}", message.name());
        writeln!(index, "{symbol}{ranges}").map_err(|error| error.to_string())?;
        if !message.nested_type.is_empty() {
            message_ranges(&message.nested_type, &format!("{symbol}."), ranges, index)?;
        }
    }

    Ok(())
}

fn symbol_index(files: &CompiledFiles) -> Result<String, String> {
    let mut index = String::new();
    for file in files.values() {
        let mut ranges = String::new();
        descriptor_ranges(file, files, &mut BTreeSet::new(), &mut ranges)?;
        let package = file.schema.package();
        let parent = if package.is_empty() {
            String::new()
        } else {
            format!("{package}.")
        };
        for service in &file.schema.service {
            writeln!(index, "{parent}{}{ranges}", service.name())
                .map_err(|error| error.to_string())?;
        }
        message_ranges(&file.schema.message_type, &parent, &ranges, &mut index)?;
    }

    Ok(index)
}

fn write_descriptors(directory: &Path, output: &Path) -> Result<(), String> {
    let sources = SCHEMAS.iter().map(|(name, _)| directory.join(name));
    let mut compiler = protox::Compiler::new([directory]).map_err(|error| error.to_string())?;
    let descriptors = compiler
        .include_imports(true)
        .include_source_info(false)
        .open_files(sources)
        .map_err(|error| error.to_string())?
        .file_descriptor_set();
    let mut bytes = Vec::new();
    let files = collect_files(descriptors, &mut bytes)?;
    let index = symbol_index(&files)?;
    let size = u32::try_from(index.len()).map_err(|error| error.to_string())?;
    let mut catalog = Vec::with_capacity(4 + index.len() + bytes.len());
    catalog.extend(size.to_le_bytes());
    catalog.extend(index.as_bytes());
    catalog.extend(bytes);
    std::fs::write(output.join("studio-descriptor.bin"), catalog).map_err(|error| error.to_string())
}

pub fn generate() -> Result<(), String> {
    let directory = Path::new(ROOT);
    let output = std::env::var_os("OUT_DIR").ok_or("missing Cargo output directory")?;
    write_descriptors(directory, &PathBuf::from(output))?;
    let scene = directory.join("luming/studio/v1/whiteboard_scene.proto");
    let fixture = protox::compile([scene], [directory]).map_err(|error| error.to_string())?;
    prost_build::Config::new()
        .compile_fds(fixture)
        .map_err(|error| error.to_string())
}
