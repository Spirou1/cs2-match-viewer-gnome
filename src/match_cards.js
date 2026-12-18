import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import Gio from 'gi://Gio';

import * as load_matches from './match_controller.js';
import { parseMatchMaps, getCachedImageUri, getCountryFlagUri, getLanguageFlagUri, formatRating, createVerticalBox } from './utils.js';

export function groupMatchesByTournament(matchesList) {
    if (!Array.isArray(matchesList)) return {};

    return matchesList.reduce((acc, match) => {
        const tournamentId = match.tournament || 'unknown';
        if (!acc[tournamentId]) {
            acc[tournamentId] = [];
        }
        acc[tournamentId].push(match);
        return acc;
    }, {});
}

export function isTierEnabled(settings, tierRaw) {
    if (!settings) return true;
    const t = (tierRaw || 'd').toLowerCase();
    if (t === 's') return settings.get_boolean('show-tier-s');
    if (t === 'a') return settings.get_boolean('show-tier-a');
    if (t === 'b') return settings.get_boolean('show-tier-b');
    if (t === 'c') return settings.get_boolean('show-tier-c');
    return settings.get_boolean('show-tier-d');
}

export function extractLiveScore(liveState, match, matchesJson) {
    if (!liveState) return null;

    const teamOne = liveState.team_one;
    const teamTwo = liveState.team_two;

    if (teamOne && teamTwo && teamOne.score != null && teamTwo.score != null) {
        const teamOneIsTeam1 = String(teamOne.id) === String(match.team1_id);
        return {
            team1: teamOneIsTeam1 ? teamOne.score : teamTwo.score,
            team2: teamOneIsTeam1 ? teamTwo.score : teamOne.score,
        };
    }

    const rounds = liveState.rounds_results;
    if (Array.isArray(rounds)) {
        const team1Name = matchesJson?.included?.teams?.[match.team1]?.name;
        const team2Name = matchesJson?.included?.teams?.[match.team2]?.name;
        let team1 = 0;
        let team2 = 0;

        for (const round of rounds) {
            if (round.winning_team_clan_name === team1Name)
                team1++;
            else if (round.winning_team_clan_name === team2Name)
                team2++;
        }

        return { team1, team2 };
    }

    return null;
}

function createDotSeparator(styleClass) {
    return new St.Icon({
        icon_name: 'media-record-symbolic',
        style_class: styleClass,
        y_align: Clutter.ActorAlign.CENTER,
    });
}

