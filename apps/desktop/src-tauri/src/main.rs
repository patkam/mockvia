#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod engine;
mod files;
mod tokens;

use engine::Engine;
use tauri::{AppHandle, Manager, RunEvent};
use tauri_plugin_notification::NotificationExt;

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_window(app);
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .setup(|app| {
            let handle = app.handle().clone();
            app.notification()
                .on_action(move |_| show_window(&handle))?;
            Ok(())
        })
        .manage(Engine::default())
        .invoke_handler(tauri::generate_handler![
            engine::engine_connection,
            files::show_project,
            tokens::read_token,
            tokens::save_token,
            tokens::delete_token
        ])
        .build(tauri::generate_context!())
        .expect("the app could not start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<Engine>().stop();
            }
        });
}
