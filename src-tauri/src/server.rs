use axum::{
    extract::{Request, State},
    http::{header, Method, StatusCode},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde_json::json;

#[path = "kill.rs"]
mod kill;
#[path = "terminal.rs"]
mod terminal;

pub fn router(port: u16) -> Router {
    let bridge = crate::bridge::Bridge::configured();
    let office = bridge.clone();
    let feeds = std::sync::Arc::new(crate::feeds::Feeds::default());
    let settings_feeds = feeds.clone();
    let settings_feeds_patch = feeds.clone();
    let settings_office = office.clone();
    let health = bridge.clone();
    let kill_one = bridge.clone();
    let kill_all = bridge.clone();
    let terminals = terminal::Manager::default();
    let terminal_reads = terminals.clone();
    Router::new()
        .route("/", get(|| async { Html(include_str!("../../web/index.html")) }))
        .route("/app.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/app.css")) }))
        .route("/main.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/main.mjs")) }))
        .route("/layout.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/layout.mjs")) }))
        .route("/tower.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/tower.mjs")) }))
        .route("/tower-scene.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/tower-scene.mjs")) }))
        .route("/tower-shaders.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/tower-shaders.mjs")) }))
        .route("/assets-loader.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/assets-loader.mjs")) }))
        .route("/avatar-rig.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/avatar-rig.mjs")) }))
        .route("/assets/models/{name}", get(tower_model))
        .route("/cast-manifest.json", get(|| async { ([(header::CONTENT_TYPE, "application/json; charset=utf-8")], include_str!("../../assets-src/cast/manifest.json")) }))
        .route("/topbar.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/topbar.js")) }))
        .route("/roster.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/roster.css")) }))
        .route("/roster.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/roster.js")) }))
        .route("/terminal.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/terminal.js")) }))
        .route("/terminal-controls.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/terminal-controls.js")) }))
        .route("/terminal.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/terminal.css")) }))
        .route("/grid/grid.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/grid/grid.css")) }))
        .route("/grid/grid-view.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/grid/grid-view.mjs")) }))
        .route("/grid/cell-terminal.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/grid/cell-terminal.mjs")) }))
        .route("/grid/layouts.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/grid/layouts.mjs")) }))
        .route("/grid/store.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/grid/store.mjs")) }))
        .route("/settings.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/settings.css")) }))
        .route("/settings.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/settings.mjs")) }))
        .route("/mobile.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/mobile.css")) }))
        .route("/mobile.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/mobile.js")) }))
        .route("/agent-card.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/agent-card.css")) }))
        .route("/agent-card.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/agent-card.mjs")) }))
        .route("/agent-settings.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/agent-settings.css")) }))
        .route("/agent-settings.mjs", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/agent-settings.mjs")) }))
        .route("/vendor/xterm/xterm.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../../web/vendor/xterm/xterm.css")) }))
        .route("/vendor/xterm/xterm.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/vendor/xterm/xterm.js")) }))
        .route("/vendor/xterm/addon-fit.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/vendor/xterm/addon-fit.js")) }))
        .route("/vendor/xterm/addon-unicode11.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../../web/vendor/xterm/addon-unicode11.js")) }))
        .route("/api/office/terminal/{action}", get(move |axum::extract::Path(action): axum::extract::Path<String>, headers: axum::http::HeaderMap| { let m=terminal_reads.clone(); async move {terminal::handle_get(m,action,headers).await} }).post(move |axum::extract::Path(action): axum::extract::Path<String>, headers: axum::http::HeaderMap, body: axum::body::Bytes| { let m=terminals.clone(); async move {terminal::handle(m,action,headers,body).await} }))
        .route("/api/office", get(move || { let b=office.clone(); let f=feeds.clone(); async move { Json(crate::feeds::office_state(b, f).await) } }))
        .route("/api/office/health", get(move || { let b=health.clone(); async move { Json(b.health().await) } }))
        .route("/api/settings/providers", get(move || { let f=settings_feeds.clone(); let b=settings_office.clone(); async move { let office=crate::feeds::office_state(b, f.clone()).await; Json(crate::feeds::provider_settings(&f, &office)) } }).patch(move |body: axum::body::Bytes| { let f=settings_feeds_patch.clone(); async move { match crate::feeds::patch_providers(&f, &body) { Ok(t) => Json(json!({"ok": true, "providers": {"hermes": t.hermes, "codex": t.codex, "claude": t.claude}})).into_response(), Err((code, message)) => (StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_REQUEST), Json(json!({"ok": false, "error": message}))).into_response() } } }))
        .route("/api/agent/kill", post(move |body: axum::body::Bytes| {let b=kill_one.clone(); async move {kill_request(b, body, false).await}}))
        .route("/api/agent/kill_all", post(move |body: axum::body::Bytes| {let b=kill_all.clone(); async move {kill_request(b, body, true).await}}))
        .fallback(fallback)
        .layer(middleware::from_fn_with_state(port, enforce_boundary))
}

