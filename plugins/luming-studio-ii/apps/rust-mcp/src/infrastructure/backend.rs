use super::assets;
use super::runtime::{RequestIdentity, Response, Runtime};
use crate::domain::ToolError;
use crate::ports::{Backend, Credential, Rpc};
use crate::protocol;
use serde_json::Value;
use std::time::Duration;

fn identity(credential: Credential<'_>) -> RequestIdentity<'_> {
    match credential {
        Credential::Owner => RequestIdentity::Owner,
        Credential::Agent => RequestIdentity::Agent,
        Credential::BoardCreator(id) => RequestIdentity::AgentCreation(id),
        Credential::FeedbackAuthor(id) => RequestIdentity::AgentFeedback(id),
    }
}

fn checked(response: Response) -> Result<Response, ToolError> {
    if !(200..300).contains(&response.status) {
        return Err(ToolError::http(response.status));
    }
    Ok(response)
}

impl Backend for Runtime {
    fn rpc(&self, rpc: Rpc<'_>) -> Result<Value, ToolError> {
        let method = protocol::descriptor(rpc.route).map_err(ToolError::unavailable)?;
        let bytes = protocol::encode(&method, rpc.body)
            .map_err(|error| ToolError::new("INVALID_ARGUMENT", error))?;
        if bytes.len() > rpc.max_request {
            return Err(ToolError::new(
                "TOO_LARGE",
                "发送给白板服务的请求超过限制。",
            ));
        }
        let path = format!("/{}/{}", method.parent_service().full_name(), method.name());
        let auth = identity(rpc.identity);
        let media = Some("application/protobuf");
        let response = if rpc.observation {
            self.request_with_timeout(
                "POST",
                &path,
                &bytes,
                media,
                auth,
                (rpc.max_response, Duration::from_secs(2)),
            )
        } else {
            self.request("POST", &path, &bytes, media, auth, rpc.max_response)
        };
        let response = checked(response.map_err(runtime_failure)?)?;
        let sparse = matches!(
            method.name(),
            "ApplyAgentBoardEdit" | "GetAgentBoardEditReceipt" | "SubmitBoardSuggestion"
        );
        protocol::decode(method.output().full_name(), &response.body, sparse)
            .map_err(ToolError::unavailable)
    }

    fn get_bytes(&self, path: &str, limit: usize) -> Result<(Vec<u8>, Option<String>), ToolError> {
        let response = checked(
            self.request("GET", path, &[], None, RequestIdentity::Owner, limit)
                .map_err(runtime_failure)?,
        )?;
        let content_type = response.header("content-type").map(str::to_owned);
        Ok((response.body, content_type))
    }

    fn import_archive(&self, command_id: &str, bytes: &[u8]) -> Result<Value, ToolError> {
        let response = checked(
            self.request_with_command(
                "POST",
                "/luming.studio.v1.BoardArchiveService/ImportBoardArchive",
                bytes,
                Some("application/zip"),
                RequestIdentity::Owner,
                (128 * 1024, command_id),
            )
            .map_err(runtime_failure)?,
        )?;
        protocol::decode(
            "luming.studio.v1.ImportBoardArchiveResponse",
            &response.body,
            false,
        )
        .map_err(ToolError::unavailable)
    }

    fn read_archive(&self, path: &str) -> Result<Vec<u8>, ToolError> {
        assets::read_archive(path)
    }
    fn read_asset(&self, path: &str) -> Result<Vec<u8>, ToolError> {
        assets::read_asset(path)
    }
    fn write_export(&self, name: &str, bytes: &[u8]) -> Result<String, ToolError> {
        assets::write_export(self.data_root(), name, bytes)
    }
    fn open_html(&self) -> crate::ports::ResourceReader {
        self.open_html()
    }
    fn version(&self) -> &str {
        self.plugin_version()
    }
    fn report_error(&self, error: &ToolError) {
        eprintln!("Studio MCP request failed ({}).", error.code);
    }
    fn background(&self, job: Box<dyn FnOnce() + Send>) {
        std::thread::spawn(job);
    }
}

fn runtime_failure(error: String) -> ToolError {
    if error == "Studio loopback response exceeds its size limit." {
        return ToolError::new("TOO_LARGE", "白板返回超过单次读取限制，请缩小范围或分页。");
    }
    let message = public_runtime_message(&error).unwrap_or("本机白板服务暂时不可用，请重新连接。");
    ToolError::new("UNAVAILABLE", message)
}

fn public_runtime_message(error: &str) -> Option<&str> {
    const KNOWN: &[&str] = &[
        "无法读取 Studio 后台状态，无法确认该数据目录是否已在使用。",
        "此数据目录正在由另一个 Studio 身份使用。",
        "此数据目录中的旧版 Studio 后台不支持安全交接。保存并关闭协作后，退出旧后台再重试。",
        "无法核实现有 Studio 后台的运行身份。请检查该后台后重试。",
        "Studio 后台已切换到另一构建，请重新打开 Studio 插件。",
        "无法联系现有 Studio 后台进行交接，请重试。",
        "现有 Studio 后台仍在使用。等待协作结束后再重试。",
        "现有 Studio 后台未接受交接，请重试。",
        "现有 Studio 后台正在退出，请稍后重新连接。",
    ];
    if let Some(message) = KNOWN.iter().find(|message| error.starts_with(*message)) {
        return Some(message);
    }
    let details = error
        .strip_prefix("现有 Studio 后台")?
        .strip_suffix("。关闭相关面板或等待协作结束后再重试。")?;
    details
        .split('、')
        .all(|part| {
            matches!(
                part,
                "有打开的 Studio 面板" | "有正在处理的请求" | "最近有访客活动"
            )
        })
        .then_some(error)
}
