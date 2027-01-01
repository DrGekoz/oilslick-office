use tauri::{Emitter, Manager, menu::{Menu, MenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

pub fn show(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn install(app: &tauri::App, port: u16) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Show / Hide", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Pause tour", true, None::<&str>)?;
    let copy = MenuItem::with_id(app, "copy", "Copy URL", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &pause, &copy, &quit])?;
    let mut builder = TrayIconBuilder::with_id("office-tray").menu(&menu)
        .tooltip("OilSlick Office").show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle" => if let Some(window) = app.get_webview_window("main") {
                if window.is_visible().unwrap_or(false) { let _ = window.hide(); } else { show(app); }
            },
            "pause" => { if let Some(window) = app.get_webview_window("main") {
                let _ = window.emit("pause-tour", ());
                let _ = window.eval("window.dispatchEvent(new CustomEvent('pause-tour'))");
            } },
            "copy" => { if let Err(e) = app.clipboard().write_text(format!("http://127.0.0.1:{port}/")) { eprintln!("Clipboard error: {e}"); } },
            "quit" => { let _ = app.save_window_state(StateFlags::all()); app.exit(0); },
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() { builder = builder.icon(icon.clone()); }
    builder.build(app)?;
    Ok(())
}
