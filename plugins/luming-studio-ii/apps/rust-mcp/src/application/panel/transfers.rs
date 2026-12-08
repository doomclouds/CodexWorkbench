use crate::ports::{PanelPort, PanelResponse, PanelSpool, SpoolFile};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::SeekFrom;
use std::sync::{Mutex, MutexGuard};

use super::input::Upload;
use super::{CHUNK_BYTES, MAX_REPLY, PanelResult, check_cancel, invalid, too_large, unavailable};

type OpenSpool<'a> = &'a mut dyn SpoolFile;
type Records = HashMap<String, Transfer>;
const MAX_TRANSFERS: usize = 8;
const MAX_BUDGET: u64 = MAX_REPLY * 2;

#[derive(Default)]
pub(super) struct Transfers {
    records: Mutex<Records>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Upload,
    Download,
}

struct Transfer {
    session: String,
    kind: Kind,
    capacity: u64,
    offset: u64,
    file: Option<PanelSpool>,
    removed: bool,
}

pub(super) fn decode(data: &str) -> PanelResult<Vec<u8>> {
    let bytes = STANDARD
        .decode(data)
        .map_err(|_| invalid("文件分块必须为规范 Base64。"))?;
    if bytes.len() > CHUNK_BYTES {
        return Err(invalid("文件分块必须为规范 Base64。"));
    }
    Ok(bytes)
}

fn file_io(error: std::io::Error) -> crate::domain::ToolError {
    unavailable(format!("无法处理 Studio 文件分块。{error}"))
}

impl Transfers {
    fn lock(&self) -> PanelResult<MutexGuard<'_, Records>> {
        self.records
            .lock()
            .map_err(|_| unavailable("无法取得 Studio 文件传输状态。"))
    }

    fn reserve(
        &self,
        session: &str,
        kind: Kind,
        capacity: u64,
        port: &dyn PanelPort,
    ) -> PanelResult<String> {
        let mut records = self.lock()?;
        let used = records
            .values()
            .map(|transfer| transfer.capacity)
            .sum::<u64>();
        if records.len() >= MAX_TRANSFERS || used + capacity > MAX_BUDGET {
            return Err(too_large("文件传输并发或缓存预算已用尽。"));
        }
        let id = port.allocate_id();
        let file = match kind {
            Kind::Upload => Some(port.create_spool().map_err(unavailable)?),
            Kind::Download => None,
        };
        records.insert(
            id.clone(),
            Transfer {
                session: session.to_owned(),
                kind,
                capacity,
                offset: 0,
                file,
                removed: false,
            },
        );
        Ok(id)
    }

    fn lookup<'a>(
        records: &'a mut Records,
        session: &str,
        id: &str,
        kind: Option<Kind>,
    ) -> PanelResult<&'a mut Transfer> {
        let transfer = records
            .get_mut(id)
            .filter(|entry| !entry.removed && entry.session == session)
            .ok_or_else(|| invalid("文件分块不属于当前面板。"))?;
        if kind.is_some_and(|kind| kind != transfer.kind) {
            return Err(invalid("文件分块的传输方向不匹配。"));
        }
        Ok(transfer)
    }

    pub(super) fn upload(
        &self,
        session: &str,
        upload: Upload<'_>,
        port: &dyn PanelPort,
    ) -> PanelResult<Value> {
        let bytes = decode(upload.data)?;
        if bytes.is_empty() || upload.offset + bytes.len() as u64 > upload.size {
            return Err(invalid("上传分块超出文件长度。"));
        }
        let id = match upload.transfer_id {
            Some(id) => id.to_owned(),
            None if upload.offset == 0 => self.reserve(session, Kind::Upload, upload.size, port)?,
            None => return Err(invalid("首个上传分块必须从零开始。")),
        };

        let mut records = self.lock()?;
        let transfer = Self::lookup(&mut records, session, &id, Some(Kind::Upload))?;
        if transfer.capacity != upload.size || transfer.offset != upload.offset {
            return Err(invalid("上传分块的位置与文件不匹配。"));
        }

        let file = transfer
            .file
            .as_mut()
            .ok_or_else(|| invalid("前一个上传分块尚未确认。"))?;
        if let Err(error) = file.write_all(&bytes) {
            records.remove(&id);
            return Err(file_io(error));
        }
        transfer.offset += bytes.len() as u64;

        Ok(json!({ "transferId": id, "nextOffset": transfer.offset }))
    }

    pub(super) fn with_upload(
        &self,
        session: &str,
        id: &str,
        maximum: u64,
        work: impl FnOnce(OpenSpool<'_>, u64) -> PanelResult<Value>,
    ) -> PanelResult<Value> {
        let (mut file, capacity) = self.take_upload(session, id, maximum)?;
        let result = file
            .seek(SeekFrom::Start(0))
            .map_err(file_io)
            .and_then(|_| work(file.as_mut(), capacity));

        let retired = self.lock()?.remove(id).is_none_or(|entry| entry.removed);
        if retired && result.is_ok() {
            return Err(invalid("文件传输已关闭。"));
        }
        result
    }

    fn take_upload(&self, session: &str, id: &str, maximum: u64) -> PanelResult<(PanelSpool, u64)> {
        let mut records = self.lock()?;
        let transfer = Self::lookup(&mut records, session, id, Some(Kind::Upload))?;
        if transfer.offset != transfer.capacity {
            return Err(invalid("文件还未完整上传。"));
        }
        if transfer.capacity > maximum {
            return Err(too_large("文件大小超过该操作的限制。"));
        }

        let file = transfer
            .file
            .take()
            .ok_or_else(|| invalid("该上传已经在提交。"))?;
        Ok((file, transfer.capacity))
    }

    pub(super) fn download(&self, session: &str, id: &str, offset: u64) -> PanelResult<Value> {
        let mut records = self.lock()?;
        let transfer = Self::lookup(&mut records, session, id, Some(Kind::Download))?;
        if offset >= transfer.offset {
            return Err(invalid("下载分块的位置超出文件长度。"));
        }
        let end = (offset + CHUNK_BYTES as u64).min(transfer.offset);
        let file = transfer
            .file
            .as_mut()
            .ok_or_else(|| invalid("文件分块正在处理或已失效。"))?;
        let mut bytes = vec![0; (end - offset) as usize];
        file.seek(SeekFrom::Start(offset)).map_err(file_io)?;
        file.read_exact(&mut bytes).map_err(file_io)?;
        Ok(
            json!({ "data": STANDARD.encode(bytes), "nextOffset": end, "done": end == transfer.offset }),
        )
    }

    pub(super) fn release(&self, session: &str, id: &str) -> PanelResult<()> {
        let mut records = self.lock()?;
        let transfer = Self::lookup(&mut records, session, id, None)?;
        if transfer.file.is_some() {
            records.remove(id);
        } else {
            transfer.removed = true;
        }
        Ok(())
    }

    pub(super) fn close_session(&self, session: &str) -> PanelResult<()> {
        self.lock()?.retain(|_, entry| {
            if entry.session != session {
                return true;
            }
            entry.removed = true;
            entry.file.is_none()
        });
        Ok(())
    }

    pub(super) fn receive(
        &self,
        session: &str,
        response: PanelResponse,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<Value> {
        let mut body = response.body;
        let declared = declared_length(response.content_length.as_deref())?;
        let mut result = json!({ "status": response.status });
        if let Some(content_type) = response.content_type {
            result["contentType"] = json!(content_type);
        }
        let mut store = Incoming::new(self, session, declared, port);
        let mut buffer = vec![0; 32 * 1024];
        loop {
            check_cancel(cancelled)?;
            let amount = body.read(&mut buffer).map_err(file_io)?;
            if amount == 0 {
                break;
            }
            store.append(&buffer[..amount])?;
        }
        store.reply(result)
    }
}

fn declared_length(value: Option<&str>) -> PanelResult<Option<u64>> {
    let length = value
        .map(|value| {
            value
                .parse::<u64>()
                .map_err(|_| invalid("本机服务返回的文件长度无效。"))
        })
        .transpose()?;
    if length.is_some_and(|length| length > MAX_REPLY) {
        return Err(too_large("本机服务响应超过面板传输限制。"));
    }
    Ok(length)
}

struct Incoming<'a> {
    transfers: &'a Transfers,
    port: &'a dyn PanelPort,
    session: &'a str,
    declared: Option<u64>,
    inline: Vec<u8>,
    spill: Option<Spill>,
    size: u64,
}

