//! Native HTTP client (contract: `HttpService`). CORS-free; used by NuGet and Clone.
//! ureq (blocking, rustls) on `spawn_blocking`. No cookie jar (the `cookies` feature is off),
//! response capped at 8 MB, http/https only.

use std::collections::HashMap;
use std::io::Read;
use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::util::blocking;

const MAX_BODY: u64 = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS: u64 = 30_000;
const MAX_TIMEOUT_MS: u64 = 300_000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequest {
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
    timeout_ms: Option<u64>,
}

#[derive(Serialize)]
pub struct HttpResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

fn agent() -> &'static ureq::Agent {
    static AGENT: OnceLock<ureq::Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        ureq::AgentBuilder::new()
            .redirects(5)
            .user_agent(concat!("KekenikCode/", env!("CARGO_PKG_VERSION")))
            .build()
    })
}

fn read_response(resp: ureq::Response, label: &str) -> Result<HttpResponse, String> {
    let status = resp.status();
    let mut headers = HashMap::new();
    for name in resp.headers_names() {
        let values = resp.all(&name);
        headers.insert(name.to_lowercase(), values.join(", "));
    }
    let mut buf = Vec::new();
    resp.into_reader()
        .take(MAX_BODY + 1)
        .read_to_end(&mut buf)
        .map_err(|e| format!("http_request {label}: cannot read response body: {e}"))?;
    if buf.len() as u64 > MAX_BODY {
        return Err(format!("http_request {label}: response is larger than {} MB", MAX_BODY / 1024 / 1024));
    }
    Ok(HttpResponse { status, headers, body: String::from_utf8_lossy(&buf).into_owned() })
}

fn execute(o: HttpRequest) -> Result<HttpResponse, String> {
    let method = o.method.as_deref().unwrap_or("GET").to_uppercase();
    let label = format!("{method} {}", o.url);
    let lower = o.url.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return Err(format!("http_request {label}: only http and https URLs are allowed"));
    }
    let timeout = Duration::from_millis(o.timeout_ms.unwrap_or(DEFAULT_TIMEOUT_MS).clamp(100, MAX_TIMEOUT_MS));
    let mut req = agent().request(&method, &o.url).timeout(timeout);
    if let Some(h) = &o.headers {
        for (k, v) in h {
            req = req.set(k, v);
        }
    }
    let result = match &o.body {
        Some(b) => req.send_string(b),
        None => req.call(),
    };
    match result {
        Ok(resp) => read_response(resp, &label),
        // 4xx/5xx are valid responses for the caller to interpret (NuGet uses 404 for "not found").
        Err(ureq::Error::Status(_, resp)) => read_response(resp, &label),
        Err(ureq::Error::Transport(t)) => Err(format!("http_request {label}: {t}")),
    }
}

#[tauri::command]
pub async fn http_request(options: HttpRequest) -> Result<HttpResponse, String> {
    blocking(move || execute(options)).await
}