export async function renderMatchesGrouped(indicator, container, matchesList, matchesJson) {
    container.destroy_all_children();

    const grouped = groupMatchesByTournament(matchesList);

    const tierPriority = { 's': 1, 'a': 2, 'b': 3, 'c': 4, 'd': 5 };

    const sortedGrouped = Object.entries(grouped).sort(([tIdA, matchesA], [tIdB, matchesB]) => {
        const tierA = (matchesJson.included?.tournaments?.[tIdA]?.tier || matchesA[0]?.tier || 'z').toLowerCase();
        const tierB = (matchesJson.included?.tournaments?.[tIdB]?.tier || matchesB[0]?.tier || 'z').toLowerCase();
        return (tierPriority[tierA] ?? 99) - (tierPriority[tierB] ?? 99);
    });

    let totalRendered = 0;

    for (const [tournamentId, matches] of sortedGrouped) {
        const tournament = matchesJson.included?.tournaments?.[tournamentId];
        const tierRaw = (tournament?.tier || matches[0]?.tier || 'd').toLowerCase();

        if (!isTierEnabled(indicator._settings, tierRaw)) {
            continue;
        }

        const tournamentName = tournament?.name || 'Unknown Tournament';
        const tournamentLogo = tournament?.image_versions?.['50x50'] || tournament?.image_url || null;

        const logoUri = tournamentLogo ? await getCachedImageUri(indicator._session, tournamentLogo) : null;

        const headerBox = new St.BoxLayout({
            style: 'padding: 8px 5px 4px 5px; margin-top: 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.1);',
            y_align: Clutter.ActorAlign.CENTER,
        });

        if (logoUri) {
            const logoWidget = new St.Widget({
                style_class: 'small_tournament_icon',
                style: `background-image: url("${logoUri}"); margin-right: 8px; width: 22px; height: 22px;`,
                y_align: Clutter.ActorAlign.CENTER,
            });
            headerBox.add_child(logoWidget);
        }

        const titleLabel = new St.Label({
            text: tournamentName,
            style: 'font-weight: bold; font-size: 13px; color: #d98518;',
            y_align: Clutter.ActorAlign.CENTER,
        });
        headerBox.add_child(titleLabel);

        container.add_child(headerBox);

        for (let index = 0; index < matches.length; index++) {
            const matchCard = await createMatchCard(indicator, matches[index], matchesJson);
            container.add_child(matchCard);
            totalRendered++;

            if (index < matches.length - 1) {
                const cardDivisor = new St.Widget({
                    style: 'background-color: rgba(255, 255, 255, 0.05); height: 1px; margin: 4px 0;'
                });
                container.add_child(cardDivisor);
            }
        }
    }

    if (totalRendered === 0) {
        const noGamesLabel = new St.Label({
            text: 'No matches found for the selected tier filters...',
            style_class: 'no_games_label',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        container.add_child(noGamesLabel);
    }
}


export async function createMatchCard(indicator, match, matchesJson) {
    const iconFile = indicator._extension.dir.get_child('assets').get_child('default-team-logo.png');
    const placeholderPath = iconFile.get_path();

    const team1name = matchesJson.included?.teams?.[match.team1]?.name || 'Unknown Team 1';
    const team2name = matchesJson.included?.teams?.[match.team2]?.name || 'Unknown Team 2';
    const team1Logo = matchesJson.included?.teams?.[match.team1]?.image_versions?.['50x50'] || null;
    const team2Logo = matchesJson.included?.teams?.[match.team2]?.image_versions?.['50x50'] || null;

    const tournamentLogoSmall = matchesJson.included?.tournaments?.[match.tournament]?.image_versions?.['50x50'] || null;

    const [team1LocalUri, team2LocalUri, smallTournamentLogoLocalUri] = await Promise.all([
        getCachedImageUri(indicator._session, team1Logo),
        getCachedImageUri(indicator._session, team2Logo),
        getCachedImageUri(indicator._session, tournamentLogoSmall),
    ]);

    const isFinished = match.status === 'finished' || match.status === 'defwin' || match.status === 'done';

    const liveScore = !isFinished ? extractLiveScore(match.liveState, match, matchesJson) : null;

    const team1RoundScore = liveScore ? liveScore.team1 : (match.team1_last_game_score ?? '-');
    const team2RoundScore = liveScore ? liveScore.team2 : (match.team2_last_game_score ?? '-');
    const team1MapScore = match.team1_score ?? 0;
    const team2MapScore = match.team2_score ?? 0;

    let team1ScoreText;
    let team2ScoreText;

    if (isFinished) {
        team1ScoreText = `${team1MapScore}`;
        team2ScoreText = `${team2MapScore}`;
    } else {
        team1ScoreText = `(${team1MapScore}) ${team1RoundScore}`;
        team2ScoreText = `${team2RoundScore} (${team2MapScore})`;
    }

    let team1Class = 'score_tie';
    let team2Class = 'score_tie';
    let team1DetailClass = 'team_score_detail_tie';
    let team2DetailClass = 'team_score_detail_tie'

    if (team1MapScore > team2MapScore) {
        team1Class = 'score_win';
        team1DetailClass = 'team_score_detail_win';
        team2Class = 'score_lose';
        team2DetailClass = 'team_score_detail_lose';
    } else if (team1MapScore < team2MapScore) {
        team1Class = 'score_lose';
        team1DetailClass = 'team_score_detail_lose';
        team2Class = 'score_win';
        team2DetailClass = 'team_score_detail_win';
    } else if (team1RoundScore > team2RoundScore) {
        team1Class = 'score_win';
        team1DetailClass = 'team_score_detail_win';
        team2Class = 'score_lose';
        team2DetailClass = 'team_score_detail_lose';
    } else if (team1RoundScore < team2RoundScore) {
        team1Class = 'score_lose';
        team1DetailClass = 'team_score_detail_lose';
        team2Class = 'score_win';
        team2DetailClass = 'team_score_detail_win';
    }

    const boType = match.bo_type ? `BO${match.bo_type}` : 'BO1';
    const tierRaw = (matchesJson.included?.tournaments?.[match.tournament]?.tier || match.tier || 'C').toUpperCase();

    const matchButton = new St.Button({
        reactive: true,
        can_focus: true,
        x_expand: true,
        style_class: 'match_button',
    });

    const matchBoxLayout = new St.BoxLayout({
        style: 'padding: 5px',
        x_expand: true,
    });

    matchButton.set_child(matchBoxLayout);

    const team1Label = new St.Label({
        text: team1name,
        style_class: 'team_name',
        y_align: Clutter.ActorAlign.CENTER,
    });
    team1Label.clutter_text.ellipsize = Pango.EllipsizeMode.END;

    const team1Icon = new St.Widget({
        style_class: 'team_icon',
        style: team1LocalUri
            ? `background-image: url("${team1LocalUri}");`
            : `background-image: url("${placeholderPath}");`,
        y_align: Clutter.ActorAlign.CENTER,
    });

    const team1ScoreLabel = new St.Label({
        text: String(team1ScoreText),
        style_class: `score ${team1Class}`,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const team2Label = new St.Label({
        text: team2name,
        style_class: 'team_name',
        y_align: Clutter.ActorAlign.CENTER,
    });
    team2Label.clutter_text.ellipsize = Pango.EllipsizeMode.END;

    const team2Icon = new St.Widget({
        style_class: 'team_icon',
        style: team2LocalUri
            ? `background-image: url("${team2LocalUri}");`
            : `background-image: url("${placeholderPath}");`,
        y_align: Clutter.ActorAlign.CENTER,
    });

    const team2ScoreLabel = new St.Label({
        text: String(team2ScoreText),
        style_class: `score ${team2Class}`,
        y_align: Clutter.ActorAlign.CENTER,
    });

    const scoreDivisor = createDotSeparator('score_separator');

    const teamsContainer = new St.BoxLayout({
        style: 'width: 400px;',
        y_align: Clutter.ActorAlign.CENTER,
    })

    teamsContainer.add_child(team1Icon);
    teamsContainer.add_child(team1Label);
    teamsContainer.add_child(team1ScoreLabel);
    teamsContainer.add_child(scoreDivisor);
    teamsContainer.add_child(team2ScoreLabel);
    teamsContainer.add_child(team2Icon);
    teamsContainer.add_child(team2Label);

    const formatLabel = new St.BoxLayout({
        y_align: Clutter.ActorAlign.CENTER,
    });

    formatLabel.add_child(new St.Label({
        text: boType,
        style_class: 'format_text',
        y_align: Clutter.ActorAlign.CENTER,
    }));

    formatLabel.add_child(createDotSeparator('format_separator'));

    formatLabel.add_child(new St.Label({
        text: `Tier ${tierRaw}`,
        style_class: 'format_text',
        y_align: Clutter.ActorAlign.CENTER,
    }));

    const starsCount = Number(match.stars) || 0;
    const starsRow = new St.BoxLayout({
        style_class: 'match_stars_row',
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });
    for (let i = 0; i < 5; i++) {
        starsRow.add_child(new St.Icon({
            icon_name: i < starsCount ? 'starred-symbolic' : 'non-starred-symbolic',
            style_class: i < starsCount ? 'match_stars' : 'match_stars_empty',
            y_align: Clutter.ActorAlign.CENTER,
        }));
    }

    const formatStack = createVerticalBox({
        y_align: Clutter.ActorAlign.CENTER,
    });
    formatStack.add_child(formatLabel);
    formatStack.add_child(starsRow);

    const formatContainer = new St.BoxLayout({
        x_expand: true,
        x_align: Clutter.ActorAlign.END,
        y_align: Clutter.ActorAlign.CENTER,
    });
    formatContainer.add_child(formatStack);

    const smallTournamentIcon = new St.Widget({
        style_class: 'small_tournament_icon',
        style: smallTournamentLogoLocalUri
            ? `background-image: url("${smallTournamentLogoLocalUri}");`
            : `background-image: url("${placeholderPath}");`,
        y_align: Clutter.ActorAlign.CENTER,
    });

    const tournamentContainer = new St.BoxLayout({
        style: 'width: 60px; padding-left: 10px;',
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });
    tournamentContainer.add_child(smallTournamentIcon);

    matchBoxLayout.add_child(teamsContainer);
    matchBoxLayout.add_child(tournamentContainer);
    matchBoxLayout.add_child(formatContainer);

    matchButton.connect('clicked', async () => {
        try {
            if (indicator.mainSpinnerContainer) indicator.mainSpinnerContainer.visible = true;

            const tournamentId = match.tournament;
            const tournamentName = matchesJson.included?.tournaments?.[tournamentId]?.name || 'Unknown Tournament';
            const tournamentLogo = matchesJson.included?.tournaments?.[match.tournament]?.image_url || null;
            const team1LogoDetail = matchesJson.included?.teams?.[match.team1]?.image_url || null;
            const team2LogoDetail = matchesJson.included?.teams?.[match.team2]?.image_url || null;
            const matchSlug = match.slug;

            const matchDetailJson = await load_matches.loadMatchDetails(indicator, matchSlug);

            const team1Slug = matchDetailJson?.team1?.slug || matchesJson.included?.teams?.[match.team1]?.slug;
            const team2Slug = matchDetailJson?.team2?.slug || matchesJson.included?.teams?.[match.team2]?.slug;

            const team1DetailJson = await load_matches.loadTeamDetails(indicator, team1Slug);
            const team2DetailJson = await load_matches.loadTeamDetails(indicator, team2Slug);

            const detailTeam1Id = String(matchDetailJson?.team1?.id || matchDetailJson?.team1_id || '');
            const detailTeam2Id = String(matchDetailJson?.team2?.id || matchDetailJson?.team2_id || '');

            const detailTeam1Flag = getCountryFlagUri(matchDetailJson?.team1?.country?.code);
            const detailTeam2Flag = getCountryFlagUri(matchDetailJson?.team2?.country?.code);

            if (detailTeam1Id === String(match.team1)) {
                indicator.team1Flag = detailTeam1Flag;
                indicator.team2Flag = detailTeam2Flag;
            } else if (detailTeam1Id === String(match.team2)) {
                indicator.team1Flag = detailTeam2Flag;
                indicator.team2Flag = detailTeam1Flag;
            } else {
                indicator.team1Flag = detailTeam1Flag;
                indicator.team2Flag = detailTeam2Flag;
            }

            if (team1DetailJson && team2DetailJson) {
                const team1Rank = team1DetailJson.rank || 'Unranked';
                const team2Rank = team2DetailJson.rank || 'Unranked';

                const team1Players = (team1DetailJson.players || [])
                    .filter(p => !p.is_coach && p.nickname)
                    .slice(0, 5)
                    .map(p => ({
                        nickname: p.nickname,
                        flag: getCountryFlagUri(p.country?.code),
                        rating: formatRating(p.six_month_avg_rating),
                    }));

                const team2Players = (team2DetailJson.players || [])
                    .filter(p => !p.is_coach && p.nickname)
                    .slice(0, 5)
                    .map(p => ({
                        nickname: p.nickname,
                        flag: getCountryFlagUri(p.country?.code),
                        rating: formatRating(p.six_month_avg_rating),
                    }));

                indicator.team1PlayerSlots.forEach((slot, index) => {
                    const player = team1Players[index];
                    if (player) {
                        slot.flag.style = player.flag ? `background-image: url("${player.flag}");` : '';
                        slot.flag.visible = !!player.flag;
                        slot.name.text = ` ${player.nickname} `;
                        slot.rating.text = `  ${player.rating}`;
                        slot.row.visible = true;
                    } else {
                        slot.row.visible = false;
                    }
                });

                indicator.team2PlayerSlots.forEach((slot, index) => {
                    const player = team2Players[index];
                    if (player) {
                        slot.flag.style = player.flag ? `background-image: url("${player.flag}");` : '';
                        slot.flag.visible = !!player.flag;
                        slot.name.text = ` ${player.nickname} `;
                        slot.rating.text = `${player.rating}  `;
                        slot.row.visible = true;
                    } else {
                        slot.row.visible = false;
                    }
                });

                indicator.team1RankDetail.text = `#${team1Rank}`;
                indicator.team2RankDetail.text = `#${team2Rank}`;
            }

            Promise.all([
                getCachedImageUri(indicator._session, tournamentLogo),
                getCachedImageUri(indicator._session, team1LogoDetail),
                getCachedImageUri(indicator._session, team2LogoDetail),
            ]).then(([tLogoUri, t1LogoUri, t2LogoUri]) => {
                indicator.mapsContainer.destroy_all_children();

                const boType = match.bo_type ? `BO${match.bo_type}` : 'Maps';
                const mapContainerTitle = new St.Label({
                    text: `Maps (${boType}):`,
                    style_class: 'maps_container_title',
                    x_align: Clutter.ActorAlign.CENTER,
                    style: 'font-weight: bold; margin-bottom: 8px;',
                });
                indicator.mapsContainer.add_child(mapContainerTitle);

                const maps = parseMatchMaps(match);

                if (maps && maps.length > 0) {
                    maps.forEach(game => {
                        const mapName = game.map_name ? game.map_name.replace('de_', '').toUpperCase() : 'TBD';

                        const mapLabels = new St.BoxLayout({
                            style_class: 'map_labels',
                            y_align: Clutter.ActorAlign.CENTER,
                        });

                        mapLabels.add_child(new St.Label({
                            text: `Map ${game.number}`,
                            style_class: 'map_index',
                            y_align: Clutter.ActorAlign.CENTER,
                        }));

                        mapLabels.add_child(new St.Icon({
                            icon_name: 'go-next-symbolic',
                            style_class: 'map_dash',
                            y_align: Clutter.ActorAlign.CENTER,
                        }));

                        mapLabels.add_child(new St.Label({
                            text: mapName,
                            style_class: 'map_name',
                            y_align: Clutter.ActorAlign.CENTER,
                        }));

                        let team1Score = null;
                        let team2Score = null;
                        let team1Class = 'score_tie';
                        let team2Class = 'score_tie';
                        let statusText = '';
                        let statusClass = 'map_status';
                        let winnerName = null;

                        if (game.status === 'current') {
                            team1Score = liveScore ? liveScore.team1 : (match.team1_last_game_score ?? null);
                            team2Score = liveScore ? liveScore.team2 : (match.team2_last_game_score ?? null);
                            if (team1Score > team2Score) {
                                team1Class = 'score_win';
                                team2Class = 'score_lose';
                            } else if (team2Score > team1Score) {
                                team1Class = 'score_lose';
                                team2Class = 'score_win';
                            }
                            statusText = 'Current';
                            statusClass = 'map_status_live';
                        } else if (game.status === 'finished') {
                            const detailGame = Array.isArray(matchDetailJson?.games)
                                ? matchDetailJson.games.find(g => g.number === game.number)
                                : null;
                            const winnerTeamId = String(detailGame?.winner_team_clan?.team_id || '');
                            const team1IsWinner = winnerTeamId !== '' &&
                                (winnerTeamId === String(match.team1) || winnerTeamId === detailTeam1Id);
                            const team2IsWinner = winnerTeamId !== '' &&
                                (winnerTeamId === String(match.team2) || winnerTeamId === detailTeam2Id);

                            if (team1IsWinner) {
                                winnerName = team1name;
                            } else if (team2IsWinner) {
                                winnerName = team2name;
                            }

                            const winnerScore = detailGame?.winner_clan_score;
                            const loserScore = detailGame?.loser_clan_score;
                            if (winnerScore != null && loserScore != null) {
                                team1Score = team1IsWinner ? winnerScore : loserScore;
                                team2Score = team1IsWinner ? loserScore : winnerScore;
                                team1Class = team1IsWinner ? 'score_win' : 'score_lose';
                                team2Class = team2IsWinner ? 'score_win' : 'score_lose';
                            }

                            if (!winnerName)
                                statusText = 'Finished';
                        } else if (game.status === 'upcoming') {
                            statusText = 'Upcoming';
                        }

                        const mapRow = new St.BoxLayout({
                            style_class: 'map_row',
                            x_expand: true,
                            y_align: Clutter.ActorAlign.CENTER,
                        });

                        const rightSlot = new St.BoxLayout({
                            style_class: 'map_right_slot',
                            x_expand: true,
                            y_align: Clutter.ActorAlign.CENTER,
                        });
                        rightSlot.add_child(new St.Widget({ x_expand: true }));

                        if (winnerName) {
                            rightSlot.add_child(new St.Label({
                                text: 'Winner:',
                                style_class: 'map_status',
                                y_align: Clutter.ActorAlign.CENTER,
                            }));
                            rightSlot.add_child(new St.Label({
                                text: winnerName,
                                style_class: 'map_winner',
                                y_align: Clutter.ActorAlign.CENTER,
                            }));
                        } else if (statusText) {
                            rightSlot.add_child(new St.Label({
                                text: statusText,
                                style_class: statusClass,
                                y_align: Clutter.ActorAlign.CENTER,
                            }));
                        }

                        mapLabels.x_expand = true;

                        mapRow.add_child(mapLabels);
                        mapRow.add_child(new St.Widget({ x_expand: true }));

                        if (team1Score != null && team2Score != null) {
                            const scoreBox = new St.BoxLayout({
                                style_class: 'map_score_box',
                                y_align: Clutter.ActorAlign.CENTER,
                            });

                            if (t1LogoUri)
                                scoreBox.add_child(new St.Widget({
                                    style_class: 'map_team_logo',
                                    style: `background-image: url("${t1LogoUri}");`,
                                    y_align: Clutter.ActorAlign.CENTER,
                                }));

                            scoreBox.add_child(new St.Label({
                                text: String(team1Score),
                                style_class: `map_score ${team1Class}`,
                                y_align: Clutter.ActorAlign.CENTER,
                            }));
                            scoreBox.add_child(createDotSeparator('map_score_sep'));
                            scoreBox.add_child(new St.Label({
                                text: String(team2Score),
                                style_class: `map_score ${team2Class}`,
                                y_align: Clutter.ActorAlign.CENTER,
                            }));

                            if (t2LogoUri)
                                scoreBox.add_child(new St.Widget({
                                    style_class: 'map_team_logo',
                                    style: `background-image: url("${t2LogoUri}");`,
                                    y_align: Clutter.ActorAlign.CENTER,
                                }));

                            mapRow.add_child(scoreBox);
                        }

                        mapRow.add_child(new St.Widget({ x_expand: true }));
                        mapRow.add_child(rightSlot);

                        indicator.mapsContainer.add_child(mapRow);
                    });
                } else {
                    const noMapsLabel = new St.Label({
                        text: 'No maps defined yet',
                        style_class: 'map_name_detail',
                        x_align: Clutter.ActorAlign.CENTER,
                    });
                    indicator.mapsContainer.add_child(noMapsLabel);
                }

                indicator.streamsContainer.destroy_all_children();
                const streams = (matchDetailJson?.streams || [])
                    .filter(s => s.raw_url && !s.blocked)
                    .sort((a, b) => {
                        if (a.official !== b.official)
                            return a.official ? -1 : 1;
                        return (b.viewers_number || 0) - (a.viewers_number || 0);
                    });

                const showStreams = !isFinished && streams.length > 0;
                const showStreamsEmpty = !isFinished && streams.length === 0;
                indicator.streamsTitle.visible = !isFinished;
                indicator.streamsScroll.visible = showStreams;
                indicator.streamsEmptyLabel.visible = showStreamsEmpty;

                for (const stream of streams) {
                    const url = stream.raw_url;
                    let platform = 'Stream';
                    if (url.includes('twitch.tv'))
                        platform = 'Twitch';
                    else if (url.includes('youtube.com') || url.includes('youtu.be'))
                        platform = 'YouTube';
                    else if (url.includes('kick.com'))
                        platform = 'Kick';

                    const viewers = stream.viewers_number >= 1000
                        ? `${(stream.viewers_number / 1000).toFixed(1)}k`
                        : stream.viewers_number;

                    const row = new St.BoxLayout({
                        style_class: 'stream_row',
                        y_align: Clutter.ActorAlign.CENTER,
                    });

                    const flagUri = getLanguageFlagUri(stream.language);
                    if (flagUri)
                        row.add_child(new St.Widget({
                            style_class: 'stream_flag',
                            style: `background-image: url("${flagUri}");`,
                            y_align: Clutter.ActorAlign.CENTER,
                        }));

                    row.add_child(new St.Label({
                        text: platform,
                        style_class: 'stream_label',
                        y_align: Clutter.ActorAlign.CENTER,
                    }));
                    row.add_child(createDotSeparator('stream_separator'));
                    row.add_child(new St.Label({
                        text: stream.name || 'Stream',
                        style_class: 'stream_label',
                        y_align: Clutter.ActorAlign.CENTER,
                    }));

                    if (viewers) {
                        row.add_child(createDotSeparator('stream_separator'));
                        row.add_child(new St.Label({
                            text: String(viewers),
                            style_class: 'stream_label',
                            y_align: Clutter.ActorAlign.CENTER,
                        }));
                    }

                    const streamButton = new St.Button({
                        reactive: true,
                        can_focus: true,
                        style_class: 'stream_button',
                        x_expand: true,
                    });
                    streamButton.set_child(row);
                    streamButton.connect('clicked', () => {
                        try {
                            Gio.AppInfo.launch_default_for_uri(url, null);
                        } catch (e) {
                            console.error(`Failed to open stream: ${e.message}`);
                        }
                    });
                    indicator.streamsContainer.add_child(streamButton);
                }

                if (match.start_date) {
                    const dateObj = new Date(match.start_date);
                    const day = String(dateObj.getUTCDate()).padStart(2, '0');
                    const month = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
                    const year = dateObj.getUTCFullYear();
                    const hours = String(dateObj.getUTCHours()).padStart(2, '0');
                    const minutes = String(dateObj.getUTCMinutes()).padStart(2, '0');
                    indicator.matchDateDetail.text = `Date: ${day}-${month}-${year} ${hours}:${minutes} UTC`;
                } else {
                    indicator.matchDateDetail.text = '';
                }

                let stageText = matchDetailJson?.stage?.title || matchDetailJson?.round?.name || '';
                if (tournamentName && stageText.startsWith(tournamentName))
                    stageText = stageText.slice(tournamentName.length).trim();

                indicator.tournamentNameDetail.text = tournamentName;
                indicator.stageDetail.text = stageText;
                indicator.team1NameDetail.text = team1name;
                indicator.team2NameDetail.text = team2name;
                indicator.team1FlagIconDetail.style = indicator.team1Flag ? `background-image: url("${indicator.team1Flag}");` : '';
                indicator.team1FlagIconDetail.visible = !!indicator.team1Flag;
                indicator.team2FlagIconDetail.style = indicator.team2Flag ? `background-image: url("${indicator.team2Flag}");` : '';
                indicator.team2FlagIconDetail.visible = !!indicator.team2Flag;
                indicator.team1ScoreDetail.text = String(team1ScoreText);
                indicator.team2ScoreDetail.text = String(team2ScoreText);

                indicator.team1ScoreDetail.style_class = `team_score_detail ${team1DetailClass}`;
                indicator.team2ScoreDetail.style_class = `team_score_detail ${team2DetailClass}`;

                indicator.tournamentLogo.style = `background-image: url("${tLogoUri || placeholderPath}");`;
                indicator.team1IconDetail.style = `background-image: url("${t1LogoUri || placeholderPath}");`;
                indicator.team2IconDetail.style = `background-image: url("${t2LogoUri || placeholderPath}");`;

                if (indicator.mainSpinnerContainer) indicator.mainSpinnerContainer.visible = false;
                indicator.mainPage.visible = false;
                indicator.detailsPage.visible = true;
            });
        } catch (e) {
            console.error(`error opening details page: ${e.message}`);
            if (indicator.mainSpinnerContainer) indicator.mainSpinnerContainer.visible = false;
        }
    });

    return matchButton;
}

export function showLoadingState(indicator, container, messageText) {
    container.destroy_all_children();
    const loadingLabel = new St.Label({
        text: messageText || 'Loading matches...',
        style_class: 'loading_label',
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
        style: 'padding: 20px; color: #888; font-style: italic;',
    });
    container.add_child(loadingLabel);
}