use axum::{
    extract::{Request, State},
    http::{header, Method, StatusCode},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde_json::json;

pub fn router(port: u16) -> Router {
    let bridge = crate::bridge::Bridge::configured();
    let office = bridge.clone();
    let health = bridge.clone();
    Router::new()
        .route("/", get(|| async { Html(include_str!("../../web/index.html").replace("</head>", "<link rel=\"stylesheet\" href=\"/app.css\"><script type=\"module\" src=\"/main.mjs\"></script></head>")) }))
        .route("/app.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/app.css")) }))
        .route("/main.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/main.mjs")) }))
        .route("/layout.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/layout.mjs")) }))
        .route("/tower.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/tower.mjs")) }))
        .route("/roster.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/roster.css")) }))
        .route("/roster.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/roster.js")) }))
        .route("/api/office", get(move || { let b=office.clone(); async move { Json(b.state().await) } }))
        .route("/api/office/health", get(move || { let b=health.clone(); async move { Json(b.health().await) } }))
        .fallback(fallback)
        .layer(middleware::from_fn_with_state(port, enforce_boundary))
}

async fn fallback(request: Request) -> Response {
    let error = if request.uri().path().starts_with("/api/") { "unknown office route" } else { "not found" };
    (StatusCode::NOT_FOUND, Json(json!({"ok": false, "error": error}))).into_response()
}

async fn enforce_boundary(State(port): State<u16>, request: Request, next: Next) -> Response {
    let headers = request.headers();
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or("");
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let cross_site = headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()).is_some_and(|v| v.eq_ignore_ascii_case("cross-site"));
    let mutation = !matches!(*request.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    let invalid_origin = headers.contains_key(header::ORIGIN) && !origin.is_some_and(|o| crate::boundary::origin_matches(o, host));
    if !crate::boundary::allowed_host(host, port) || invalid_origin || cross_site || (mutation && origin.is_none()) {
        return (StatusCode::FORBIDDEN, Json(json!({"ok": false, "error": "Forbidden office request"}))).into_response();
    }
    next.run(request).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::{to_bytes, Body}, http::Request};
    use tower::ServiceExt;

    #[tokio::test]
    async fn routes_and_boundary_are_enforced() {
        let app = router(8799);
        let call = |method, path, host, origin: Option<&str>| {
            let mut builder = Request::builder().method(method).uri(path).header("host", host);
            if let Some(origin) = origin { builder = builder.header("origin", origin); }
            app.clone().oneshot(builder.body(Body::empty()).unwrap())
        };
        let health = call("GET", "/api/office/health", "127.0.0.1:8799", None).await.unwrap();
        assert_eq!(health.status(), StatusCode::OK);
        let body = to_bytes(health.into_body(), 1024).await.unwrap();
        assert!(serde_json::from_slice::<serde_json::Value>(&body).unwrap().get("last_fetch").is_some());
        assert_eq!(call("GET", "/", "localhost:8799", None).await.unwrap().status(), StatusCode::OK);
        let unknown = call("GET", "/api/missing", "localhost:8799", None).await.unwrap();
        assert_eq!(unknown.status(), StatusCode::NOT_FOUND);
        let body = to_bytes(unknown.into_body(), 1024).await.unwrap();
        assert_eq!(serde_json::from_slice::<serde_json::Value>(&body).unwrap()["error"], "unknown office route");
        assert_eq!(call("GET", "/", "evil.com", None).await.unwrap().status(), StatusCode::FORBIDDEN);
        assert_eq!(call("POST", "/api/missing", "localhost:8799", None).await.unwrap().status(), StatusCode::FORBIDDEN);
        assert_eq!(call("POST", "/api/missing", "localhost:8799", Some("http://evil.com")).await.unwrap().status(), StatusCode::FORBIDDEN);
        assert_eq!(call("POST", "/api/missing", "localhost:8799", Some("http://localhost:8799")).await.unwrap().status(), StatusCode::NOT_FOUND);
    }
}
