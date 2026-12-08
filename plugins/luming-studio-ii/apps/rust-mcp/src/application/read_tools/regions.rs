use super::{number, rows, text};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

pub(super) struct Selected<'a> {
    pub(super) objects: Vec<&'a Value>,
    pub(super) missing: Vec<&'a str>,
}

fn intersects(geometry: &Value, bounds: &Value) -> bool {
    if geometry.is_null() {
        return false;
    }

    let angle = number(geometry, "rotation").to_radians();
    let (sine, cosine) = angle.sin_cos();
    let width = number(geometry, "width");
    let height = number(geometry, "height");
    let half_width = (cosine.abs() * width + sine.abs() * height) / 2.0;
    let half_height = (sine.abs() * width + cosine.abs() * height) / 2.0;
    let center_x = number(geometry, "x") + width / 2.0;
    let center_y = number(geometry, "y") + height / 2.0;
    let x = number(bounds, "x");
    let y = number(bounds, "y");
    let overlaps_x =
        center_x + half_width >= x && center_x - half_width <= x + number(bounds, "width");
    let overlaps_y =
        center_y + half_height >= y && center_y - half_height <= y + number(bounds, "height");

    overlaps_x && overlaps_y
}

fn descendants<'a>(objects: &'a [Value], id: &str) -> Vec<&'a Value> {
    let mut children: HashMap<&str, Vec<&str>> = HashMap::new();
    for object in objects {
        if let Some(parent) = object["parentId"].as_str() {
            children
                .entry(parent)
                .or_default()
                .push(text(object, "objectId"));
        }
    }
    let mut queue = vec![id];
    let mut selected = HashSet::new();
    while let Some(parent) = queue.pop() {
        if selected.insert(parent)
            && let Some(items) = children.get(parent)
        {
            queue.extend(items.iter().copied());
        }
    }

    objects
        .iter()
        .filter(|item| selected.contains(text(item, "objectId")))
        .collect()
}

fn selection<'a>(objects: &'a [Value], scope: &'a Value) -> Selected<'a> {
    let ids = rows(scope, "objectIds").iter().filter_map(Value::as_str);
    let mut present: HashSet<_> = ids.clone().collect();
    let objects = objects
        .iter()
        .filter(|item| present.remove(text(item, "objectId")))
        .collect();
    let missing = ids.filter(|id| present.remove(id)).collect();

    Selected { objects, missing }
}

pub(super) fn select<'a>(objects: &'a [Value], scope: &'a Value) -> Selected<'a> {
    let mut missing = Vec::new();
    let scoped = match text(scope, "kind") {
        "objects" => return selection(objects, scope),
        "region" => objects
            .iter()
            .filter(|item| intersects(&item["geometry"], &scope["bounds"]))
            .collect(),
        "section" => {
            let id = text(scope, "sectionId");
            if objects
                .iter()
                .any(|item| item["objectId"] == id && item["kind"] == "section")
            {
                descendants(objects, id)
            } else {
                missing.push(id);
                Vec::new()
            }
        }
        _ => objects.iter().collect(),
    };

    Selected {
        objects: scoped,
        missing,
    }
}

pub(super) fn rect_scope(rect: &Value) -> Value {
    json!({"kind": "region", "bounds": {
        "x": rect["x"], "y": rect["y"], "width": rect["w"], "height": rect["h"],
    }})
}
