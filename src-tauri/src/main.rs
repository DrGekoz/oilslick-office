#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod autostart;
mod boundary;
mod bridge;
mod feeds;
mod providers;
mod presets;
mod server;
mod tray;
use tauri::Manager;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

fn message(text: &str) {
    eprintln!("{text}");
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_OK, MB_ICONINFORMATION};
        let text: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
        let title: Vec<u16> = "OilSlick Office".encode_utf16().chain(Some(0)).collect();
        MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_OK | MB_ICONINFORMATION);
    }
}

fn office_health_responds(port: u16) -> bool {
    use std::io::{Read, Write};
    use std::time::Duration;
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = std::net::TcpStream::connect_timeout(&address, Duration::from_millis(400)) else { return false; };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
    if write!(stream, "GET /api/office/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").is_err() { return false; }
    let mut bytes = [0; 128];
    stream.read(&mut bytes).ok().is_some_and(|n| bytes[..n].starts_with(b"HTTP/1.1 200"))
}

fn main() {
    if let Some(result) = autostart::handle_argument() {
        match result {
            Ok(()) => message("Autostart task updated successfully."),
            Err(error) => { message(&error); std::process::exit(1); }
        }
        return;
    }
    let port = match std::env::var("OFFICE_PORT") {
        Ok(value) => match value.parse::<u16>().ok().filter(|p| *p != 0) {
            Some(port) => port,
            None => { message("OFFICE_PORT must be a port from 1 to 65535"); return; }
        },
        Err(std::env::VarError::NotPresent) => 8791,
        Err(e) => { message(&format!("Invalid OFFICE_PORT: {e}")); return; }
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| tray::show(app)))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(move |app| {
            // Single-instance plugin runs first, so an existing v2 gets focus before binding.
            let listener = match std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port)) {
                Ok(listener) => listener,
                Err(error) => {
                    let detail = if office_health_responds(port) { "An Office health endpoint is already answering there." } else { "Another service may be using it." };
                    message(&format!("OilSlick Office could not start: port {port} is already in use or unavailable ({error}). {detail} The existing service was not changed."));
                    std::process::exit(1);
                }
            };
            listener.set_nonblocking(true)?;
            tauri::async_runtime::spawn(async move {
                match tokio::net::TcpListener::from_std(listener) {
                    Ok(listener) => if let Err(error) = axum::serve(listener, server::router(port)).await { eprintln!("Office HTTP server failed: {error}"); },
                    Err(error) => eprintln!("Could not start HTTP listener: {error}"),
                }
            });
            tray::install(app, port)?;
            let window = app.get_webview_window("main").ok_or("main window missing")?;
            window.navigate(format!("http://127.0.0.1:{port}/").parse()?)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.app_handle().save_window_state(StateFlags::all());
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!()).expect("Could not run OilSlick Office");
}
