# DiscordLyrics

Строка песни из **Spotify** или [Rustify](https://github.com/Davidonchik/rustify) в личном статусе Discord. В карточке «Слушает Spotify» видны обложка, исполнитель и прогресс трека. Для Windows 10/11 и настольного Discord Stable.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/DiscordLyrics-listen-en.png">
    <img src="assets/DiscordLyrics-listen-en.gif" width="306" alt="В личном статусе Discord меняются строки песни, а в карточке Spotify движется полоса воспроизведения">
  </picture>
</p>

## Установка и обновление

1. **[Скачай ZIP](https://github.com/sh1guchi/DiscordLyrics/archive/refs/heads/main.zip)** и распакуй его.
2. Полностью закрой Discord через значок в трее.
3. Запусти **Install.cmd** и дождись **Ready!**. Открой Discord и включи музыку в Spotify или Rustify.

Для обновления повтори эти шаги со свежим архивом. Плагин включается автоматически. Отдельный DiscordLyrics.exe, ключи API и ручная установка Git или pnpm не нужны.

Установщик скачивает текущие исходники Vencord и собирает клиент локально. При необходимости скачивает переносимый Node.js 24 и проверяет SHA-256. Для первой установки используется официальный Vencord Installer. Понадобятся интернет, Windows PowerShell 5.1 и tar.exe.

**Если уже стоит другой мод или своя сборка с плагинами**, используй [ручную сборку](#ручная-сборка). Автоматическая установка заменяет стандартную сборку Vencord, сохраняет резервную копию в `%LOCALAPPDATA%\DiscordLyrics\backup-*` и отключает автообновление Vencord, чтобы не потерять плагин.

## Выбор плеера

Открой **Настройки → Vencord → Plugins → DiscordLyrics → player**.

| Режим | Как выбирается трек |
| --- | --- |
| **Авто** (по умолчанию) | Играющий плеер имеет приоритет над приостановленным. Если оба показывают воспроизведение, приоритет получает плеер со звуком на устройстве вывода по умолчанию. Если определить его не удалось, используется активная медиасессия Windows. Если Windows выбрала другое приложение, остаётся предыдущий плеер, а при первом запуске — Rustify. |
| **Только Rustify** | Плагин игнорирует воспроизведение Spotify. |
| **Только Spotify** | Плагин игнорирует воспроизведение Rustify. Поддерживаются настольный клиент Spotify и версия из Microsoft Store. |

Режим можно менять без перезапуска Discord. Веб-плеер в браузере не используется как источник.

## Как это работает

- **Spotify или Rustify** передаёт название, исполнителя, паузу и позицию через медиасессию Windows.
- **LRCLIB** получает данные трека для поиска текста. Если нет таймкодов, можно включить приблизительную синхронизацию.
- **Spotify Controls** даёт обложку и прямую ссылку при совпадении трека. Если данных нет, плагин ищет обложку в iTunes, а кнопка «Listen on Spotify» открывает поиск. Для прямых ссылок подключи Spotify к Discord. Если используешь Rustify, включи в нём Spotify Connect.
- **Using DiscordLyrics** ведёт на [этот репозиторий](https://github.com/sh1guchi/DiscordLyrics). Обе кнопки отключаются независимо. В собственном профиле Discord может скрывать кнопки.

Открой **Настройки → Vencord → Plugins → DiscordLyrics**. Здесь можно менять сдвиг текста, стиль, длину строки, поведение на паузе, обложку и кнопки. Сдвиг `lyricOffsetMs` по умолчанию равен 0. Значение −250 задержит строки на четверть секунды, а 250 покажет их раньше. Таймер карточки при этом не меняется. Для недоступных в Unicode кириллических начертаний используются подчёркивания, интервалы и декоративные символы. В списке стилей есть русские примеры.

Плагин перезаписывает личный статус и очищает его при остановке. Сохрани важный текст заранее. Модификации клиента и автоматическое обновление статуса могут повлечь ограничения аккаунта. [Правила Discord об автоматизации](https://support.discord.com/hc/en-us/articles/115002192352-Automated-User-Accounts-Self-Bots).

## Ручная сборка

Скопируй `vencord-userplugin/spotifyLyricsStatus` целиком в `src/userplugins` своего [Vencord](https://github.com/Vendicated/Vencord). Используй версию pnpm из package.json.

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm inject
```

Перезапусти Discord и включи DiscordLyrics. При обновлении уже подключённой сборки повторять inject не нужно.

Сборка без установки — `.\install.ps1 -BuildOnly`. Тесты на Node.js 24+ — `node --test tests/plugin.test.mjs`.

Для BetterDiscord сохранён отдельный `SpotifyLyricsStatus.plugin.js` с прежним источником Spotify. Он устанавливается через `.\install.ps1 -Target BetterDiscord`. Автовыбор двух плееров доступен в версии для Vencord.

Форк [MallyDev2/DiscordLyrics](https://github.com/MallyDev2/DiscordLyrics). [История изменений](CHANGES.md) · [Лицензия](LICENSE)
