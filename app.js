const CONFIG = {
  teams: {
    nfl: "Detroit Lions",
    nba: "Detroit Pistons",
  },
  antennaChannels: [
    "FOX",
    "NBC",
    "ABC",
    "WHTV",
    "TV20 - Pistons",
    "Daystar",
    "ION",
    "WADL Detroit 50",
    "PBS",
    "CBS",
  ],
  endpoints: {
    nflSchedule: "./data/nfl-schedule.json",
    nbaSchedule: "./data/nba-schedule.json",
    nflOddsSchedule: "./data/nfl-scoreboard.json",
    nbaOddsSchedule: "./data/nba-scoreboard.json",
    liveNflScoreboard:
      "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?limit=100",
    liveNbaScoreboard:
      "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?limit=100",
    f1Schedule: "./data/f1-scoreboard.json",
    nflStandings: "./data/nfl-standings.json",
    nbaStandings: "./data/nba-standings.json",
    f1Standings: "./data/f1-standings.json",
    staticRefresh: "./data/refresh.json",
  },
};

const F1_TEAM_LOGOS = {
  Mercedes: "./logo-mercedes-white.webp",
  Ferrari: "./logo-ferrari.webp",
  "Red Bull": "./logo-red-bull.webp",
  McLaren: "./logo-mclaren.webp",
  "Racing Bulls": "./logo-racingbulls.webp",
  Alpine: "./logo-alpine.webp",
  Haas: "./logo-haas.webp",
  Audi: "./logo-audi-white.webp",
  Williams: "./logo-williams.webp",
  "Aston Martin": "./logo-aston-martin-white.webp",
  Cadillac: "./logo-cadillac.webp",
};

const F1_DRIVER_TEAMS = {
  "Kimi Antonelli": "Mercedes",
  "Max Verstappen": "Red Bull",
  "George Russell": "Mercedes",
  "Lando Norris": "McLaren",
  "Lewis Hamilton": "Ferrari",
  "Charles Leclerc": "Ferrari",
  "Oscar Piastri": "McLaren",
  "Isack Hadjar": "Red Bull",
  "Liam Lawson": "Racing Bulls",
  "Pierre Gasly": "Alpine",
  "Arvid Lindblad": "Racing Bulls",
  "Franco Colapinto": "Alpine",
  "Oliver Bearman": "Haas",
  "Gabriel Bortoleto": "Audi",
  "Nico Hülkenberg": "Audi",
  "Carlos Sainz": "Williams",
  "Esteban Ocon": "Haas",
  "Fernando Alonso": "Aston Martin",
  "Alexander Albon": "Williams",
  "Yuki Tsunoda": "Red Bull",
  "Ryo Hirakawa": "Haas",
  "Lance Stroll": "Aston Martin",
  "Valtteri Bottas": "Cadillac",
  "Sergio Pérez": "Cadillac",
  "Rafael Câmara": "Ferrari",
};

const elements = {
  calendar: document.querySelector("#calendar-list"),
  lionsSummary: document.querySelector("#lions-summary"),
  lionsFeature: document.querySelector("#lions-feature"),
  lionsResults: document.querySelector("#lions-results"),
  lionsSchedule: document.querySelector("#lions-schedule"),
  pistonsSummary: document.querySelector("#pistons-summary"),
  pistonsFeature: document.querySelector("#pistons-feature"),
  pistonsResults: document.querySelector("#pistons-results"),
  pistonsSchedule: document.querySelector("#pistons-schedule"),
  f1Feature: document.querySelector("#f1-feature"),
  driverStandings: document.querySelector("#driver-standings"),
  constructorStandings: document.querySelector("#constructor-standings"),
  refreshStatus: document.querySelector("#refresh-status"),
};

const state = {
  now: new Date(),
};

let dashboardRequestInFlight = false;
let nextRefreshTimer;

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    throw new Error(`Data request failed (${response.status})`);
  }
  return response.json();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getStat(entry, name) {
  return entry?.stats?.find((stat) => stat.name === name)?.displayValue ?? "—";
}

function findTeamEntry(value, teamName) {
  if (!value || typeof value !== "object") return null;
  if (value.team?.displayName === teamName) return value;
  for (const child of Object.values(value)) {
    const match = findTeamEntry(child, teamName);
    if (match) return match;
  }
  return null;
}

