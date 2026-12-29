# DiscordLyrics

Строка песни из **Spotify** или [Rustify](https://github.com/Davidonchik/rustify) в личном статусе Discord. В карточке «Слушает Spotify» видны обложка, исполнитель и прогресс трека. Основной клиент — Vencord. Проект развивается независимо от исходного репозитория.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/DiscordLyrics-listen-en.png">
    <img src="assets/DiscordLyrics-listen-en.gif" width="306" alt="В личном статусе Discord меняются строки песни, а в карточке Spotify движется полоса воспроизведения">
  </picture>
</p>

## Скачать

| Платформа | Файл | Источник воспроизведения |
| --- | --- | --- |
| Windows 10/11 x64 | [Установщик](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyricsSetup.exe) | Rustify и Spotify через медиасессии Windows |
| Linux · тестовая версия | [Архив](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyrics-Linux-macOS.tar.gz) | MPRIS через playerctl |
| macOS · тестовая версия | [Архив](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyrics-Linux-macOS.tar.gz) | Системный плеер через media-control |
| Chromium · тестовая версия | [Расширение](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyrics-Chromium.zip) | Spotify Controls в Discord |
| Firefox · тестовая версия | [Расширение](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyrics-Firefox.zip) | Spotify Controls в Discord |
| Браузер со скриптами | [Userscript](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyrics.user.js) | Spotify Controls в Discord |
| BetterDiscord · эксперимент | [Плагин](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/SpotifyLyricsStatus.plugin.js) | Текст в статусе через Spotify Connect, в том числе для Rustify |

[Проверка на Linux и macOS](TESTING.md) · [Инструкции для браузера](#браузер) · [Все релизы](https://github.com/sh1guchi/DiscordLyrics/releases)

## Windows

**[Скачать DiscordLyricsSetup.exe](https://github.com/sh1guchi/DiscordLyrics/releases/latest/download/DiscordLyricsSetup.exe)** · [Все релизы](https://github.com/sh1guchi/DiscordLyrics/releases)

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/DiscordLyrics-setup.jpg">
    <img src="assets/DiscordLyrics-setup.gif" width="872" alt="В предпросмотре установщика DiscordLyrics меняются строки статуса и движется индикатор воспроизведения трека из Rustify">
  </picture>
</p>

Чтобы увидеть пример профиля Discord, включи трек в Rustify или Spotify. Установщик берёт обложку и позицию из Windows, а для поиска текста отправляет LRCLIB название трека, исполнителя, альбом и длительность. Предпросмотр работает без запуска Discord и не меняет статус. Установить плагин можно и без музыки.

1. Запусти установщик и нажми **Установить**. Внутри находится версия плагина из этого релиза.
2. Когда установщик попросит, закрой Discord через значок в трее. Дождись сообщения «Готово».
3. Открой Discord и включи музыку. Плагин включится автоматически.

Чтобы перейти на свежую версию, нажми **Обновить** в том же установщике. Он возьмёт последний опубликованный релиз плагина с GitHub и актуальную версию Vencord. В фоне ничего не обновляется. Переключатель EN/RU есть и в установщике, и в настройках.

Вариант без EXE — [скачай ZIP](https://github.com/sh1guchi/DiscordLyrics/archive/refs/heads/main.zip), распакуй, закрой Discord и запусти **Install.cmd**.

Установщик скачивает текущие исходники Vencord и собирает клиент локально. При необходимости скачивает переносимый Node.js 24 и проверяет SHA-256. Для первой установки используется официальный Vencord Installer. Понадобятся интернет, Windows PowerShell 5.1 и tar.exe.

**Если уже стоит другой мод или своя сборка с плагинами**, используй [ручную сборку](#ручная-сборка). Автоматическая установка заменяет стандартную сборку Vencord, сохраняет резервную копию в `%LOCALAPPDATA%\DiscordLyrics\backup-*` и отключает автообновление Vencord, чтобы не потерять плагин.

## Linux и macOS

Скачай архив из таблицы, включи музыку и выполни в каталоге загрузок

```sh
tar -xzf DiscordLyrics-Linux-macOS.tar.gz
cd DiscordLyrics
sh install-unix.sh --check
```

На Linux установи [playerctl](https://github.com/altdesktop/playerctl), на macOS — [media-control](https://github.com/ungive/media-control). Закрой Discord Stable и запусти `sh install-unix.sh` без sudo. Включи DiscordLyrics в настройках Vencord и перезапусти Discord. Подробности и откат описаны в [инструкции тестировщика](TESTING.md).

Скрипт заменяет стандартную сборку Vencord и сохраняет резервную копию. При обновлении распакуй свежий архив в пустой каталог и повтори установку. Для своей сборки используй раздел «Ручная сборка». В режиме «Авто» при отсутствии локального плеера доступен Spotify Connect. Клиенты под Linux и macOS пока не проверены на реальных системах.

## Браузер

Сборки содержат Vencord с плагином. Отключи другие экземпляры Vencord в этом браузере и выбери один вариант.

- Chrome, Edge, Brave или Vivaldi — распакуй ZIP, открой страницу расширений, включи режим разработчика и загрузи папку с manifest.json как распакованное расширение.
- Firefox — открой `about:debugging#/runtime/this-firefox`, выбери временную загрузку дополнения и укажи manifest.json из распакованного архива. После перезапуска потребуется загрузить его снова.
- Userscript — импортируй файл в Tampermonkey. При ограничениях браузера попробуй расширение.

Открой Discord Web, подключи Spotify в разделе «Интеграции» и проверь, что Spotify Controls видит трек и позицию. Включи DiscordLyrics в Plugins и перезагрузи вкладку. Для Rustify включи Spotify Connect. Источник доступен только при передаче трека в Discord. Прямого доступа к системному плееру, настольному прокси и резервному поиску lyrics.ovh в браузере нет. Видимость Rich Presence и точность в фоновых вкладках зависят от клиента. Используй один клиент для обновления статуса.

## Выбор плеера на компьютере

Открой **Настройки → Vencord → Plugins → DiscordLyrics → Текст → Плеер**.

| Режим | Как выбирается трек |
| --- | --- |
| **Авто** (по умолчанию) | Играющий плеер имеет приоритет над приостановленным. На Windows, если оба показывают воспроизведение, приоритет получает плеер со звуком на устройстве вывода по умолчанию. Если определить его не удалось, используется активная медиасессия Windows. Если Windows выбрала другое приложение, остаётся предыдущий плеер, а при первом запуске — Rustify. |
| **Только Rustify** | Плагин игнорирует воспроизведение Spotify. |
| **Только Spotify** | Плагин игнорирует воспроизведение Rustify. Поддерживаются настольный клиент Spotify и версия из Microsoft Store. |

Режим можно менять без перезапуска Discord. В браузере выбор плеера скрыт.

## Как это работает

- **Spotify или Rustify** передаёт название, исполнителя, паузу и позицию через медиасессию ОС или Spotify Connect.
- **LRCLIB** получает данные трека для поиска текста. Если нет таймкодов, можно включить приблизительную синхронизацию.
- **Spotify Controls** даёт обложку и прямую ссылку при совпадении трека. Если данных нет, настольный плагин ищет обложку в iTunes, а кнопка «Listen on Spotify» открывает поиск. Для прямых ссылок подключи Spotify к Discord. Если используешь Rustify, включи в нём Spotify Connect.
- **Using DiscordLyrics** ведёт на [этот репозиторий](https://github.com/sh1guchi/DiscordLyrics). Обе кнопки отключаются независимо. В собственном профиле Discord может скрывать кнопки.

Открой **Настройки → Vencord → Plugins → DiscordLyrics**. Здесь можно менять сдвиг текста, стиль, длину строки, поведение на паузе, обложку и кнопки. Сдвиг `lyricOffsetMs` по умолчанию равен 0. Значение −250 задержит строки на четверть секунды, а 250 покажет их раньше. Таймер карточки при этом не меняется. Для недоступных в Unicode кириллических начертаний используются подчёркивания, интервалы и декоративные символы. В списке стилей есть русские примеры.

## Настройки и предпросмотр

Вверху панели — локальный предпросмотр текущего статуса и активности. Внешний вид в другом клиенте может отличаться. Настройки применяются сразу, текстовые поля сохраняются при потере фокуса.

- **Текст** — префикс с эмодзи, шаблон с полями `{lyrics}`, `{title}`, `{artist}`, случайный стиль при смене песни и символы ♫ ♪ ♬ в проигрышах. Например, `{artist} · {lyrics}`. Случайный стиль и анимация изначально выключены.
- **Карточка** — отдельные подписи и HTTPS-ссылки двух кнопок. Оставь адрес пустым для автоматической ссылки на Spotify или GitHub.
- **Данные** — локальный кеш, резервные источники, импорт и экспорт JSON. Параметры прокси, личный статус, тексты и кеш в экспорт не входят. Ссылки кнопок попадают в JSON, проверь их перед отправкой другим людям.

### Источники текста

Сначала проверяется импортированный LRC для трека, затем кеш и LRCLIB. Чтобы загрузить свой файл, включи трек и нажми **Данные → Загрузить LRC**. Убрать привязку можно кнопкой **Убрать LRC**. Локальные файлы хранятся отдельно от кеша. Пример строки Enhanced LRC с таймкодами слов — `[00:02.00]<00:02.00>Раз <00:02.80>два`. В обычном LRC показывается целая строка. Обновления личного статуса ограничены одним изменением в секунду, поэтому быстрые слова могут появляться группами.

Если включена приблизительная синхронизация, при отсутствии синхронного текста используются обычные строки LRCLIB и затем, при разрешённом резервном поиске, lyrics.ovh. При этом сервис получает исполнителя и название. Кеш в IndexedDB хранит до 200 записей. Через 30 дней записи не используются. Кнопка **Очистить кеш** удаляет их. Изображение в предпросмотре может читаться из кеша, для самой карточки Discord требуется доступный сетевой адрес.

### Личный статус

По умолчанию плагин сохраняет предыдущий статус с эмодзи и сроком действия. Он возвращается после остановки, отключения плагина или истечения таймера паузы. Просроченный статус не возвращается. Если сменить статус вручную, плагин уступает управление. При аварийном завершении Discord немедленное восстановление не гарантировано. Временный статус имеет срок действия 15 минут.

Модификации клиента и автоматическое обновление статуса могут повлечь ограничения аккаунта. [Правила Discord об автоматизации](https://support.discord.com/hc/en-us/articles/115002192352-Automated-User-Accounts-Self-Bots).

## Ручная сборка

Скопируй `vencord-userplugin/spotifyLyricsStatus` целиком в `src/userplugins` своего [Vencord](https://github.com/Vendicated/Vencord). Используй версию pnpm из package.json.

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm inject
```

Перезапусти Discord и включи DiscordLyrics. При обновлении уже подключённой сборки повторять inject не нужно.

Сборка без установки — `.\install.ps1 -BuildOnly`. Тесты на Node.js 24+ — `node --test tests/*.test.mjs`.

Сборка установщика на Windows — `cargo build --release --locked --manifest-path installer/Cargo.toml`. Проверка встроенного плагина без установки — `DiscordLyricsSetup.exe --build-only`. Журнал находится в `%LOCALAPPDATA%\DiscordLyrics\setup.log`.

Для Linux и macOS в релизе использована команда `pnpm build --standalone --disable-updater`, для браузера — `pnpm buildWeb --standalone --disable-updater`. [Версия Vencord](https://github.com/Vendicated/Vencord/tree/39263b01c71bc93d0c31dab5df4d28dfc99f29aa) и исходники сборки приложены к релизу. При сборке из архива без Git задай переменные окружения `VENCORD_HASH=39263b0` и `VENCORD_REMOTE=Vendicated/Vencord`. Чтобы упаковать браузерные файлы с отдельными именем, ID и иконкой, запусти из каталога DiscordLyrics `node package-web.mjs ../Vencord ./release` после сборки Vencord.

## BetterDiscord

Скачай `SpotifyLyricsStatus.plugin.js` из таблицы, положи в каталог Plugins BetterDiscord и включи DiscordLyrics. В Windows также доступна команда `.\install.ps1 -Target BetterDiscord`. Устанавливай отдельно от Vencord. Локальный Rustify требует доступа BetterDiscord к Node.js и PowerShell. В стандартном BetterDiscord 1.14.5 для Rustify включи Spotify Connect и привяжи Spotify к Discord. Проверь, что Discord видит текущий трек. Эта версия меняет личный статус без восстановления предыдущего текста. Карточка, дополнительные настройки и предпросмотр пока доступны только в Vencord. Проверен код выбора трека, работа в самом BetterDiscord ещё требует тестирования.

## Авторы и лицензия

Проект основан на коде [MallyDev2/DiscordLyrics](https://github.com/MallyDev2/DiscordLyrics). [Vencord](https://github.com/Vendicated/Vencord) разрабатывают Vendicated и участники проекта. Сборки DiscordLyrics выпускаются независимо. [История изменений](CHANGES.md) · [GPL-3.0](LICENSE)
