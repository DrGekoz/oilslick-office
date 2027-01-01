use axum::http::uri::Authority;
use url::Url;

fn authority(value: &str) -> Option<Authority> {
    if value.is_empty() || value.contains(['@', '/', '\\', '?', '#']) || value.chars().any(char::is_whitespace) {
        return None;
    }
    let parsed: Authority = value.parse().ok()?;
    if parsed.host().is_empty() || (value.contains(':') && parsed.port_u16().is_none()) {
        return None;
    }
    Some(parsed)
}

pub fn allowed_host(value: &str, port: u16) -> bool {
    let Some(a) = authority(value) else { return false };
    let host = a.host().to_ascii_lowercase();
    if host == "127.0.0.1" || host == "localhost" {
        return a.port_u16() == Some(port);
    }
    let Some(prefix) = host.strip_suffix(".ts.net") else { return false };
    !prefix.is_empty() && prefix.split('.').all(|label| !label.is_empty() && !label.starts_with('-') && !label.ends_with('-') && label.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-'))
}

pub fn origin_matches(origin: &str, host_header: &str) -> bool {
    let Some(host) = authority(host_header) else { return false };
    let Ok(url) = Url::parse(origin) else { return false };
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() || url.password().is_some() || url.path() != "/" || url.query().is_some() || url.fragment().is_some() || origin.ends_with('/') {
        return false;
    }
    let scheme = if host.host().eq_ignore_ascii_case("localhost") || host.host() == "127.0.0.1" { "http" } else { "https" };
    url.scheme() == scheme && url.host_str().is_some_and(|h| h.eq_ignore_ascii_case(host.host())) && url.port_or_known_default() == Some(host.port_u16().unwrap_or(if scheme == "http" { 80 } else { 443 }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn host_allowlist() {
        for host in ["localhost:8799", "127.0.0.1:8799", "node.tail.ts.net:9444", "NODE.TS.NET"] { assert!(allowed_host(host, 8799), "{host}"); }
        for host in ["localhost", "localhost:8791", "127.0.0.2:8799", "evil.com:8799", "ts.net", ".ts.net", "evil.ts.net.evil.com", "foo..ts.net", "foo.ts.net:abc", "foo.ts.net@evil.com", "localhost:8799/path", "[::1]:8799"] { assert!(!allowed_host(host, 8799), "{host}"); }
    }
    #[test]
    fn same_origin_only() {
        for (origin, host) in [("http://localhost:8799", "localhost:8799"), ("https://node.tail.ts.net:9444", "node.tail.ts.net:9444")] { assert!(origin_matches(origin, host)); }
        for (origin, host) in [("http://localhost:8791", "localhost:8799"), ("https://localhost:8799", "localhost:8799"), ("http://node.tail.ts.net:9444", "node.tail.ts.net:9444"), ("https://node.tail.ts.net:443", "node.tail.ts.net:9444"), ("https://evil.com", "node.tail.ts.net:9444"), ("null", "localhost:8799"), ("http://localhost:8799/path", "localhost:8799")] { assert!(!origin_matches(origin, host), "{origin}"); }
    }
}