async fn tower_model(axum::extract::Path(name): axum::extract::Path<String>) -> Response {
    // Exact allowlist, embedded in the exe like the renderer. Never resolve a URL to disk.
    macro_rules! model {
        ($id:literal) => { include_bytes!(concat!("../../web/assets/models/", $id, ".glb")).as_slice() };
    }
    let bytes = match name.as_str() {
        "floor-slab.glb" => model!("floor-slab"),
        "wall-panel.glb" => model!("wall-panel"),
        "desk.glb" => model!("desk"),
        "chair.glb" => model!("chair"),
        "monitor.glb" => model!("monitor"),
        "keyboard.glb" => model!("keyboard"),
        "desk-lamp.glb" => model!("desk-lamp"),
        "elevator-core.glb" => model!("elevator-core"),
        "server-rack.glb" => model!("server-rack"),
        "sofa.glb" => model!("sofa"),
        "exec-desk.glb" => model!("exec-desk"),
        "planter.glb" => model!("planter"),
        "office-plant.glb" => model!("office-plant"),
        "ceiling-light.glb" => model!("ceiling-light"),
        "skyline-block-a.glb" => model!("skyline-block-a"),
        "skyline-block-b.glb" => model!("skyline-block-b"),
        "mug.glb" => model!("mug"),
        "papers.glb" => model!("papers"),
        "brakk.glb" => model!("brakk"),
        "brakk_beard_01_stubble.glb" => model!("brakk_beard_01_stubble"),
        "brakk_beard_02_short_beard.glb" => model!("brakk_beard_02_short_beard"),
        "brakk_beard_03_full_beard.glb" => model!("brakk_beard_03_full_beard"),
        "brakk_beard_04_moustache.glb" => model!("brakk_beard_04_moustache"),
        "brakk_beard_05_goatee.glb" => model!("brakk_beard_05_goatee"),
        "brakk_beard_06_forked_beard.glb" => model!("brakk_beard_06_forked_beard"),
        "brakk_beard_07_braided_beard.glb" => model!("brakk_beard_07_braided_beard"),
        "brakk_beard_08_sideburns.glb" => model!("brakk_beard_08_sideburns"),
        "brakk_field_footwear.glb" => model!("brakk_field_footwear"),
        "brakk_field_headwear.glb" => model!("brakk_field_headwear"),
        "brakk_field_lower.glb" => model!("brakk_field_lower"),
        "brakk_field_top.glb" => model!("brakk_field_top"),
        "brakk_hair_01_short_crop.glb" => model!("brakk_hair_01_short_crop"),
        "brakk_hair_02_long_waves.glb" => model!("brakk_hair_02_long_waves"),
        "brakk_hair_03_side_braid.glb" => model!("brakk_hair_03_side_braid"),
        "brakk_hair_04_twin_braids.glb" => model!("brakk_hair_04_twin_braids"),
        "brakk_hair_05_topknot.glb" => model!("brakk_hair_05_topknot"),
        "brakk_hair_06_textured_curls.glb" => model!("brakk_hair_06_textured_curls"),
        "brakk_hair_07_swept_undercut.glb" => model!("brakk_hair_07_swept_undercut"),
        "brakk_hair_08_shoulder_bob.glb" => model!("brakk_hair_08_shoulder_bob"),
        "brakk_noble_footwear.glb" => model!("brakk_noble_footwear"),
        "brakk_noble_headwear.glb" => model!("brakk_noble_headwear"),
        "brakk_noble_lower.glb" => model!("brakk_noble_lower"),
        "brakk_noble_top.glb" => model!("brakk_noble_top"),
        "brakk_tavern_footwear.glb" => model!("brakk_tavern_footwear"),
        "brakk_tavern_headwear.glb" => model!("brakk_tavern_headwear"),
        "brakk_tavern_lower.glb" => model!("brakk_tavern_lower"),
        "brakk_tavern_top.glb" => model!("brakk_tavern_top"),
        "lyra.glb" => model!("lyra"),
        "lyra_field_footwear.glb" => model!("lyra_field_footwear"),
        "lyra_field_headwear.glb" => model!("lyra_field_headwear"),
        "lyra_field_lower.glb" => model!("lyra_field_lower"),
        "lyra_field_top.glb" => model!("lyra_field_top"),
        "lyra_hair_01_short_crop.glb" => model!("lyra_hair_01_short_crop"),
        "lyra_hair_02_long_waves.glb" => model!("lyra_hair_02_long_waves"),
        "lyra_hair_03_side_braid.glb" => model!("lyra_hair_03_side_braid"),
        "lyra_hair_04_twin_braids.glb" => model!("lyra_hair_04_twin_braids"),
        "lyra_hair_05_topknot.glb" => model!("lyra_hair_05_topknot"),
        "lyra_hair_06_textured_curls.glb" => model!("lyra_hair_06_textured_curls"),
        "lyra_hair_07_swept_undercut.glb" => model!("lyra_hair_07_swept_undercut"),
        "lyra_hair_08_shoulder_bob.glb" => model!("lyra_hair_08_shoulder_bob"),
        "lyra_noble_footwear.glb" => model!("lyra_noble_footwear"),
        "lyra_noble_headwear.glb" => model!("lyra_noble_headwear"),
        "lyra_noble_lower.glb" => model!("lyra_noble_lower"),
        "lyra_noble_top.glb" => model!("lyra_noble_top"),
        "lyra_tavern_footwear.glb" => model!("lyra_tavern_footwear"),
        "lyra_tavern_headwear.glb" => model!("lyra_tavern_headwear"),
        "lyra_tavern_lower.glb" => model!("lyra_tavern_lower"),
        "lyra_tavern_top.glb" => model!("lyra_tavern_top"),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    ([(header::CONTENT_TYPE, "model/gltf-binary")], bytes).into_response()
}

async fn kill_request(bridge: crate::bridge::Bridge, body: axum::body::Bytes, all: bool) -> Response {
    let data: serde_json::Value = match serde_json::from_slice(if body.is_empty() { b"{}" } else { &body }) {
        Ok(v) => v,
        Err(_) => return (StatusCode::BAD_REQUEST, Json(json!({"ok":false,"error":"Invalid JSON request"}))).into_response(),
    };
    if !data.is_object() { return (StatusCode::BAD_REQUEST, Json(json!({"ok":false,"error":"JSON request must be an object"}))).into_response(); }
    let keep: Vec<String> = data["keep"].as_array().into_iter().flatten().filter_map(|v|v.as_str().map(str::to_owned)).collect();
    let id=data["id"].as_str().unwrap_or("").trim();
    // Validation and explicit keep decisions do not require a roster or contact the gateway.
    if !all && (id.is_empty() || keep.iter().any(|k|k==id)) { return Json(kill::one(id,&keep,None).await).into_response(); }
    let state=bridge.state().await;
    if state["ok"] != true {
        let error=state["error"].as_str().unwrap_or("the office roster could not be read — nothing stopped");
        return Json(if all {json!({"ok":false,"killed":[],"failed":[],"protected":[],"blocked":true,"error":error})} else {json!({"ok":false,"reason":"unknown-mapping","stopped":false,"id":id,"error":error})}).into_response();
    }
    let agents=state["agents"].as_array().cloned().unwrap_or_default();
    if !all {
        let agent=agents.iter().find(|a|a["id"].as_str()==Some(id));
        return Json(kill::one(id,&keep,agent).await).into_response();
    }
    let (mut killed,mut failed,mut protected)=(Vec::new(),Vec::new(),Vec::new());
    for a in &agents {
        let id=a["id"].as_str().unwrap_or(""); if id.is_empty(){continue}
        if a["master"]==true || keep.iter().any(|k|k==id) {protected.push(json!({"id":id,"label":a["label"]})); continue}
        let result=kill::one(id,&keep,Some(a)).await;
        if result["ok"]==true {killed.push(json!({"id":id,"label":a["label"],"via":result["via"]}));}
        else if result["reason"]=="master" {protected.push(json!({"id":id,"label":a["label"]}));}
        else {failed.push(json!({"id":id,"label":a["label"],"reason":result["reason"],"error":result["error"]}));}
    }
    Json(json!({"ok":true,"stopped_count":killed.len(),"failed_count":failed.len(),"killed":killed,"failed":failed,"protected":protected})).into_response()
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
    async fn mutation_validation_never_stops_an_agent() {
        let app=router(8799);
        let call=|path: &'static str, body: &'static str, terminal_header: bool| {
            let mut r=Request::builder().method("POST").uri(path).header("host","127.0.0.1:8799").header("origin","http://127.0.0.1:8799").header("content-type","application/json");
            if terminal_header {r=r.header("x-oilslick-terminal","1");}
            app.clone().oneshot(r.body(Body::from(body)).unwrap())
        };
        let r=call("/api/agent/kill",r#"{"id":"","keep":[]}"#,false).await.unwrap();
        assert_eq!(r.status(),StatusCode::OK);
        let v:serde_json::Value=serde_json::from_slice(&to_bytes(r.into_body(),4096).await.unwrap()).unwrap();
        assert_eq!(v["reason"],"unknown-mapping");assert_eq!(v["stopped"],false);
        let r=call("/api/agent/kill",r#"{"id":"protected-id","keep":["protected-id"]}"#,false).await.unwrap();
        let v:serde_json::Value=serde_json::from_slice(&to_bytes(r.into_body(),4096).await.unwrap()).unwrap();assert_eq!(v["reason"],"master");
        assert_eq!(call("/api/office/terminal/status",r#"{"token":"unknown"}"#,false).await.unwrap().status(),StatusCode::FORBIDDEN);
        assert_eq!(call("/api/office/terminal/status",r#"{"token":"unknown"}"#,true).await.unwrap().status(),StatusCode::NOT_FOUND);
        assert_eq!(call("/api/office/terminal/close",r#"{"token":"unknown"}"#,true).await.unwrap().status(),StatusCode::OK);
    }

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
