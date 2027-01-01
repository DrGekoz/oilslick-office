#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod boundary;
mod bridge;
mod server;
use tauri::Manager;

fn main() {
    let port = match std::env::var("OFFICE_PORT") {
        Ok(value) => value.parse::<u16>().ok().filter(|p| *p != 0).expect("OFFICE_PORT must be a port from 1 to 65535"),
        Err(std::env::VarError::NotPresent) => 8791,
        Err(e) => panic!("Invalid OFFICE_PORT: {e}"),
    };
    // Bind synchronously so a port conflict is reported instead of opening a broken app.
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port)).expect("Could not bind the office HTTP listener");
    listener.set_nonblocking(true).expect("Could not configure HTTP listener");
    tauri::async_runtime::spawn(async move {
        let listener = tokio::net::TcpListener::from_std(listener).expect("Could not start HTTP listener");
        if let Err(error) = axum::serve(listener, server::router(port)).await {
            eprintln!("Office HTTP server failed: {error}");
        }
    });
    tauri::Builder::default().setup(move |app| {
        let window = app.get_webview_window("main").ok_or("main window missing")?;
        window.navigate(format!("http://127.0.0.1:{port}/").parse()?)?;
        Ok(())
    }).run(tauri::generate_context!()).expect("Could not run OilSlick Office");
}
