use std::process::Command;

pub const TASK_NAME: &str = "OilSlick_Office_v2";

pub fn handle_argument() -> Option<Result<(), String>> {
    let arg = std::env::args().nth(1)?;
    if arg != "--install-autostart" && arg != "--remove-autostart" {
        return None;
    }
    Some(run(&arg))
}

#[cfg(windows)]
fn run(arg: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let mut command = Command::new("schtasks.exe");
    command.creation_flags(0x08000000);
    if arg == "--install-autostart" {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let user = std::env::var("USERNAME").map_err(|e| format!("Cannot determine current user: {e}"))?;
        let domain = std::env::var("USERDOMAIN").unwrap_or_default();
        let user = if domain.is_empty() { user } else { format!("{domain}\\{user}") };
        command.args(["/Create", "/F", "/SC", "ONLOGON", "/RU", &user, "/IT", "/TN", TASK_NAME, "/TR"])
            .arg(format!("\"{}\"", exe.display()));
    } else {
        command.args(["/Delete", "/F", "/TN", TASK_NAME]);
    }
    let output = command.output().map_err(|e| e.to_string())?;
    if output.status.success() { Ok(()) } else {
        Err(format!("schtasks failed: {} {}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr)))
    }
}

#[cfg(not(windows))]
fn run(_: &str) -> Result<(), String> { Err("Autostart is only supported on Windows".into()) }
