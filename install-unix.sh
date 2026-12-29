#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
umask 077
cd "$(dirname "$0")"
case "$(uname -s)" in
    Linux)
        platform=linux
        target="${XDG_CONFIG_HOME:-$HOME/.config}/Vencord"
        helper=playerctl
        digest=0f0946f167c67753431aed0436d7935bab3f76a2e5d8ccfe50deb208f9d85409
        ;;
    Darwin)
        platform=darwin
        target="$HOME/Library/Application Support/Vencord"
        helper=media-control
        PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
        digest=63b5303d7638cc6c4ef752a28cca0de4fd1bd5bdffbd58a8032c7d941cacedf7
        ;;
    *) echo "Use DiscordLyricsSetup.exe on Windows." >&2; exit 1 ;;
esac
mode=${1:---install}
case "$mode" in
    --check|--install|--uninstall) ;;
    *) echo "Usage: sh install-unix.sh [--check|--install|--uninstall]" >&2; exit 2 ;;
esac
if [ "$mode" != --uninstall ]; then
    for f in renderer.js renderer.css patcher.js preload.js; do
        [ -s "dist/$f" ] || { echo "Missing dist/$f. Extract the Linux-macOS release archive first." >&2; exit 1; }
    done
    grep -q DiscordLyrics dist/renderer.js && grep -q "$helper" dist/patcher.js || { echo "Wrong build." >&2; exit 1; }
    echo "DiscordLyrics package OK ($platform)"
    if ! command -v "$helper" >/dev/null; then
        echo "Missing $helper. Only Spotify Connect is available."
    elif [ "$platform" = linux ]; then
        echo "Detected MPRIS players:"
        playerctl --list-all 2>/dev/null | grep -Ei '^(rustify|spotify)([.]|$)' || echo "No supported player detected"
    elif media-control get --now --no-artwork 2>/dev/null | grep -Eiq 'com[.](rustify[.]rustify|spotify[.]client)'; then
        echo "Supported Now Playing session detected"
    else
        echo "No supported Now Playing session detected"
    fi
fi
[ "$mode" != --check ] || exit 0
[ "$(id -u)" != 0 ] || { echo "Run from your own account, without sudo." >&2; exit 1; }
if pgrep -x Discord >/dev/null 2>&1 || pgrep -x discord >/dev/null 2>&1; then
    echo "Quit Discord completely before continuing." >&2
    exit 1
fi
work=$(mktemp -d)
cli="$work/VencordInstallerCli"
trap 'rm -f "$cli"; rmdir "$work" 2>/dev/null || true' EXIT
curl -fsSL "https://github.com/Vencord/Installer/releases/download/v1.6.1/VencordInstallerCli-$platform" -o "$cli"
if [ "$platform" = darwin ]; then
    hash=$(shasum -a 256 "$cli")
else
    hash=$(sha256sum "$cli")
fi
[ "${hash%% *}" = "$digest" ] || { echo "Vencord installer checksum mismatch." >&2; exit 1; }
chmod 700 "$cli"
export VENCORD_USER_DATA_DIR="$target" VENCORD_DEV_INSTALL=1
if [ "$mode" = --uninstall ]; then
    "$cli" --uninstall --branch stable
    exit 0
fi
mkdir -p "$target"
backup=$(mktemp -d "$target/DiscordLyrics-backup.XXXXXXXX")
[ ! -d "$target/settings" ] || cp -R "$target/settings" "$backup/settings"
echo "Backup: $backup"
cp -R dist "$backup/new"
if [ -e "$target/dist" ]; then mv "$target/dist" "$backup/dist"; fi
if mv "$backup/new" "$target/dist" && "$cli" --install --branch stable && grep -q DiscordLyrics "$target/dist/renderer.js"; then
    echo "Start Discord and enable DiscordLyrics in Settings > Vencord > Plugins."
else
    if [ -e "$target/dist" ]; then mv "$target/dist" "$backup/failed"; fi
    if [ -e "$backup/dist" ]; then mv "$backup/dist" "$target/dist"; fi
    echo "Installation failed. Previous build restored." >&2
    exit 1
fi
