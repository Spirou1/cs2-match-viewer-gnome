import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

let _session = null;

export function getSession() {
    if (!_session) {
        _session = new Soup.Session({
            timeout: 10,
            user_agent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
        });
    }
    return _session;
}

export function destroySession() {
    if (_session) {
        _session.abort();
        _session = null;
    }
}

export async function fetchMatches() {
    const message = Soup.Message.new('GET', 'https://api.bo3.gg/api/v2/matches/live?filter[discipline_id][eq]=1');
    const session = getSession();

    try {
        const bytes = await session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null
        );
        const decoder = new TextDecoder('utf-8');
        const responseText = decoder.decode(bytes.toArray());
        const json = JSON.parse(responseText);
        return json;
    } catch (error) {
        console.error(`Error when trying to fetch live matches ${error.message}`);
        return null;
    }
}

export async function fetchFinishedMatches(customDate = null) {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const dateStr = customDate || `${year}-${month}-${day}`;

    const url = `https://api.bo3.gg/api/v2/matches/finished?date=${dateStr}&utc_offset=0&filter[discipline_id][eq]=1`;
    const message = Soup.Message.new('GET', url);
    const session = getSession();

    try {
        const bytes = await session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null
        );
        const decoder = new TextDecoder('utf-8');
        const responseText = decoder.decode(bytes.toArray());
        const json = JSON.parse(responseText);

        return json;
    } catch (error) {
        console.error(`Error when trying to fetch finished matches ${error.message}`);
        return null;
    }
}

export async function fetchMatchDetails(matchSlug = null) {
    if (!matchSlug) return null;

    const url = `https://api.bo3.gg/api/v1/matches/${matchSlug}?with=games`;
    const message = Soup.Message.new('GET', url);
    const session = getSession();

    try {
        const bytes = await session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null
        );
        const decoder = new TextDecoder('utf-8');
        const responseText = decoder.decode(bytes.toArray());
        const json = JSON.parse(responseText);

        return json;
    } catch (error) {
        console.error(`Error fetching match details ${error.message}`);
        return null;
    }
}

export async function fetchTeamDetails(teamName = null) {
    if (!teamName) return null;

    const url = `https://api.bo3.gg/api/v1/teams/${teamName}`;
    const message = Soup.Message.new('GET', url);
    const session = getSession();

    try {
        const bytes = await session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null
        );
        const decoder = new TextDecoder('utf-8');
        const responseText = decoder.decode(bytes.toArray());
        const json = JSON.parse(responseText);

        return json;
    } catch (error) {
        console.error(`Error fetching team details ${error.message}`);
        return null;
    }
}

export async function fetchLiveGameState(matchId, gameNumber) {
    if (!matchId || !gameNumber) return null;

    const url = `https://api.bo3.gg/api/v1/live/matches/${matchId}/game_state?game_number=${gameNumber}&discipline_id=1`;
    const message = Soup.Message.new('GET', url);
    const session = getSession();

    try {
        const bytes = await session.send_and_read_async(
            message,
            GLib.PRIORITY_DEFAULT,
            null
        );

        if (message.get_status() !== Soup.Status.OK) return null;

        const decoder = new TextDecoder('utf-8');
        const responseText = decoder.decode(bytes.toArray());
        const json = JSON.parse(responseText);

        return json;
    } catch (error) {
        console.error(`Error fetching live game state ${error.message}`);
        return null;
    }
}