function findStandingEntries(value) {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap(findStandingEntries);
  if (
    (value.team?.displayName || value.athlete?.displayName) &&
    Array.isArray(value.stats)
  ) {
    return [value];
  }
  return Object.values(value).flatMap(findStandingEntries);
}

function getStandingCategory(data, categoryName) {
  return data.children?.find((child) => child.name === categoryName);
}

function getEventCompetition(event) {
  return event?.competitions?.[0] ?? null;
}

function getEventTeams(event, teamName) {
  const competitors = getEventCompetition(event)?.competitors ?? [];
  const team = competitors.find(
    (competitor) => competitor.team?.displayName === teamName
  );
  const opponent = competitors.find(
    (competitor) => competitor.team?.displayName !== teamName
  );
  return { team, opponent };
}

function getTeamLogo(team) {
  const logos = team?.logos ?? [];
  return (
    logos.find((logo) => logo.rel?.includes("scoreboard"))?.href ??
    logos.find((logo) => logo.rel?.includes("default"))?.href ??
    team?.logo ??
    ""
  );
}

function getBroadcastNames(event) {
  const competition = getEventCompetition(event);
  const names = [];
  for (const broadcast of competition?.broadcasts ?? []) {
    if (broadcast.media?.shortName) names.push(broadcast.media.shortName);
    if (broadcast.names) names.push(...broadcast.names);
  }
  if (competition?.broadcast) names.push(competition.broadcast);
  if (event.broadcast) names.push(event.broadcast);
  return [...new Set(names.filter(Boolean))];
}

function normalizeChannel(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchAntennaChannel(channel) {
  const normalized = normalizeChannel(channel);
  const aliases = {
    fox: ["fox"],
    nbc: ["nbc"],
    abc: ["abc"],
    whtv: ["whtv"],
    "tv20 pistons": ["tv20", "tv20 pistons"],
    daystar: ["daystar"],
    ion: ["ion"],
    "wadl detroit 50": ["wadl", "wadl detroit 50", "detroit 50"],
    pbs: ["pbs"],
    cbs: ["cbs"],
  };

  return CONFIG.antennaChannels.some((available) => {
    const availableNormalized = normalizeChannel(available);
    const accepted = aliases[availableNormalized] ?? [availableNormalized];
    return accepted.some(
      (alias) =>
        normalized === alias ||
        normalized.includes(alias) ||
        alias.includes(normalized)
    );
  });
}

function channelStatus(event) {
  const names = getBroadcastNames(event);
  if (names.length === 0) {
    return { label: "No TV listed", available: false };
  }

  const label = names.join(" / ");
  return {
    label,
    available: names.some(matchAntennaChannel),
  };
}

function shortChannelLabel(label) {
  const normalized = normalizeChannel(label);
  if (normalized.includes("no tv")) return "No TV";
  if (normalized.includes("fox")) return "FOX";
  if (normalized.includes("nbc")) return "NBC";
  if (normalized.includes("abc")) return "ABC";
  if (normalized.includes("cbs")) return "CBS";
  if (normalized.includes("dazn")) return "DAZN";
  if (normalized.includes("whtv")) return "WHTV";
  if (normalized.includes("pbs")) return "PBS";
  if (normalized.includes("ion")) return "ION";
  if (normalized.includes("wadl")) return "WADL";
  if (normalized.includes("arizona") || normalized.includes("3tv")) return "3TV";
  if (normalized.includes("espn")) return "ESPN";
  return label.split("/")[0].trim().slice(0, 8);
}

function formatDate(dateString, options) {
  return new Intl.DateTimeFormat("en-US", options).format(new Date(dateString));
}

function getDateParts(dateString) {
  return {
    month: formatDate(dateString, { month: "short" }).toUpperCase(),
    day: formatDate(dateString, { day: "numeric" }),
    weekday: formatDate(dateString, { weekday: "short" }),
    time: formatDate(dateString, {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    }),
  };
}

function isToday(dateString) {
  const date = new Date(dateString);
  return date.toDateString() === state.now.toDateString();
}

function updateRefreshStatus(mode, staticRefresh) {
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  const staticTime = staticRefresh?.updatedAt
    ? new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(staticRefresh.updatedAt))
    : "Unavailable";
  const isLive = mode === "live";
  elements.refreshStatus.innerHTML = `
    <span class="refresh-status-row">
      <span class="refresh-status-label">Schedule &amp; standings</span>
      <span class="refresh-status-separator" aria-hidden="true">|</span>
      <span class="refresh-status-detail">
        Hourly
        <span class="refresh-status-divider" aria-hidden="true"></span>
        Latest data: <strong class="refresh-status-time">${escapeHtml(staticTime)}</strong>
      </span>
    </span>
    <span class="refresh-status-row refresh-status-live-row">
      <span class="refresh-status-label">
        ${
          isLive
            ? '<span class="refresh-status-live"><i></i>LIVE</span>'
            : '<span class="refresh-status-live-inactive">Live results</span>'
        }
      </span>
      <span class="refresh-status-separator" aria-hidden="true">|</span>
      <span class="refresh-status-detail">
        ${isLive ? "Every minute" : "Every minute while live"}
        <span class="refresh-status-divider" aria-hidden="true"></span>
        ${isLive ? `Last live pull: <strong class="refresh-status-time">${escapeHtml(time)}</strong>` : "No live event"}
      </span>
    </span>
  `;
}