struct Spill {
    id: String,
    file: PanelSpool,
}

impl<'a> Incoming<'a> {
    fn new(
        transfers: &'a Transfers,
        session: &'a str,
        declared: Option<u64>,
        port: &'a dyn PanelPort,
    ) -> Self {
        Self {
            transfers,
            port,
            session,
            declared,
            inline: Vec::new(),
            spill: None,
            size: 0,
        }
    }

    fn append(&mut self, bytes: &[u8]) -> PanelResult<()> {
        let next = self.size + bytes.len() as u64;
        if next > MAX_REPLY {
            return Err(too_large("本机服务响应超过面板传输限制。"));
        }
        if self.declared.is_some_and(|length| next > length) {
            return Err(invalid("本机服务实际返回的文件长度与声明不一致。"));
        }
        if self.spill.is_none() && next > CHUNK_BYTES as u64 {
            self.start_spill()?;
        }
        match self.spill.as_mut() {
            Some(spill) => spill.file.write_all(bytes).map_err(file_io)?,
            None => self.inline.extend_from_slice(bytes),
        }
        self.size = next;
        Ok(())
    }

    fn start_spill(&mut self) -> PanelResult<()> {
        let file = self.port.create_spool().map_err(unavailable)?;
        let capacity = self.declared.unwrap_or(MAX_REPLY);
        let id = self
            .transfers
            .reserve(self.session, Kind::Download, capacity, self.port)?;
        let spill = self.spill.insert(Spill { id, file });
        spill.file.write_all(&self.inline).map_err(file_io)?;
        self.inline.clear();
        Ok(())
    }

    fn reply(mut self, mut response: Value) -> PanelResult<Value> {
        if self.declared.is_some_and(|length| self.size != length) {
            return Err(invalid("本机服务实际返回的文件长度与声明不一致。"));
        }
        response["size"] = json!(self.size);
        if self.spill.is_some() {
            response["downloadId"] = json!(self.publish()?);
        } else {
            response["body"] = json!(STANDARD.encode(&self.inline));
        }
        Ok(response)
    }

    fn publish(&mut self) -> PanelResult<String> {
        let mut records = self.transfers.lock()?;
        let id = &self
            .spill
            .as_ref()
            .ok_or_else(|| unavailable("没有可用的文件传输。"))?
            .id;
        let transfer = Transfers::lookup(&mut records, self.session, id, Some(Kind::Download))?;
        let spill = self
            .spill
            .take()
            .ok_or_else(|| unavailable("没有可用的文件传输。"))?;
        transfer.file = Some(spill.file);
        transfer.capacity = self.size;
        transfer.offset = self.size;
        Ok(spill.id)
    }
}

impl Drop for Incoming<'_> {
    fn drop(&mut self) {
        if let Some(spill) = &self.spill
            && let Ok(mut records) = self.transfers.lock()
        {
            records.remove(&spill.id);
        }
    }
}
