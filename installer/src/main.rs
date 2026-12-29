#![windows_subsystem = "windows"]
mod preview;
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
const ACCENT: Color32 = Color32::from_rgb(32, 88, 224);
const PAPER: Color32 = Color32::from_rgb(241, 245, 255);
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
        "platforms.ts",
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
    preview: preview::Preview,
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
        CentralPanel::default()
            .frame(Frame::new().fill(PAPER))
            .show(ctx, |ui| {
                self.preview.draw(ui, en);
                let p = ui.painter().clone();
                let fg = Color32::from_rgb(21, 33, 63);
                let muted = Color32::from_rgb(73, 91, 128);
                let panel = Color32::from_rgb(255, 255, 255);
                let edge = Color32::from_rgb(216, 227, 253);
                let text = |x, y, align, label: &str, size, bold, color| {
                    let font = if bold {
                        FontFamily::Name("heading".into())
                    } else {
                        FontFamily::Proportional
                    };
                    p.text(pos2(x, y), align, label, FontId::new(size, font), color);
                };
                let left = Align2::LEFT_CENTER;
                let mid = Align2::CENTER_CENTER;
                let box_at = |x, y, w, h| Rect::from_min_size(pos2(x, y), vec2(w, h));
                let btn =
                    |ui: &mut Ui, id: &str, r: Rect, label: &str, bg: Color32, color: Color32| {
                        let resp = ui
                            .interact(r, Id::new(id), Sense::click())
                            .on_hover_cursor(CursorIcon::PointingHand);
                        let tint = if resp.is_pointer_button_down_on() {
                            0.88
                        } else if resp.hovered() || resp.has_focus() {
                            0.94
                        } else {
                            1.
                        };
                        p.rect_filled(r, 10, bg.gamma_multiply(tint));
                        if resp.has_focus() {
                            p.rect_stroke(r, 10, Stroke::new(1_f32, fg), StrokeKind::Inside);
                        }
                        text(
                            r.center().x,
                            r.center().y - 1.,
                            mid,
                            label,
                            if id == "lang" { 13. } else { 15. },
                            true,
                            color,
                        );
                        resp.clicked()
                    };
                p.rect_filled(box_at(26., 26., 50., 50.), 15, ACCENT);
                for (i, h) in [10., 23., 32., 18., 11.].into_iter().enumerate() {
                    p.rect_filled(box_at(37. + 6. * i as f32, 51. - h / 2., 4., h), 2, PAPER);
                }
                text(90., 37., left, "DiscordLyrics", 26., true, fg);
                p.rect_filled(
                    box_at(261., 27., 56., 23.),
                    7,
                    Color32::from_rgb(217, 229, 255),
                );
                text(289., 37., mid, &format!("v{VERSION}"), 12., true, ACCENT);
                text(
                    91.,
                    65.,
                    left,
                    "Discord Stable   ·   Spotify + Rustify",
                    14.,
                    false,
                    muted,
                );
                if btn(
                    ui,
                    "lang",
                    box_at(438., 32., 56., 34.),
                    t("EN", "RU"),
                    panel,
                    fg,
                ) {
                    self.en = !en;
                }
                // The waveform becomes a four-stage progress indicator during setup.
                for i in 0..94 {
                    let u = i as f32 / 93.;
                    let env = |m: f32, w: f32| (-((u - m) / w).powi(2)).exp();
                    let h = 3.
                        + (env(0.14, 0.07) * 28.
                            + env(0.35, 0.10) * 15.
                            + env(0.55, 0.07) * 39.
                            + env(0.81, 0.11) * 24.)
                            * (0.32 + 0.68 * (i as f32 * 2.19).sin().abs());
                    let color = if self.step > 0
                        && self.done != Some(true)
                        && i * 4 >= (self.step - 1) * 94
                    {
                        edge
                    } else {
                        Color32::from_rgb(
                            (30. + 108. * u) as u8,
                            (90. + 25. * u) as u8,
                            (237. + 18. * u) as u8,
                        )
                    };
                    p.rect_filled(box_at(26. + 5. * i as f32, 113. - h / 2., 3., h), 2, color);
                }
                let card = box_at(26., 149., 468., 196.);
                p.rect_filled(card, 16, panel);
                p.rect_stroke(card, 16, Stroke::new(1_f32, edge), StrokeKind::Inside);
                let steps = [
                    t("Проверка окружения", "Check system requirements"),
                    t("Загрузка Vencord", "Download Vencord"),
                    t("Сборка клиента с плагином", "Build client with plugin"),
                    t("Резервная копия и установка", "Back up and install"),
                ];
                for (i, label) in steps.iter().enumerate() {
                    let y = 181. + 44. * i as f32;
                    let done = self.done == Some(true) || self.step > i + 1;
                    let active = self.step == i + 1 && !done;
                    let color = if active && self.done == Some(false) {
                        Color32::from_rgb(188, 41, 68)
                    } else if active || done {
                        ACCENT
                    } else {
                        muted
                    };
                    if i < 3 {
                        p.line_segment(
                            [pos2(57., y + 14.), pos2(57., y + 30.)],
                            Stroke::new(1.5_f32, if done { ACCENT } else { edge }),
                        );
                    }
                    p.circle_filled(pos2(57., y), 13., if done { ACCENT } else { edge });
                    if active {
                        p.circle_stroke(pos2(57., y), 13., Stroke::new(1.5_f32, color));
                    }
                    if done {
                        p.add(Shape::line(
                            vec![pos2(52., y), pos2(56., y + 4.), pos2(63., y - 4.)],
                            Stroke::new(2_f32, PAPER),
                        ));
                    } else {
                        text(57., y - 1., mid, &(i + 1).to_string(), 13., true, color);
                    }
                    text(
                        85.,
                        y - 1.,
                        left,
                        label,
                        16.,
                        active,
                        if active { color } else { fg },
                    );
                    if active && busy {
                        ui.put(box_at(451., y - 9., 18., 18.), Spinner::new().color(ACCENT));
                    }
                }
                let (line1, line2, c) = if self.waiting {
                    (
                        t(
                            "Полностью закрой Discord через трей.",
                            "Quit Discord from the system tray.",
                        ),
                        t(
                            "Установка продолжится автоматически.",
                            "Setup will continue automatically.",
                        ),
                        ACCENT,
                    )
                } else if let Some(ok) = self.done {
                    if ok {
                        (
                            t(
                                "Готово! Запусти Discord и включи музыку.",
                                "Ready! Open Discord and play music.",
                            ),
                            "",
                            ACCENT,
                        )
                    } else {
                        (
                            t(
                                "Установка не удалась. Открой журнал для подробностей.",
                                "Setup failed. Open the log for details.",
                            ),
                            "",
                            Color32::from_rgb(188, 41, 68),
                        )
                    }
                } else if busy {
                    (
                        t(
                            "Дождись завершения установки.",
                            "Keep this window open until setup completes.",
                        ),
                        "",
                        muted,
                    )
                } else {
                    (
                        t(
                            "Установка заменит Vencord и отключит его автообновление.",
                            "Setup replaces Vencord and disables its automatic updates.",
                        ),
                        t(
                            "«Обновить» скачает свежие версии плагина и Vencord.",
                            "Update downloads the latest plugin release and Vencord.",
                        ),
                        muted,
                    )
                };
                text(27., 370., left, line1, 14., false, c);
                text(27., 391., left, line2, 14., false, muted);
                if busy {
                    text(
                        28.,
                        447.,
                        left,
                        t("Установка…", "Installing…"),
                        16.,
                        true,
                        ACCENT,
                    );
                } else {
                    if btn(
                        ui,
                        "install",
                        box_at(26., 424., 182., 46.),
                        t("Установить", "Install"),
                        ACCENT,
                        PAPER,
                    ) {
                        self.start(false);
                    }
                    if btn(
                        ui,
                        "update",
                        box_at(220., 424., 158., 46.),
                        t("Обновить", "Update"),
                        edge,
                        fg,
                    ) {
                        self.start(true);
                    }
                }
                if base().join("setup.log").exists()
                    && btn(
                        ui,
                        "log",
                        box_at(390., 424., 104., 46.),
                        t("Журнал", "Log"),
                        panel,
                        muted,
                    )
                {
                    let _ = Command::new("notepad.exe")
                        .arg(base().join("setup.log"))
                        .spawn();
                }
            });
    }
}
fn setup_fonts(ctx: &Context) {
    let mut fonts = FontDefinitions::default();
    let dir = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()))
        .join("Fonts");
    let bold = FontFamily::Name("heading".into());
    fonts.families.insert(
        bold.clone(),
        fonts.families[&FontFamily::Proportional].clone(),
    );
    for (name, family) in [("segoeui", FontFamily::Proportional), ("seguisb", bold)] {
        if let Ok(bytes) = fs::read(dir.join(format!("{name}.ttf"))) {
            fonts
                .font_data
                .insert(name.into(), FontData::from_owned(bytes).into());
            fonts
                .families
                .get_mut(&family)
                .unwrap()
                .insert(0, name.into());
        }
    }
    ctx.set_fonts(fonts);
}
fn main() -> eframe::Result {
    let args: Vec<_> = std::env::args().collect();
    if args.iter().any(|a| a == "--build-only") {
        let (tx, _) = channel();
        let ok = install(tx, args.iter().any(|a| a == "--latest"), true).unwrap_or(false);
        std::process::exit(if ok { 0 } else { 1 });
    }
    let icon = image::load_from_memory(include_bytes!("../DiscordLyrics.ico"))
        .expect("Invalid embedded icon")
        .into_rgba8();
    let (width, height) = icon.dimensions();
    eframe::run_native(
        "DiscordLyrics Setup",
        eframe::NativeOptions {
            viewport: ViewportBuilder::default()
                .with_icon(IconData {
                    rgba: icon.into_raw(),
                    width,
                    height,
                })
                .with_inner_size([870., 496.])
                .with_resizable(false),
            ..Default::default()
        },
        Box::new(|cc| {
            setup_fonts(&cc.egui_ctx);
            cc.egui_ctx.set_visuals(Visuals::light());
            Ok(Box::new(App::default()))
        }),
    )
}
