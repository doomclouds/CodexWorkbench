#[derive(Debug, PartialEq, Eq)]
pub enum CatalogFailure {
    ReadUnavailable,
}

#[derive(Debug, Clone)]
pub(crate) struct ToolError {
    pub(crate) code: String,
    pub(crate) message: String,
    pub(crate) status: Option<u16>,
}

impl ToolError {
    pub(crate) fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_owned(),
            message: message.into(),
            status: None,
        }
    }

    pub(crate) fn unavailable(error: impl std::fmt::Display) -> Self {
        Self::new("UNAVAILABLE", error.to_string())
    }

    pub(crate) fn http(status: u16) -> Self {
        let (code, message) = match status {
            400 | 415 | 422 => ("INVALID_ARGUMENT", "白板服务无法处理这组参数。"),
            403 => ("FORBIDDEN", "当前身份无权访问白板或执行此操作。"),
            404 => ("NOT_FOUND", "未找到指定的白板、对象或资源。"),
            409 => ("CONFLICT", "白板状态已变化，请读取当前版本并核对请求。"),
            413 => ("TOO_LARGE", "发送给白板服务的请求超过限制。"),
            _ => ("UNAVAILABLE", "当前无法从本机白板服务取得结果。"),
        };
        let mut error = Self::new(code, message);
        error.status = Some(status);
        error
    }
}

impl std::fmt::Display for ToolError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for ToolError {}
