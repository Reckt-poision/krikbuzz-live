const ballLimits = { T10: 60, T20: 120, ODI: 300 };

// Normal limited-overs results only. Test results require a separate model.
export function calculateMatchResult(match, innings) {
    const unavailable = (message) => ({
        available: false, winner_team_id: null, message
    });
    const formatLimit = ballLimits[match.match_type?.toUpperCase()];
    const limit = match.max_overs == null ? formatLimit : Number(match.max_overs) * 6;
    if (!formatLimit || !Number.isInteger(limit) || limit < 6 || limit > formatLimit) {
        return unavailable("Result unavailable: unsupported match format");
    }
    if (innings.length !== 2) {
        return unavailable("Result unavailable: both innings must be recorded exactly once");
    }

    const first = innings.find(i => Number(i.innings_number) === 1);
    const second = innings.find(i => Number(i.innings_number) === 2);
    const teamIds = [Number(match.team1_id), Number(match.team2_id)];
    if (!first || !second || teamIds.some(id => !Number.isSafeInteger(id) || id <= 0) ||
        teamIds[0] === teamIds[1] ||
        !teamIds.includes(Number(first.batting_team_id)) ||
        !teamIds.includes(Number(first.bowling_team_id)) ||
        Number(first.batting_team_id) === Number(first.bowling_team_id) ||
        Number(second.batting_team_id) !== Number(first.bowling_team_id) ||
        Number(second.bowling_team_id) !== Number(first.batting_team_id)) {
        return unavailable("Result unavailable: invalid innings order or teams");
    }

    const validNumber = (value, max = Infinity) =>
        value !== null && value !== undefined && value !== "" &&
        Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= max;
    if (innings.some(i => !validNumber(i.total_runs) ||
        !validNumber(i.wickets, 10) || !validNumber(i.legal_balls, limit))) {
        return unavailable("Result unavailable: invalid innings scores");
    }

    const finished = i => Number(i.wickets) === 10 || Number(i.legal_balls) === limit;
    if (!finished(first)) return unavailable("Result unavailable: first innings is incomplete");

    const firstRuns = Number(first.total_runs);
    const secondRuns = Number(second.total_runs);
    if (secondRuns > firstRuns) {
        return {
            available: true,
            winner_team_id: Number(second.batting_team_id),
            message: `Won by ${10 - Number(second.wickets)} wickets`
        };
    }
    if (!finished(second)) return unavailable("Result unavailable: second innings is incomplete");
    return {
        available: true,
        winner_team_id: secondRuns === firstRuns ? null : Number(first.batting_team_id),
        message: secondRuns === firstRuns ? "Match tied" : `Won by ${firstRuns - secondRuns} runs`
    };
}
