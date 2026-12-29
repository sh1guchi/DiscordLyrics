#![windows_subsystem = "windows"]
use eframe::egui::*;
use std::{
    fs,
    io::{self, BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Command, Stdio},
    sync::mpsc::{Receiver, Sender, channel},
    thread,
    time::Duration,
};
const MINT: Color32 = Color32::from_rgb(112, 229, 190);
const DARK: Color32 = Color32::from_rgb(18, 21, 28);
const VERSION: &str = env!("CARGO_PKG_VERSION");
enum Event {
    Step(usize),
    Wait(bool),
    Finish(bool),
}
fn base() -> PathBuf {
    PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap()).join("DiscordLyrics")
}
fn files(root: &std::path::Path) -> io::Result<()> {
    let dir = root.join("vencord-userplugin/spotifyLyricsStatus");
    fs::create_dir_all(&dir)?;
    fs::write(
        root.join("install.ps1"),
        include_bytes!("../../install.ps1"),
    )?;
    fs::write(
        root.join("configure.cjs"),
        include_bytes!("../../configure.cjs"),
    )?;
    macro_rules! bundle {($($file:literal),*)=>{$(fs::write(dir.join($file),include_bytes!(concat!("../../vencord-userplugin/spotifyLyricsStatus/",$file)))?;)*}}
    bundle!(
        "index.ts",
        "native.ts",
        "presence.ts",
        "fonts.ts",
        "players.ts",
        "extras.ts",
        "panel.tsx",
        "cache.ts"
    );
    Ok(())
}
fn install(tx: Sender<Event>, latest: bool, test: bool) -> io::Result<bool> {
    let root = base().join(format!("Setup-{}", VERSION));
    files(&root)?;
    let mut log = fs::File::create(base().join("setup.log"))?;
    let mut cmd = Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").unwrap())
            .join("System32/WindowsPowerShell/v1.0/powershell.exe"),
    );
    cmd.current_dir(&root).creation_flags(0x08000000).args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "& .\\install.ps1 -Gui",
    ]);
    if latest {
        cmd.arg("-Latest");
    }
    if test {
        cmd.arg("-BuildOnly");
    }
    let mut child = cmd
        .arg("2>&1")
        .stdout(Stdio::piped())
        .stderr(Stdio::from(log.try_clone()?))
        .spawn()?;
    for bytes in BufReader::new(child.stdout.take().unwrap()).split(b'\n') {
        let bytes = bytes?;
        let line = String::from_utf8_lossy(&bytes);
        let _ = writeln!(log, "{}", line.trim_end());
        for i in 1..=4 {
            if line.starts_with(&format!("[{i}/4]")) {
                let _ = tx.send(Event::Step(i));
            }
        }
        if line.starts_with("[waiting]") {
            let _ = tx.send(Event::Wait(true));
        }
        if line.starts_with("[resuming]") {
            let _ = tx.send(Event::Wait(false));
        }
    }
    Ok(child.wait()?.success())
}
#[derive(Default)]
struct App {
    en: bool,
    step: usize,
    waiting: bool,
    done: Option<bool>,
    rx: Option<Receiver<Event>>,
}
impl App {
    fn start(&mut self, latest: bool) {
        let (tx, rx) = channel();
        self.rx = Some(rx);
        self.step = 1;
        self.done = None;
        self.waiting = false;
        thread::spawn(move || {
            let result = install(tx.clone(), latest, false).unwrap_or_else(|e| {
                let _ = fs::write(base().join("setup.log"), e.to_string());
                false
            });
            let _ = tx.send(Event::Finish(result));
        });
    }
}
impl eframe::App for App {
    fn update(&mut self, ctx: &Context, _: &mut eframe::Frame) {
        let events: Vec<_> = self.rx.iter().flat_map(|r| r.try_iter()).collect();
        for e in events {
            match e {
                Event::Step(i) => self.step = i,
                Event::Wait(w) => self.waiting = w,
                Event::Finish(ok) => {
                    self.rx = None;
                    self.done = Some(ok);
                    self.waiting = false;
                }
            }
        }
        let busy = self.rx.is_some();
        if busy {
            ctx.request_repaint_after(Duration::from_millis(150));
            if ctx.input(|i| i.viewport().close_requested()) {
                ctx.send_viewport_cmd(ViewportCommand::CancelClose);
            }
        }
        let en = self.en;
        let t = |a: &'static str, b: &'static str| if en { b } else { a };
        CentralPanel::default().frame(Frame::new().fill(DARK).inner_margin(26)).show(ctx,|ui|{
            ui.spacing_mut().item_spacing=vec2(8.,12.);
            ui.horizontal(|ui|{
                ui.label(RichText::new("DiscordLyrics").size(27.).strong().color(Color32::WHITE));
                ui.colored_label(MINT,VERSION);
                ui.with_layout(Layout::right_to_left(Align::Center),|ui|{if ui.button(t("EN","RU")).clicked(){self.en=!en;}});
            });
            ui.label(t("Discord Stable   /   Windows   /   Spotify + Rustify","Discord Stable   /   Windows   /   Spotify + Rustify"));
            Frame::new().fill(Color32::from_rgb(30,35,45)).corner_radius(14).inner_margin(17).show(ui,|ui|{
                ui.set_width(ui.available_width());
                let steps=[t("Подготовка","Prepare"),t("Загрузка Vencord","Download Vencord"),t("Сборка плагина и клиента","Build plugin and client"),t("Установка с резервной копией","Install with backup")];
                for(i,step)in steps.iter().enumerate(){ui.horizontal(|ui|{
                    let active=self.step>i;
                    ui.colored_label(if active{MINT}else{Color32::GRAY},format!("0{}",i+1));
                    ui.label(RichText::new(*step).size(15.).color(if active{Color32::WHITE}else{Color32::LIGHT_GRAY}));
                    if busy&&self.step==i+1{ui.spinner();}
                });}
                ui.add(ProgressBar::new(if self.done==Some(true){1.}else{self.step as f32/5.}).desired_height(4.).fill(MINT));
            });
            if self.waiting{ui.colored_label(MINT,t("Закрой Discord через трей. Установка продолжится сама.","Quit Discord from the tray to continue."));}
            else if let Some(ok)=self.done{
                if ok{ui.colored_label(MINT,t("Готово. Запусти Discord и включи музыку.","Ready. Start Discord and play music."));}
                else{ui.colored_label(Color32::LIGHT_RED,t("Установка не удалась. Подробности в журнале.","Setup failed. See log for details."));}
            }else if busy{ui.label(t("Не закрывай установщик до завершения.","Keep this window open until setup completes."));}
            else{ui.label(t("Установка заменит сборку Vencord и отключит её автообновление. Обновить — последний релиз плагина с GitHub и актуальный Vencord.","Setup replaces Vencord and disables its auto-updates. Update installs the latest GitHub plugin release with current Vencord."));}
            ui.add_space(4.);
            ui.horizontal_wrapped(|ui|{
                if !busy{
                    if ui.add(Button::new(RichText::new(t("Установить","Install")).color(DARK).strong()).fill(MINT).min_size(vec2(133.,39.))).clicked(){self.start(false);}
                    if ui.add(Button::new(t("Обновить","Update")).min_size(vec2(116.,39.))).clicked(){self.start(true);}
                }
                if base().join("setup.log").exists()&&ui.button(t("Журнал","Log")).clicked(){let _=Command::new("notepad.exe").arg(base().join("setup.log")).spawn();}
            });
        });
    }
}
fn main() -> eframe::Result {
    let args: Vec<_> = std::env::args().collect();
    if args.iter().any(|a| a == "--build-only") {
        let (tx, _) = channel();
        let ok = install(tx, args.iter().any(|a| a == "--latest"), true).unwrap_or(false);
        std::process::exit(if ok { 0 } else { 1 });
    }
    eframe::run_native(
        "DiscordLyrics Setup",
        eframe::NativeOptions {
            viewport: ViewportBuilder::default()
                .with_inner_size([475., 440.])
                .with_min_inner_size([460., 440.]),
            ..Default::default()
        },
        Box::new(|cc| {
            cc.egui_ctx.set_visuals(Visuals::dark());
            Ok(Box::new(App::default()))
        }),
    )
}
