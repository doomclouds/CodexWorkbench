use super::{encode_option, normalize};
use serde_json::{Value, json};

fn suggestion() -> Value {
    json!({
        "boardId":"board",
        "sourceId":"source",
        "commandId":"command-1",
        "observation":"  调整布局  ",
        "options":[
            {"optionId":"a","label":"  单项  ","edit":{"geometry":{"transform":{}}}},
            {"optionId":"b","label":"批次","description":"  ",
             "operations":[{"geometry":{"transform":{}}},{"content":{"svgSource":{}}}]}
        ]
    })
}

#[test]
fn single_edit_flattens_and_ordered_edits_keep_order() -> Result<(), String> {
    let normalized = normalize(&suggestion()).map_err(|error| error.message)?;
    assert_eq!(normalized["observation"], "调整布局");
    let single = encode_option(&normalized["options"][0]).map_err(|error| error.message)?;
    assert_eq!(
        single,
        json!({"optionId":"a","label":"单项","geometry":{"transform":{}}})
    );
    let ordered = encode_option(&normalized["options"][1]).map_err(|error| error.message)?;
    assert_eq!(ordered["description"], "");
    assert_eq!(
        ordered["operations"],
        json!([{"geometry":{"transform":{}}},{"content":{"svgSource":{}}}])
    );

    Ok(())
}

#[test]
fn mixed_option_shapes_are_rejected() {
    let mut input = suggestion();
    input["options"][0]["operations"] = json!([{"geometry":{"transform":{}}}]);
    assert!(normalize(&input).is_err());

    let mut input = suggestion();
    input["options"][1]["operations"][0]["content"] = json!({});
    assert!(normalize(&input).is_err());
}
