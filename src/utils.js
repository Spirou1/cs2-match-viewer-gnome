import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import { getSession } from './api.js';

const SHELL_MAJOR_VERSION = parseInt(Config.PACKAGE_VERSION.split('.')[0], 10);

export function createVerticalBox(params = {}) {
    if (SHELL_MAJOR_VERSION >= 48) {
        return new St.BoxLayout({ ...params, orientation: Clutter.Orientation.VERTICAL });
    }
    return new St.BoxLayout({ ...params, vertical: true });
}

let cacheDir = null;

function getCacheDir() {
    if (!cacheDir) {
        cacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'cs2matchviewer']);
        GLib.mkdir_with_parents(cacheDir, 0o755);
    }
    return cacheDir;
}

let flagsDir = null;

function getFlagsDir() {
    if (!flagsDir) {
        flagsDir = Gio.File.new_for_uri(import.meta.url)
            .get_parent()
            .get_parent()
            .get_child('assets')
            .get_child('flags');
    }
    return flagsDir;
}

export function parseMatchMaps(match) {
    if (!match || !match.games || !Array.isArray(match.games)) {
        return [];
    }

    return [...match.games].sort((a, b) => a.number - b.number);
}

export async function getCachedImageUri(remoteUrl) {
    if (!remoteUrl) return null;

    try {
        const fileName = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, remoteUrl, -1) + '.png';
        const filePath = GLib.build_filenamev([getCacheDir(), fileName]);
        const file = Gio.File.new_for_path(filePath);

        if (file.query_exists(null)) {
            return file.get_uri();
        }

        const message = Soup.Message.new('GET', remoteUrl);
        const session = getSession();
        const bytes = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, null);

        file.replace_contents(
            bytes.toArray(),
            null,
            false,
            Gio.FileCreateFlags.NONE,
            null
        );

        return file.get_uri();
    } catch {
        return null;
    }
}

export function getCountryFlagUri(countryCode) {
    if (!countryCode || typeof countryCode !== 'string' || countryCode.length !== 2) {
        return null;
    }

    const dir = getFlagsDir();
    const flagFile = dir.get_child(`${countryCode.toLowerCase()}.png`);

    if (flagFile.query_exists(null)) {
        return flagFile.get_uri();
    }

    const fallbackFlag = dir.get_child('un.png');
    if (fallbackFlag.query_exists(null)) {
        return fallbackFlag.get_uri();
    }

    return null;
}

const LANGUAGE_TO_COUNTRY = {
    en: 'gb',
    sv: 'se',
    cs: 'cz',
    uk: 'ua',
    da: 'dk',
    ja: 'jp',
    ko: 'kr',
    zh: 'cn',
    he: 'il',
    el: 'gr',
};

export function getLanguageFlagUri(language) {
    if (!language || typeof language !== 'string') {
        return null;
    }

    return getCountryFlagUri(LANGUAGE_TO_COUNTRY[language.toLowerCase()] || language);
}

export function formatRating(bo3Rating) {
    if (!bo3Rating || typeof bo3Rating !== 'number') return '';

    const ratingHLTV = (bo3Rating / 5.50) - 0.05;
    return ratingHLTV.toFixed(2);
}
