use super::{write_compact_json, write_html};
use std::io::{self, Read};

struct ByteReads<'a>(&'a [u8]);

impl Read for ByteReads<'_> {
    fn read(&mut self, output: &mut [u8]) -> io::Result<usize> {
        let limit = output.len().min(1);
        self.0.read(&mut output[..limit])
    }
}

fn rendered_text(input: &[u8]) -> io::Result<String> {
    let mut output = vec![b'"'];
    write_html(&mut ByteReads(input), &mut output)?;
    output.push(b'"');
    serde_json::from_slice(&output).map_err(io::Error::other)
}

#[test]
fn serializes_json_escapes_and_utf8_across_reads() -> io::Result<()> {
    let body = "鹿鸣🌿♥";
    let data = [body.as_bytes(), &[0, 8, 9, 10, 12, 13, 31, 34, 92]].concat();
    assert_eq!(rendered_text(&data)?, String::from_utf8_lossy(&data));
    Ok(())
}

#[test]
fn preserves_lossy_utf8_used_by_the_panel_resource() -> io::Result<()> {
    let data = [0xf0, 0x90, 0x28, 0x8c, 0xe6, 0x90];
    assert_eq!(rendered_text(&data)?, String::from_utf8_lossy(&data));
    Ok(())
}

#[test]
fn compacts_only_whitespace_outside_json_strings() -> io::Result<()> {
    let wire = r#"{ "tools":
        [ { "description": "spaces and \"quoted   text\" \\ remain" } ] }"#;
    let mut bytes = Vec::new();
    write_compact_json(wire, &mut bytes)?;
    assert!(!bytes.contains(&b'\n'));
    let expected = serde_json::from_str::<serde_json::Value>(wire).map_err(io::Error::other)?;
    let decoded = serde_json::from_slice::<serde_json::Value>(&bytes).map_err(io::Error::other)?;
    assert_eq!(decoded, expected);
    Ok(())
}