function getEventType(event) {
  const notes =
    getEventCompetition(event)?.notes?.map((note) => note.headline ?? "") ?? [];
  const noteText = notes.join(" ").toLowerCase();
  if (noteText.includes("nba cup")) return "Cup";
  if (noteText.includes("flex")) return "Flex";
  if (noteText.includes("munich") || noteText.includes("international")) {
    return "Intl";
  }
  const seasonName = event.seasonType?.name?.toLowerCase() ?? "";
  if (seasonName.includes("postseason") || seasonName.includes("playoff")) {
    return "Playoff";
  }
  return "League";
}

function getCupRecord(events) {
  const completedCupGames = events.filter((event) => {
    const competition = getEventCompetition(event);
    const isCup = competition?.notes?.some((note) =>
      note.headline?.includes("NBA Cup")
    );
    return isCup && competition?.status?.type?.completed === true;
  });
  const wins = completedCupGames.filter(
    (event) => getEventTeams(event, CONFIG.teams.nba).team?.winner
  ).length;
  return completedCupGames.length > 0
    ? `${wins}-${completedCupGames.length - wins}`
    : "—";
}

function homeAwayTag(location) {
  const normalized = location.toLowerCase();
  return `<span class="home-away-tag ${normalized}">${location}</span>`;
}

function getTeamEvents(data) {
  return data.events ?? [];
}

