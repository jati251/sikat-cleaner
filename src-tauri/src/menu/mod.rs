#[cfg(target_os = "macos")]
pub fn install_menu(app: &tauri::App) -> tauri::Result<()> {
    let menu = build_macos_menu(app.handle())?;
    app.set_menu(menu)?;
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn install_menu(_app: &tauri::App) -> tauri::Result<()> {
    // On Windows & Linux, omit the traditional Win32/GTK top menu bar so the dark
    // Midnight Sapphire layout stays clean; keyboard shortcuts are handled in the UI.
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn handle_menu_event<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    event: tauri::menu::MenuEvent,
) {
    use crate::platform;
    use tauri::Emitter;

    let id = event.id().as_ref();
    match id {
        "nav-smart-scan" => {
            let _ = app.emit("menu:navigate", "smart-scan");
        }
        "nav-system-junk" => {
            let _ = app.emit("menu:navigate", "system-junk");
        }
        "nav-developer-junk" => {
            let _ = app.emit("menu:navigate", "developer-junk");
        }
        "nav-duplicates" => {
            let _ = app.emit("menu:navigate", "duplicates");
        }
        "nav-privacy" => {
            let _ = app.emit("menu:navigate", "privacy");
        }
        "nav-space-lens" => {
            let _ = app.emit("menu:navigate", "space-lens");
        }
        "nav-large-files" => {
            let _ = app.emit("menu:navigate", "large-files");
        }
        "nav-app-manager" => {
            let _ = app.emit("menu:navigate", "app-manager");
        }
        "nav-startup-items" => {
            let _ = app.emit("menu:navigate", "startup-items");
        }
        "nav-performance" => {
            let _ = app.emit("menu:navigate", "performance");
        }
        "nav-optimize-repair" => {
            let _ = app.emit("menu:navigate", "optimize-repair");
        }
        "action-smart-scan" => {
            let _ = app.emit("menu:navigate", "smart-scan");
            let _ = app.emit("menu:run-smart-scan", ());
        }
        "action-rescan" => {
            let _ = app.emit("menu:rescan", ());
        }
        "action-purge-ram" => {
            let _ = app.emit("menu:navigate", "performance");
            let _ = app.emit("menu:purge-ram", ());
        }
        "action-flush-dns" => {
            let _ = app.emit("menu:navigate", "performance");
            let _ = app.emit("menu:flush-dns", ());
        }
        "action-check-updates" | "help-check-updates" => {
            let _ = app.emit("menu:check-updates", ());
        }
        "help-full-disk-access" => {
            let _ = platform::system_info::open_full_disk_access_settings();
        }
        "help-reveal-home" => {
            if let Some(home) = dirs::home_dir() {
                let _ = platform::system_info::reveal_in_file_manager(&home.to_string_lossy());
            }
        }
        _ => {}
    }
}

#[cfg(not(target_os = "macos"))]
pub fn handle_menu_event<R: tauri::Runtime>(
    _app: &tauri::AppHandle<R>,
    _event: tauri::menu::MenuEvent,
) {
}

#[cfg(target_os = "macos")]
fn build_macos_menu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<tauri::menu::Menu<R>> {
    use tauri::menu::{AboutMetadata, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};

    let about_meta = AboutMetadata {
        name: Some("Sikat Cleaner".into()),
        version: Some(app.package_info().version.to_string()),
        comments: Some(
            "Clean, optimize, and repair macOS & Windows — fast, free native utility.".into(),
        ),
        ..Default::default()
    };

    let check_updates_app =
        MenuItemBuilder::with_id("action-check-updates", "Check for Updates…").build(app)?;

    let app_submenu = SubmenuBuilder::new(app, "Sikat Cleaner")
        .item(&PredefinedMenuItem::about(
            app,
            Some("About Sikat Cleaner"),
            Some(about_meta),
        )?)
        .item(&check_updates_app)
        .separator()
        .item(&PredefinedMenuItem::services(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some("Hide Sikat Cleaner"))?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some("Quit Sikat Cleaner"))?)
        .build()?;

    let run_smart_care = MenuItemBuilder::with_id("action-smart-scan", "Run Smart Care")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let rescan_view = MenuItemBuilder::with_id("action-rescan", "Rescan Current View")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;
    let purge_ram = MenuItemBuilder::with_id("action-purge-ram", "Purge Inactive RAM")
        .accelerator("CmdOrCtrl+Alt+M")
        .build(app)?;
    let flush_dns = MenuItemBuilder::with_id("action-flush-dns", "Flush DNS Cache")
        .accelerator("CmdOrCtrl+Alt+D")
        .build(app)?;

    let tools_submenu = SubmenuBuilder::new(app, "Tools")
        .item(&run_smart_care)
        .item(&rescan_view)
        .separator()
        .item(&purge_ram)
        .item(&flush_dns)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    let edit_submenu = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    let nav_smart = MenuItemBuilder::with_id("nav-smart-scan", "Smart Care")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let nav_junk = MenuItemBuilder::with_id("nav-system-junk", "System Junk")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let nav_dev = MenuItemBuilder::with_id("nav-developer-junk", "Dev Artifacts")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;
    let nav_dup = MenuItemBuilder::with_id("nav-duplicates", "Duplicates")
        .accelerator("CmdOrCtrl+4")
        .build(app)?;
    let nav_priv = MenuItemBuilder::with_id("nav-privacy", "Privacy")
        .accelerator("CmdOrCtrl+5")
        .build(app)?;
    let nav_lens = MenuItemBuilder::with_id("nav-space-lens", "Space Lens")
        .accelerator("CmdOrCtrl+6")
        .build(app)?;
    let nav_large =
        MenuItemBuilder::with_id("nav-large-files", "Large & Old Files").build(app)?;
    let nav_apps = MenuItemBuilder::with_id("nav-app-manager", "Uninstaller")
        .accelerator("CmdOrCtrl+7")
        .build(app)?;
    let nav_startup = MenuItemBuilder::with_id("nav-startup-items", "Startup Items")
        .accelerator("CmdOrCtrl+8")
        .build(app)?;
    let nav_perf = MenuItemBuilder::with_id("nav-performance", "System Monitor")
        .accelerator("CmdOrCtrl+9")
        .build(app)?;
    let nav_opt = MenuItemBuilder::with_id("nav-optimize-repair", "Optimize & Repair")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;

    let view_submenu = SubmenuBuilder::new(app, "View")
        .item(&nav_smart)
        .item(&nav_junk)
        .item(&nav_dev)
        .item(&nav_dup)
        .item(&nav_priv)
        .item(&nav_lens)
        .item(&nav_large)
        .item(&nav_apps)
        .item(&nav_startup)
        .item(&nav_perf)
        .item(&nav_opt)
        .separator()
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;

    let window_submenu = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, Some("Zoom"))?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    let full_disk_access =
        MenuItemBuilder::with_id("help-full-disk-access", "Grant Full Disk Access…").build(app)?;
    let open_home =
        MenuItemBuilder::with_id("help-reveal-home", "Open Home Folder in Finder").build(app)?;
    let check_updates_help =
        MenuItemBuilder::with_id("help-check-updates", "Check for Updates…").build(app)?;

    let help_submenu = SubmenuBuilder::new(app, "Help")
        .item(&full_disk_access)
        .item(&open_home)
        .separator()
        .item(&check_updates_help)
        .build()?;

    MenuBuilder::new(app)
        .item(&app_submenu)
        .item(&tools_submenu)
        .item(&edit_submenu)
        .item(&view_submenu)
        .item(&window_submenu)
        .item(&help_submenu)
        .build()
}
