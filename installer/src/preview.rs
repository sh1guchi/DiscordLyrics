use super::*;
use serde_json::Value;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionMediaProperties as Properties,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;

#[derive(Clone, Debug, PartialEq, Eq)]
struct Song {
    title: String,
    artist: String,
    album: String,
    len: i64,
    player: &'static str,
}
struct Track {
    song: Song,
    pos: i64,
    sampled: Instant,
    playing: bool,
}
impl Track {
    fn elapsed(&self) -> i64 {
        let ms = self.pos
            + if self.playing {
                self.sampled.elapsed().as_millis() as i64
            } else {
                0
            };
        ms.clamp(
            0,
            if self.song.len > 0 {
                self.song.len
            } else {
                i64::MAX
            },
        )
    }
}

fn cover(p: &Properties) -> Option<ColorImage> {
    let stream = p.Thumbnail().ok()?.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > 5_000_000 {
        return None;
    }
    let input = stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    let count = reader.LoadAsync(size as u32).ok()?.get().ok()?;
    let mut bytes = vec![0; count as usize];
    reader.ReadBytes(&mut bytes).ok()?;
    let mut img = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    img.limits(limits);
    let rgba = img
        .decode()
        .ok()?
        .resize_to_fill(160, 160, image::imageops::FilterType::Triangle)
        .into_rgba8();
    Some(ColorImage::from_rgba_unmultiplied([160, 160], &rgba))
}
fn sample(
    s: Session,
    player: &'static str,
    playing: bool,
) -> windows::core::Result<(Track, Properties)> {
    let p = s.TryGetMediaPropertiesAsync()?.get()?;
    let t = s.GetTimelineProperties()?;
    let sampled = Instant::now();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64;
    let updated = t.LastUpdatedTime()?.UniversalTime / 10000 - 11644473600000;
    let age = if playing && updated > 0 {
        (now - updated).max(0)
    } else {
        0
    };
    let song = Song {
        title: p.Title()?.to_string(),
        artist: p.Artist()?.to_string(),
        album: p.AlbumTitle()?.to_string(),
        len: t.EndTime()?.Duration / 10000,
        player,
    };
    Ok((
        Track {
            song,
            pos: t.Position()?.Duration / 10000 + age,
            sampled,
            playing,
        },
        p,
    ))
}
fn read(mode: &str) -> windows::core::Result<Option<(Track, Properties)>> {
    let m = Manager::RequestAsync()?.get()?;
    let sessions = m.GetSessions()?;
    let active = m
        .GetCurrentSession()
        .and_then(|s| s.SourceAppUserModelId())
        .ok();
    let mut best = None;
    let mut rank = 0;
    for i in 0..sessions.Size()? {
        let s = sessions.GetAt(i)?;
        let Ok(id) = s.SourceAppUserModelId() else {
            continue;
        };
        let name = id.to_string().to_lowercase();
        let app = name
            .rsplit(['!', '/', '\\'])
            .next()
            .unwrap_or("")
            .trim_end_matches(".exe");
        let player = match app {
            "rustify" => "Rustify",
            "spotify" => "Spotify",
            _ if name.starts_with("spotifyab.spotifymusic_") => "Spotify",
            _ => continue,
        };
        if mode != "auto" && mode != player {
            continue;
        }
        let Ok(state) = s.GetPlaybackInfo().and_then(|p| p.PlaybackStatus()) else {
            continue;
        };
        if state != Status::Playing && state != Status::Paused {
            continue;
        }
        let playing = state == Status::Playing;
        let score = 1
            + 8 * playing as i32
            + 4 * (active.as_ref() == Some(&id)) as i32
            + 2 * (player == "Rustify") as i32;
        if score > rank
            && let Ok(pair) = sample(s, player, playing)
            && !pair.0.song.title.trim().is_empty()
        {
            best = Some(pair);
            rank = score;
        }
    }
    Ok(best)
}
pub type Lines = Vec<(i64, String)>;
pub fn parse(lrc: &str) -> Lines {
    let mut out = vec![];
    for row in lrc.lines() {
        let mut rest = row.trim();
        let mut times = vec![];
        while let Some((stamp, tail)) = rest.strip_prefix('[').and_then(|v| v.split_once(']')) {
            if let Some((m, s)) = stamp.split_once(':') {
                if let (Ok(m), Ok(s)) = (m.parse::<u32>(), s.parse::<f64>()) {
                    if (0.0..60.).contains(&s) {
                        times.push(m as i64 * 60000 + (s * 1000.).round() as i64)
                    }
                }
            }
            rest = tail;
        }
        for time in times {
            out.push((time, rest.trim().to_owned()))
        }
    }
    out.sort_by_key(|v| v.0);
    out
}
fn request(base: &str, pairs: &[(&str, &str)]) -> Result<Value, String> {
    let url = url::Url::parse_with_params(base, pairs).unwrap();
    ureq::get(url.as_str())
        .header(
            "User-Agent",
            concat!(
                "DiscordLyrics/",
                env!("CARGO_PKG_VERSION"),
                " (github.com/sh1guchi/DiscordLyrics)"
            ),
        )
        .config()
        .timeout_global(Some(Duration::from_secs(8)))
        .build()
        .call()
        .map_err(|e| e.to_string())?
        .body_mut()
        .with_config()
        .limit(2_000_000)
        .read_to_string()
        .map_err(|e| e.to_string())
        .and_then(|s| serde_json::from_str(&s).map_err(|e| e.to_string()))
}
fn lyrics(t: &Song) -> Result<Lines, String> {
    let duration = (t.len as f64 / 1000.).round().to_string();
    let artist = t.artist.split([',', ';']).next().unwrap_or("").trim();
    if artist.is_empty() {
        return Ok(vec![]);
    }
    let exact = request(
        "https://lrclib.net/api/get",
        &[
            ("track_name", &t.title),
            ("artist_name", &t.artist),
            ("album_name", &t.album),
            ("duration", &duration),
        ],
    );
    let extract = |v: &Value| {
        let delta = (v["duration"].as_f64().unwrap_or_default() * 1000. - t.len as f64).abs();
        if t.len > 0 && delta > 3000. {
            return vec![];
        }
        parse(v["syncedLyrics"].as_str().unwrap_or_default())
    };
    if let Ok(v) = exact {
        let lines = extract(&v);
        if !lines.is_empty() {
            return Ok(lines);
        }
    }
    let results = request(
        "https://lrclib.net/api/search",
        &[("track_name", &t.title), ("artist_name", artist)],
    )?;
    Ok(results
        .as_array()
        .into_iter()
        .flatten()
        .filter(|v| v["trackName"].as_str().unwrap_or("").to_lowercase() == t.title.to_lowercase())
        .map(extract)
        .find(|l| !l.is_empty())
        .unwrap_or_default())
}
#[test]
fn timestamps() {
    assert_eq!(
        parse("[ar:test]\n[00:04][00:01.25] Hi\n[00:02.001]"),
        vec![(1250, "Hi".into()), (2001, "".into()), (4000, "Hi".into())]
    )
}