function getUpcomingEvents(data, teamName, count = 5) {
  return getTeamEvents(data)
    .filter((event) => {
      return (
        event.name?.includes(teamName) &&
        getEventCompetition(event)?.status?.type?.completed !== true
      );
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .slice(0, count);
}

function isLiveEvent(event) {
  const status = getEventCompetition(event)?.status?.type;
  return status?.state === "in" || status?.name === "STATUS_IN_PROGRESS";
}

function scheduleNextRefresh(events) {
  clearTimeout(nextRefreshTimer);

  const liveEvent = events.find(isLiveEvent);
  if (liveEvent) {
    nextRefreshTimer = setTimeout(loadDashboard, 60000);
    return "live";
  }

  const now = state.now.getTime();
  const nextEvent = events
    .filter((event) => new Date(event.date).getTime() >= now)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];

  if (nextEvent) {
    const delay = Math.max(
      0,
      new Date(nextEvent.date).getTime() - now
    );
    nextRefreshTimer = setTimeout(loadDashboard, Math.min(delay, 2147483647));
    return "static";
  }

  const currentEvent = events.find(
    (event) =>
      new Date(event.date).getTime() < now &&
      now - new Date(event.date).getTime() < 6 * 60 * 60 * 1000
  );
  if (currentEvent) {
    nextRefreshTimer = setTimeout(loadDashboard, 60000);
    return "live";
  }

  return "static";
}

function getRecentEvents(data, teamName, count = 5) {
  return getTeamEvents(data)
    .filter((event) => {
      const competition = getEventCompetition(event);
      return (
        new Date(event.date) < state.now &&
        event.name?.includes(teamName) &&
        competition?.status?.type?.completed === true
      );
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, count);
}

function getOdds(event) {
  const odds = getEventCompetition(event)?.odds?.[0];
  if (!odds) return null;
  return {
    provider: odds.provider?.name ?? "ESPN",
    moneyline: odds.moneyline,
  };
}

function americanToDecimal(odds) {
  const value = Number(odds);
  if (!Number.isFinite(value)) return "—";
  const decimal = value > 0 ? 1 + value / 100 : 1 + 100 / Math.abs(value);
  return decimal.toFixed(2);
}

function mergeLiveEventData(scheduleData, liveData) {
  if (!scheduleData || !liveData) return scheduleData;
  const oddsById = new Map(
    (liveData.events ?? []).map((event) => [event.id, event])
  );

  for (const event of scheduleData.events ?? []) {
    const liveEvent = oddsById.get(event.id);
    const competition = getEventCompetition(event);
    const liveCompetition = getEventCompetition(liveEvent);
    if (!competition || !liveCompetition) continue;

    if (liveEvent.date) event.date = liveEvent.date;
    competition.status = liveCompetition.status;
    if (competition.odds) {
      competition.odds = liveCompetition.odds ?? competition.odds;
    } else if (liveCompetition.odds) {
      competition.odds = liveCompetition.odds;
    }

    for (const liveCompetitor of liveCompetition.competitors ?? []) {
      const competitor = (competition.competitors ?? []).find(
        (candidate) =>
          candidate.id === liveCompetitor.id ||
          candidate.team?.id === liveCompetitor.team?.id
      );
      if (competitor) {
        competitor.score = liveCompetitor.score;
        competitor.winner = liveCompetitor.winner;
      }
    }
  }

  return scheduleData;
}

function getResult(event, teamName) {
  const { team, opponent } = getEventTeams(event, teamName);
  const teamScore =
    typeof team?.score === "object"
      ? team.score?.value ?? team.score?.displayValue
      : team?.score;
  const opponentScore =
    typeof opponent?.score === "object"
      ? opponent.score?.value ?? opponent.score?.displayValue
      : opponent?.score;
  const result = team?.winner ? "W" : opponent?.winner ? "L" : "T";
  return {
    result,
    opponent: opponent?.team?.displayName ?? "Opponent TBD",
    score:
      teamScore !== undefined && opponentScore !== undefined
        ? `${teamScore}-${opponentScore}`
        : "—",
  };
}

function renderSummary(target, entry, teamName, league, thirdMetric) {
  const record = getStat(entry, "overall");
  const seed = getStat(entry, "playoffSeed");
  const category = league === "NFL" ? "Playoff seed" : "Playoff position";

  target.innerHTML = `
    <div class="summary-stat">
      <strong>${escapeHtml(record)}</strong>
      <span>Current record</span>
    </div>
    <div class="summary-stat">
      <strong>#${escapeHtml(seed)}</strong>
      <span>${category}</span>
    </div>
    <div class="summary-stat">
      <strong>${escapeHtml(thirdMetric?.value ?? "—")}</strong>
      <span>${escapeHtml(thirdMetric?.label ?? "Team metric")}</span>
    </div>
  `;
}

function renderFeature(target, event, teamName, league) {
  if (!event) {
    target.classList.remove("is-today");
    target.innerHTML = `<div class="empty-state">No upcoming ${league} game is on the schedule.</div>`;
    return;
  }

  const { team, opponent } = getEventTeams(event, teamName);
  const date = getDateParts(event.date);
  const status = channelStatus(event);
  const odds = getOdds(event);
  const homeAway = team?.homeAway === "home" ? "Home" : "Away";
  const teamLogo = getTeamLogo(team?.team);
  const opponentLogo = getTeamLogo(opponent?.team);
  const opponentName = opponent?.team?.displayName ?? "Opponent TBD";
  const teamShortName = teamName.replace("Detroit ", "");
  const opponentShortName = opponentName.replace("Detroit ", "");
  const live = isLiveEvent(event);
  const today = isToday(event.date);
  const homeOdds =
    odds?.moneyline?.home?.close?.odds ?? odds?.moneyline?.home?.open?.odds;
  const awayOdds =
    odds?.moneyline?.away?.close?.odds ?? odds?.moneyline?.away?.open?.odds;
  const drawOdds =
    odds?.moneyline?.draw?.close?.odds ??
    odds?.moneyline?.draw?.open?.odds;
  const teamOdds = team?.homeAway === "home" ? homeOdds : awayOdds;
  const opponentOdds = team?.homeAway === "home" ? awayOdds : homeOdds;
  const oddsGrid = `
      <div class="odds-label">${odds ? `Decimal odds · ${escapeHtml(odds.provider)}` : "Odds unavailable"}</div>
      <div class="odds-grid ${drawOdds ? "odds-grid-three" : ""}">
        <div><span>${escapeHtml(teamShortName)}</span><strong>${odds ? escapeHtml(americanToDecimal(teamOdds)) : "—"}</strong></div>
        ${
          drawOdds
            ? `<div><span>Draw</span><strong>${escapeHtml(americanToDecimal(drawOdds))}</strong></div>`
            : ""
        }
        <div><span>${escapeHtml(opponentShortName)}</span><strong>${odds ? escapeHtml(americanToDecimal(opponentOdds)) : "—"}</strong></div>
      </div>
    `;

  target.classList.toggle("is-today", today);
  target.innerHTML = `
    <div class="feature-label">
      <span class="home-away-tag ${homeAway.toLowerCase()}">${homeAway}</span>
      ${today ? '<span class="today-label">Today</span>' : ""}
      ${live ? '<span class="live-indicator"><i></i>Live</span>' : ""}
    </div>
    <div class="team-matchup">
      <div>
        ${teamLogo ? `<img src="${escapeHtml(teamLogo)}" alt="${escapeHtml(teamName)} logo" />` : ""}
        <span>${escapeHtml(teamName.replace("Detroit ", ""))}</span>
      </div>
      <span class="versus">VS</span>
      <div>
        ${opponentLogo ? `<img src="${escapeHtml(opponentLogo)}" alt="${escapeHtml(opponentName)} logo" />` : ""}
        <span>${escapeHtml(opponentName.replace("Detroit ", ""))}</span>
      </div>
    </div>
    <p class="feature-time">${escapeHtml(date.time)}</p>
    <p class="feature-meta">${escapeHtml(date.month)} ${escapeHtml(date.day)} · ${escapeHtml(
      getEventCompetition(event)?.venue?.fullName ?? "Venue TBD"
    )}</p>
    <span class="channel-chip ${status.available ? "available" : "unavailable"}" title="${escapeHtml(status.label)}">
      ${escapeHtml(shortChannelLabel(status.label))}
    </span>
    ${oddsGrid}
  `;
}

function renderRecent(target, events, teamName) {
  if (events.length === 0) {
    target.innerHTML = `<div class="empty-state">No completed games found.</div>`;
    return;
  }

  target.innerHTML = events
    .map((event) => {
      const result = getResult(event, teamName);
      const date = getDateParts(event.date);
      const resultClass = result.result === "W" ? "win" : "loss";
      const location =
        getEventTeams(event, teamName).team?.homeAway === "home"
          ? "Home"
          : "Away";
      return `
        <div class="result-row">
          <span class="result-letter ${resultClass}">${result.result}</span>
          <div class="result-copy">
            <strong>${escapeHtml(result.opponent)}</strong>
            <span>${escapeHtml(date.month)} ${escapeHtml(date.day)}</span>
            <span class="row-details">
              <span class="event-type-tag">${escapeHtml(getEventType(event))}</span>
              ${homeAwayTag(location)}
            </span>
          </div>
          <span class="result-score">${escapeHtml(result.score)}</span>
        </div>
      `;
    })
    .join("");
}

function renderSchedule(target, events, teamName) {
  if (events.length === 0) {
    target.innerHTML = `<div class="empty-state">No upcoming games found.</div>`;
    return;
  }

  target.innerHTML = events
    .map((event) => {
      const { team, opponent } = getEventTeams(event, teamName);
      const date = getDateParts(event.date);
      const status = channelStatus(event);
      const location = team?.homeAway === "home" ? "Home" : "Away";
      return `
        <div class="schedule-row">
          <div class="schedule-date">
            ${escapeHtml(date.month)}
            <strong>${escapeHtml(date.day)}</strong>
          </div>
          <div class="schedule-copy">
            <strong>${escapeHtml(opponent?.team?.displayName ?? "Opponent TBD")}</strong>
            <span>${escapeHtml(date.time)}</span>
            <span class="row-details">
              <span class="event-type-tag">${escapeHtml(getEventType(event))}</span>
              ${homeAwayTag(location)}
            </span>
          </div>
          <span class="schedule-channel ${status.available ? "available" : "unavailable"}" title="${escapeHtml(status.label)}">
            ${escapeHtml(shortChannelLabel(status.label))}
          </span>
        </div>
      `;
    })
    .join("");
}

function renderCalendar(events) {
  if (events.length === 0) {
    elements.calendar.innerHTML = `<div class="empty-state">No upcoming events found.</div>`;
    return;
  }

  elements.calendar.innerHTML = events
    .map(({ event, sport, teamName }) => {
      const date = getDateParts(event.date);
      const status = channelStatus(event);
      const opponent =
        sport === "F1"
          ? event.name
          : getEventTeams(event, teamName).opponent?.team?.displayName ??
            "Opponent TBD";
      const homeAway =
        sport === "F1"
          ? null
          : getEventTeams(event, teamName).team?.homeAway;
      const today = isToday(event.date);
      return `
        <article class="calendar-event${today ? " is-today" : ""}">
          <div class="calendar-event-top">
            ${sportIcon(sport)}
            ${today ? '<span class="today-label">Today</span>' : ""}
            <div class="calendar-event-date">
              <strong>${escapeHtml(date.day)}</strong>
              <span>${escapeHtml(date.month)}</span>
            </div>
          </div>
          <p class="calendar-event-time">${escapeHtml(date.time)}</p>
          <h3>${escapeHtml(opponent)}</h3>
          <div class="calendar-event-footer">
            <span class="channel-chip ${status.available ? "available" : "unavailable"}" title="${escapeHtml(status.label)}">
              ${escapeHtml(shortChannelLabel(status.label))}
            </span>
            ${
              homeAway
                ? homeAwayTag(homeAway === "home" ? "Home" : "Away")
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");
}

function sportIcon(sport) {
  const logos = {
    NFL: "https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png",
    NBA: "https://a.espncdn.com/i/teamlogos/leagues/500/nba.png",
    F1: "https://a.espncdn.com/i/teamlogos/leagues/500/f1.png",
  };
  return `<span class="sport-icon"><img src="${logos[sport]}" alt="${sport}" /></span>`;
}

function getF1RaceEvent(data) {
  const events = data.events ?? [];
  const races = events
    .map((event) => {
      const race = event.competitions?.find(
        (competition) => competition.type?.abbreviation === "Race"
      );
      return race ? { event, race } : null;
    })
    .filter(Boolean);
  const upcoming = races
    .filter(({ race }) => new Date(race.date) >= state.now)
    .sort((a, b) => new Date(a.race.date) - new Date(b.race.date))[0];
  return upcoming ?? null;
}

function renderF1Feature(raceInfo) {
  if (!raceInfo) {
    elements.f1Feature.innerHTML = "";
    elements.f1Feature.hidden = true;
    return;
  }

  elements.f1Feature.hidden = false;
  const { event, race } = raceInfo;
  const date = getDateParts(race.date);
  const status = channelStatus({ competitions: [race] });
  elements.f1Feature.innerHTML = `
    <div class="feature-label">
      <span>Next Formula 1 race</span>
      <span class="home-away-tag">Race weekend</span>
    </div>
    <h3>${escapeHtml(event.name)}</h3>
    <p class="feature-time">${escapeHtml(date.time)}</p>
    <p class="feature-meta">${escapeHtml(date.month)} ${escapeHtml(date.day)} · ${
      escapeHtml(race.venue?.fullName ?? "Circuit TBD")
    }</p>
    <span class="channel-chip ${status.available ? "available" : "unavailable"}" title="${escapeHtml(status.label)}">
      ${escapeHtml(shortChannelLabel(status.label))}
    </span>
  `;
}

function renderF1Standings(target, entries, pointName, nameKey) {
  const sorted = entries
    .sort(
      (a, b) =>
        Number(getStat(a, "rank")) - Number(getStat(b, "rank"))
    )
    .slice(0, 10);

  target.innerHTML =
    sorted.length > 0
      ? sorted
          .map((entry) => {
            const name =
              nameKey === "athlete"
                ? entry.athlete?.displayName
                : entry.team?.displayName;
            const flag = entry.athlete?.flag?.href;
            const teamName = nameKey === "athlete"
              ? getDriverTeam(entry, name)
              : entry.team?.displayName;
            return `
              <div class="standing-row">
                <span class="standing-rank">${escapeHtml(getStat(entry, "rank"))}</span>
                <span class="standing-identity">
                  ${
                    nameKey === "athlete"
                      ? `${constructorMark(teamName)}${flag ? `<img class="driver-flag" src="${escapeHtml(flag)}" alt="" />` : ""}`
                      : constructorMark(teamName)
                  }
                  <span class="standing-name">${escapeHtml(name ?? "TBD")}</span>
                </span>
                <span class="standing-points">${escapeHtml(
                  getStat(entry, pointName)
                )} pts</span>
              </div>
            `;
          })
          .join("")
      : `<div class="error-state">Standings unavailable.</div>`;
}

function getDriverTeam(entry, driverName) {
  return (
    entry?.team?.displayName ??
    entry?.athlete?.team?.displayName ??
    F1_DRIVER_TEAMS[driverName] ??
    ""
  );
}

function constructorMark(teamName) {
  const logo = F1_TEAM_LOGOS[teamName];
  if (logo) {
    return `<img class="constructor-logo" src="${escapeHtml(logo)}" alt="${escapeHtml(teamName)}" title="${escapeHtml(teamName)}" />`;
  }
  const text =
    teamName
      ?.split(/\s+/)
      .map((word) => word[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() ?? "";
  return `<span class="constructor-logo constructor-logo-fallback" title="${escapeHtml(teamName)}" aria-label="${escapeHtml(teamName)}">${escapeHtml(text)}</span>`;
}

function setErrorState(error) {
  const message = error instanceof Error ? error.message : "Unknown data error";
  const targets = [
    elements.calendar,
    elements.lionsSummary,
    elements.lionsFeature,
    elements.lionsResults,
    elements.lionsSchedule,
    elements.pistonsSummary,
    elements.pistonsFeature,
    elements.pistonsResults,
    elements.pistonsSchedule,
    elements.f1Feature,
    elements.driverStandings,
    elements.constructorStandings,
  ];
  targets.forEach((target) => {
    target.innerHTML = `<div class="error-state">${escapeHtml(message)}. Try reloading the page.</div>`;
  });
}

async function loadDashboard() {
  if (dashboardRequestInFlight) return;
  dashboardRequestInFlight = true;
  state.now = new Date();

  try {
    const results = await Promise.allSettled([
      fetchJson(CONFIG.endpoints.nflSchedule),
      fetchJson(CONFIG.endpoints.nbaSchedule),
      fetchJson(CONFIG.endpoints.nflOddsSchedule),
      fetchJson(CONFIG.endpoints.nbaOddsSchedule),
      fetchJson(CONFIG.endpoints.liveNflScoreboard),
      fetchJson(CONFIG.endpoints.liveNbaScoreboard),
      fetchJson(CONFIG.endpoints.f1Schedule),
      fetchJson(CONFIG.endpoints.nflStandings),
      fetchJson(CONFIG.endpoints.nbaStandings),
      fetchJson(CONFIG.endpoints.f1Standings),
      fetchJson(CONFIG.endpoints.staticRefresh),
    ]);

    const [
      nflSchedule,
      nbaSchedule,
      nflOddsSchedule,
      nbaOddsSchedule,
      liveNflScoreboard,
      liveNbaScoreboard,
      f1Schedule,
      nflStandings,
      nbaStandings,
      f1Standings,
      staticRefresh,
    ] = results.map((result) =>
      result.status === "fulfilled" ? result.value : null
    );

    mergeLiveEventData(
      nflSchedule,
      liveNflScoreboard ?? nflOddsSchedule
    );
    mergeLiveEventData(
      nbaSchedule,
      liveNbaScoreboard ?? nbaOddsSchedule
    );

    const lionsUpcoming = nflSchedule
      ? getUpcomingEvents(nflSchedule, CONFIG.teams.nfl)
      : [];
    const pistonsUpcoming = nbaSchedule
      ? getUpcomingEvents(nbaSchedule, CONFIG.teams.nba)
      : [];
    const lionsRecent = nflSchedule
      ? getRecentEvents(nflSchedule, CONFIG.teams.nfl)
      : [];
    const pistonsRecent = nbaSchedule
      ? getRecentEvents(nbaSchedule, CONFIG.teams.nba)
      : [];
    const refreshMode = scheduleNextRefresh([
      ...lionsUpcoming,
      ...pistonsUpcoming,
    ]);
    updateRefreshStatus(refreshMode, staticRefresh);
    const lionsEntry = nflStandings
      ? findTeamEntry(nflStandings, CONFIG.teams.nfl)
      : null;
    const pistonsEntry = nbaStandings
      ? findTeamEntry(nbaStandings, CONFIG.teams.nba)
      : null;
    const f1Race = f1Schedule ? getF1RaceEvent(f1Schedule) : null;
    const driverCategory = f1Standings
      ? getStandingCategory(f1Standings, "Driver Standings")
      : null;
    const constructorCategory = f1Standings
      ? getStandingCategory(f1Standings, "Constructor Standings")
      : null;

    if (nflStandings) {
      renderSummary(
        elements.lionsSummary,
        lionsEntry,
        CONFIG.teams.nfl,
        "NFL",
        {
          value: getStat(lionsEntry, "vs. Div."),
          label: "Division record",
        }
      );
    }
    if (nbaStandings) {
      renderSummary(
        elements.pistonsSummary,
        pistonsEntry,
        CONFIG.teams.nba,
        "NBA",
        {
          value: nbaSchedule ? getCupRecord(getTeamEvents(nbaSchedule)) : "—",
          label: "Cup record",
        }
      );
    }
    if (nflSchedule) {
      renderFeature(
        elements.lionsFeature,
        lionsUpcoming[0],
        CONFIG.teams.nfl,
        "NFL"
      );
      renderRecent(elements.lionsResults, lionsRecent, CONFIG.teams.nfl);
      renderSchedule(elements.lionsSchedule, lionsUpcoming, CONFIG.teams.nfl);
    }
    if (nbaSchedule) {
      renderFeature(
        elements.pistonsFeature,
        pistonsUpcoming[0],
        CONFIG.teams.nba,
        "NBA"
      );
      renderRecent(elements.pistonsResults, pistonsRecent, CONFIG.teams.nba);
      renderSchedule(elements.pistonsSchedule, pistonsUpcoming, CONFIG.teams.nba);
    }

    const calendarEvents = [
      ...lionsUpcoming.map((event) => ({
        event,
        sport: "NFL",
        teamName: CONFIG.teams.nfl,
      })),
      ...pistonsUpcoming.map((event) => ({
        event,
        sport: "NBA",
        teamName: CONFIG.teams.nba,
      })),
      ...(f1Race
        ? [{ event: f1Race.event, sport: "F1", teamName: "Formula 1" }]
        : []),
    ]
      .sort((a, b) => new Date(a.event.date) - new Date(b.event.date));
    renderCalendar(calendarEvents);
    if (f1Schedule) renderF1Feature(f1Race);
    if (driverCategory) {
      renderF1Standings(
        elements.driverStandings,
        findStandingEntries(driverCategory),
        "championshipPts",
        "athlete"
      );
    }
    if (constructorCategory) {
      renderF1Standings(
        elements.constructorStandings,
        findStandingEntries(constructorCategory),
        "points",
        "team"
      );
    }

    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      const failedTargets = [
        !nflSchedule && elements.lionsFeature,
        !nflSchedule && elements.lionsResults,
        !nflSchedule && elements.lionsSchedule,
        !nbaSchedule && elements.pistonsFeature,
        !nbaSchedule && elements.pistonsResults,
        !nbaSchedule && elements.pistonsSchedule,
        !nflStandings && elements.lionsSummary,
        !nbaStandings && elements.pistonsSummary,
        !f1Standings && elements.driverStandings,
        !f1Standings && elements.constructorStandings,
      ].filter(Boolean);
      failedTargets.forEach((target) => {
        target.innerHTML = `<div class="error-state">Live data unavailable. Try reloading the page.</div>`;
      });
    }
  } catch (error) {
    setErrorState(error);
  } finally {
    dashboardRequestInFlight = false;
  }
}

loadDashboard();

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    loadDashboard();
  } else {
    clearTimeout(nextRefreshTimer);
  }
});