enum Update {
    Media(Option<Track>),
    Cover(Song, ColorImage),
    Lyrics(Song, Result<Lines, String>),
    Error,
}

pub struct Preview {
    rx: Receiver<Update>,
    track: Option<Track>,
    art: Option<TextureHandle>,
    cfg: Value,
    lines: Option<Result<Lines, String>>,
    error: bool,
    ready: bool,
}
impl Default for Preview {
    fn default() -> Self {
        let cfg = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .and_then(|d| fs::read(d.join("Vencord/settings/settings.json")).ok())
            .and_then(|data| serde_json::from_slice::<Value>(&data).ok())
            .map(|v| v["plugins"]["DiscordLyrics"].clone())
            .unwrap_or_default();
        let mode = cfg["player"].as_str().unwrap_or("auto").to_owned();
        let (tx, rx) = channel();
        let (lookup, queries) = channel::<Song>();
        let reply = tx.clone();
        thread::spawn(move || {
            while let Ok(song) = queries.recv() {
                let newest = queries.try_iter().last().unwrap_or(song);
                let result = lyrics(&newest);
                if reply.send(Update::Lyrics(newest, result)).is_err() {
                    break;
                }
            }
        });
        thread::spawn(move || {
            let mut last = None;
            let mut failures = 0;
            let mut has_cover = false;
            let mut requested = false;
            let mut attempts = 0;
            loop {
                match read(&mode) {
                    Ok(Some((track, p))) => {
                        failures = 0;
                        let playing = track.playing;
                        let song = track.song.clone();
                        if tx.send(Update::Media(Some(track))).is_err() {
                            break;
                        }
                        if last.as_ref() != Some(&song) {
                            last = Some(song.clone());
                            has_cover = false;
                            attempts = 0;
                            requested = false;
                        }
                        if playing && !requested {
                            requested = lookup.send(song.clone()).is_ok();
                        }
                        if !has_cover && attempts < 6 {
                            attempts += 1;
                            if let Some(img) = cover(&p) {
                                has_cover = true;
                                if tx.send(Update::Cover(song, img)).is_err() {
                                    break;
                                }
                            }
                        }
                    }
                    v => {
                        failures += 1;
                        if failures >= 2 {
                            last = None;
                            if tx
                                .send(if v.is_err() {
                                    Update::Error
                                } else {
                                    Update::Media(None)
                                })
                                .is_err()
                            {
                                break;
                            }
                        }
                    }
                }
                thread::sleep(Duration::from_millis(500));
            }
        });
        Self {
            rx,
            track: None,
            art: None,
            cfg,
            lines: None,
            error: false,
            ready: false,
        }
    }
}
fn clock(ms: i64) -> String {
    format!("{:02}:{:02}", ms / 60000, ms / 1000 % 60)
}
fn current(lines: &Lines, ms: i64) -> &str {
    let index = lines.partition_point(|(start, _)| *start <= ms);
    index
        .checked_sub(1)
        .map(|i| lines[i].1.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("…")
}
#[test]
fn preview_timing() {
    let l = parse("[00:01.00]A\n[00:02.30]B\n[00:03.00]");
    assert_eq!(current(&l, 999), "…");
    assert_eq!(current(&l, 2300), "B");
    assert_eq!(current(&l, 1500), "A");
    assert_eq!(current(&l, 3000), "…");
    assert_eq!(clock(125000), "02:05");
}
impl Preview {
    fn sync(&mut self, ctx: &Context) {
        for update in self.rx.try_iter() {
            self.ready = true;
            match update {
                Update::Media(track) => {
                    if self.track.as_ref().map(|t| &t.song) != track.as_ref().map(|t| &t.song) {
                        self.lines = None;
                        self.art = None;
                    }
                    self.track = track;
                    self.error = false;
                }
                Update::Error => {
                    self.error = true;
                    self.track = None;
                    self.art = None;
                    self.lines = None;
                }
                Update::Cover(song, img) if self.track.as_ref().is_some_and(|t| t.song == song) => {
                    self.art = Some(ctx.load_texture("art", img, TextureOptions::LINEAR));
                }
                Update::Lyrics(song, lines)
                    if self.track.as_ref().is_some_and(|t| t.song == song) =>
                {
                    self.lines = Some(lines);
                }
                _ => {}
            }
        }
        ctx.request_repaint_after(Duration::from_millis(180));
    }
    fn value<'a>(&'a self, key: &str, fallback: &'a str) -> &'a str {
        self.cfg[key]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or(fallback)
    }
    fn enabled(&self, key: &str) -> bool {
        self.cfg[key].as_bool().unwrap_or(true)
    }
    fn status(&self, en: bool) -> String {
        let t = |a: &'static str, b: &'static str| if en { b } else { a };
        let Some(track) = &self.track else {
            return if self.error {
                t("Медиасессия недоступна", "Media session unavailable")
            } else if !self.ready {
                t("Ищу плеер…", "Looking for a player…")
            } else {
                t(
                    "Включи музыку в Rustify или Spotify",
                    "Play music in Rustify or Spotify",
                )
            }
            .into();
        };
        if !track.playing {
            return t(
                "Сними с паузы для предпросмотра",
                "Resume playback to preview",
            )
            .into();
        }
        match &self.lines {
            None => self.value("loadingText", "loading lyrics...").into(),
            Some(Err(_)) => t("LRCLIB недоступен", "LRCLIB unavailable").into(),
            Some(Ok(lines)) if lines.is_empty() => {
                self.value("noLyricsText", "no synced lyrics").into()
            }
            Some(Ok(lines)) => {
                let line = current(
                    lines,
                    track
                        .elapsed()
                        .saturating_add(self.cfg["lyricOffsetMs"].as_i64().unwrap_or(0)),
                );
                let body = self
                    .value("template", "{lyrics}")
                    .replace("{title}", &track.song.title)
                    .replace("{artist}", &track.song.artist)
                    .replace("{lyrics}", line);
                format!("{} {}", self.value("emoji", ""), body)
                    .trim()
                    .chars()
                    .take(128)
                    .collect()
            }
        }
    }

    pub fn draw(&mut self, ui: &mut Ui, en: bool) {
        self.sync(ui.ctx());
        let p = ui.painter();
        let rgb = Color32::from_rgb;
        let ink = rgb(23, 32, 55);
        let muted = rgb(75, 91, 127);
        let t = |a: &'static str, b: &'static str| if en { b } else { a };
        let rect = |x, y, w, h| Rect::from_min_size(pos2(x, y), vec2(w, h));
        let label = |x, y, w, h, s: &str, size, bold, center| {
            let font = FontId::new(
                size,
                if bold {
                    FontFamily::Name("heading".into())
                } else {
                    FontFamily::Proportional
                },
            );
            let mut job =
                text::LayoutJob::simple(s.to_owned(), font, if bold { ink } else { muted }, w);
            job.wrap.max_rows = if h > 28. { 2 } else { 1 };
            job.wrap.break_anywhere = job.wrap.max_rows == 1;
            let galley = p.layout_job(job);
            let start = if center {
                x + (w - galley.size().x) / 2.
            } else {
                x
            };
            p.galley(pos2(start, y + (h - galley.size().y) / 2.), galley, ink);
        };
        label(
            521.,
            24.,
            213.,
            30.,
            t("Предпросмотр Discord", "Discord preview"),
            17.,
            true,
            false,
        );
        let source = self.track.as_ref().map(|t| t.song.player).unwrap_or("—");
        p.rect_filled(rect(763., 26., 80., 26.), 12, rgb(220, 231, 255));
        label(763., 26., 80., 26., source, 13., true, true);
        let paper = rgb(227, 235, 255);
        p.rect_filled(rect(520., 68., 324., 402.), 17, paper);
        p.rect_filled(
            rect(520., 68., 324., 94.),
            CornerRadius {
                nw: 17,
                ne: 17,
                sw: 0,
                se: 0,
            },
            rgb(35, 97, 240),
        );
        // A small illustrated sky, independent of the user's Discord account.
        for i in 0..60 {
            let f = i as f32 / 60.;
            p.rect_filled(
                rect(520., 102. + i as f32, 324., 1.),
                0,
                rgb(
                    (35. + 95. * f) as u8,
                    (97. + 91. * f) as u8,
                    (240. + 15. * f) as u8,
                ),
            );
        }
        let sky = p.with_clip_rect(rect(520., 70., 324., 92.));
        for (x, y, r) in [
            (524., 145., 32.),
            (552., 151., 27.),
            (583., 160., 25.),
            (731., 155., 22.),
            (761., 146., 34.),
            (797., 131., 34.),
            (833., 116., 37.),
        ] {
            sky.circle_filled(pos2(x, y), r, rgb(222, 238, 255));
            sky.circle_filled(pos2(x + 3., y + 8.), r, rgb(246, 250, 255));
        }
        for (x, y) in [(553., 95.), (639., 110.), (730., 88.), (702., 102.)] {
            p.line_segment(
                [pos2(x - 3., y), pos2(x + 3., y)],
                Stroke::new(1_f32, Color32::WHITE),
            );
            p.line_segment(
                [pos2(x, y - 3.), pos2(x, y + 3.)],
                Stroke::new(1_f32, Color32::WHITE),
            );
        }
        p.circle_filled(pos2(576., 159.), 39., paper);
        p.circle_filled(pos2(576., 159.), 34., ACCENT);
        for (i, h) in [12., 24., 34., 20., 12.].into_iter().enumerate() {
            p.rect_filled(
                rect(558. + 8. * i as f32, 159. - h / 2., 5., h),
                2,
                Color32::WHITE,
            );
        }
        p.circle_filled(pos2(600., 182.), 11., paper);
        p.circle_filled(
            pos2(600., 182.),
            8.,
            if self.track.as_ref().is_some_and(|t| t.playing) {
                rgb(37, 172, 137)
            } else {
                rgb(134, 148, 175)
            },
        );
        p.rect_filled(rect(624., 133., 202., 58.), 15, rgb(204, 214, 238));
        p.rect_filled(rect(624., 130., 202., 58.), 15, rgb(248, 248, 255));
        p.circle_filled(pos2(620., 143.), 4., Color32::WHITE);
        label(635., 134., 180., 50., &self.status(en), 14., true, false);
        label(
            540.,
            201.,
            278.,
            26.,
            t("Твой профиль", "Your profile"),
            19.,
            true,
            false,
        );
        let card = rect(537., 237., 290., 217.);
        p.rect_filled(card, 12, rgb(236, 242, 255));
        p.rect_stroke(
            card,
            12,
            Stroke::new(1_f32, rgb(205, 216, 240)),
            StrokeKind::Inside,
        );
        let Some(track) = &self.track else {
            label(
                554.,
                311.,
                256.,
                47.,
                t(
                    "Для предпросмотра включи трек. Установить можно и без музыки.",
                    "Play a track to see the preview. Music is optional for setup.",
                ),
                15.,
                false,
                true,
            );
            return;
        };
        if !self.enabled("enableRpc") || (!track.playing && !self.enabled("rpcShowWhenPaused")) {
            label(
                554.,
                311.,
                256.,
                47.,
                t(
                    "Карточка скрыта в настройках",
                    "Activity hidden in settings",
                ),
                15.,
                false,
                true,
            );
            return;
        }
        let song = &track.song;
        label(
            550.,
            244.,
            260.,
            22.,
            &format!(
                "{} {}",
                t("Слушает", "Listening to"),
                self.value("rpcName", "Spotify")
            ),
            13.,
            true,
            false,
        );
        let thumb = rect(550., 273., 65., 65.);
        if self.enabled("rpcShowAlbumArt")
            && let Some(tex) = &self.art
        {
            Image::new(tex).corner_radius(9).paint_at(ui, thumb);
        } else {
            p.rect_filled(thumb, 9, rgb(208, 221, 255));
            label(550., 289., 65., 26., "♫", 21., true, true);
        }
        label(626., 270., 186., 22., &song.title, 15., true, false);
        label(626., 293., 186., 20., &song.artist, 13., false, false);
        label(626., 314., 186., 20., &song.album, 13., false, false);
        let pos = track.elapsed();
        label(550., 341., 47., 21., &clock(pos), 12., false, false);
        label(772., 341., 45., 21., &clock(song.len), 12., false, true);
        p.rect_filled(rect(596., 350., 170., 4.), 2, rgb(206, 216, 238));
        let pct = (pos as f32 / song.len.max(1) as f32).clamp(0., 1.);
        if song.len > 0 {
            p.rect_filled(rect(596., 350., 170. * pct, 4.), 2, ink);
        }
        let mut y = 370.;
        for (flag, key, default) in [
            ("rpcListenButton", "listenLabel", "Listen on Spotify"),
            ("rpcShowPluginButton", "projectLabel", "Using DiscordLyrics"),
        ] {
            if self.enabled(flag) {
                p.rect_filled(rect(550., y, 264., 33.), 8, Color32::WHITE);
                label(
                    558.,
                    y,
                    248.,
                    33.,
                    self.value(key, default),
                    14.,
                    true,
                    true,
                );
                y += 40.;
            }
        }
    }
}

#[test]
fn preview_guides_idle_and_paused_users() {
    let (_, rx) = channel();
    let mut view = Preview {
        rx,
        track: None,
        art: None,
        cfg: Value::Null,
        lines: None,
        error: false,
        ready: true,
    };
    assert!(view.status(false).contains("Включи музыку"));
    assert!(view.status(true).contains("Play music"));
    view.track = Some(Track {
        song: Song {
            title: "Test".into(),
            artist: String::new(),
            album: String::new(),
            len: 10000,
            player: "Rustify",
        },
        pos: 500,
        sampled: Instant::now(),
        playing: false,
    });
    assert!(view.status(false).contains("паузы"));
    assert!(view.status(true).contains("Resume"));
    view.track.as_mut().unwrap().playing = true;
    view.lines = Some(Ok(parse("[00:00]Test line")));
    assert_eq!(view.status(false), "Test line");
}
