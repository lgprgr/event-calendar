const CONFIG = {
  teams: {
    nfl: "Detroit Lions",
    nba: "Detroit Pistons",
  },
  endpoints: {
    nflSchedule: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?limit=100",
    nbaSchedule: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?limit=100",
    f1Schedule: "https://site.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard?limit=100",
    nflStandings: "https://site.api.espn.com/apis/v2/sports/football/nfl/standings",
    nbaStandings: "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings",
    f1Standings: "https://site.api.espn.com/apis/v2/sports/racing/f1/standings",
  },
};

const elements = {
  lionsTitle: document.querySelector("#lions-next-title"),
  lionsMeta: document.querySelector("#lions-next-meta"),
  pistonsTitle: document.querySelector("#pistons-next-title"),
  pistonsMeta: document.querySelector("#pistons-next-meta"),
  f1Title: document.querySelector("#f1-next-title"),
  f1Meta: document.querySelector("#f1-next-meta"),
  matchups: document.querySelector("#matchup-list"),
  standings: document.querySelector("#standings-list"),
  f1Table: document.querySelector("#f1-table"),
  updated: document.querySelector("#last-updated"),
  refreshButton: document.querySelector("#refresh-button"),
};

const state = {
  now: new Date(),
};

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Data request failed (${response.status})`);
  }
  return response.json();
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
  if (Array.isArray(value)) {
    return value.flatMap(findStandingEntries);
  }
  if (value.team?.displayName && Array.isArray(value.stats)) {
    return [value];
  }
  return Object.values(value).flatMap(findStandingEntries);
}

function getStat(entry, name) {
  return entry?.stats?.find((stat) => stat.name === name)?.displayValue ?? "—";
}

function getOpponent(event, teamName) {
  const competitors = event.competitions?.[0]?.competitors ?? [];
  const opponent = competitors.find(
    (competitor) => competitor.team?.displayName !== teamName
  );
  return opponent?.team?.displayName ?? "Opponent TBD";
}

function getUpcomingEvent(data, teamName) {
  const events = data.events ?? [];
  return (
    events
      .filter((event) => {
        const date = new Date(event.date);
        return event.name?.includes(teamName) && date >= state.now;
      })
      .sort((a, b) => new Date(a.date) - new Date(b.date))[0] ?? null
  );
}

function getF1RaceEvent(data) {
  const events = data.events ?? [];
  const withRace = events
    .map((event) => {
      const race = event.competitions?.find(
        (competition) => competition.type?.abbreviation === "Race"
      );
      return race ? { event, race } : null;
    })
    .filter(Boolean);

  const upcoming = withRace
    .filter(({ race }) => new Date(race.date) >= state.now)
    .sort((a, b) => new Date(a.race.date) - new Date(b.race.date))[0];

  if (upcoming) return upcoming;

  return withRace.sort(
    (a, b) => new Date(b.race.date) - new Date(a.race.date)
  )[0] ?? null;
}

function formatDate(dateString, options) {
  return new Intl.DateTimeFormat("en-US", options).format(new Date(dateString));
}

function formatEventDate(dateString) {
  return {
    month: formatDate(dateString, { month: "short" }).toUpperCase(),
    day: formatDate(dateString, { day: "numeric" }),
    time: formatDate(dateString, {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    }),
  };
}

function setQuickCard(titleElement, metaElement, event, teamName) {
  if (!event) {
    titleElement.textContent = "No upcoming game";
    metaElement.textContent = "The schedule has no future matchup";
    return;
  }

  const opponent = getOpponent(event, teamName);
  const date = formatEventDate(event.date);
  titleElement.textContent = `vs ${opponent.replace(teamName, "").trim()}`;
  metaElement.textContent = `${date.time} · ${date.month} ${date.day}`;
}

function renderMatchups(lionsEvent, pistonsEvent) {
  const rows = [
    {
      league: "NFL",
      team: CONFIG.teams.nfl,
      event: lionsEvent,
    },
    {
      league: "NBA",
      team: CONFIG.teams.nba,
      event: pistonsEvent,
    },
  ];

  elements.matchups.innerHTML = rows
    .map(({ league, team, event }) => {
      if (!event) {
        return `<div class="empty-state">${league} schedule not available.</div>`;
      }

      const opponent = getOpponent(event, team);
      const date = formatEventDate(event.date);
      return `
        <div class="matchup">
          <div class="date-block">
            <div>
              <strong>${date.day}</strong>
              <span>${date.month}</span>
            </div>
          </div>
          <div class="matchup-copy">
            <span>${league} · ${team.replace("Detroit ", "")}</span>
            <h3>${opponent}</h3>
          </div>
          <div class="matchup-time">${date.time}</div>
        </div>
      `;
    })
    .join("");
}

function renderStandingRow(entry, teamName, league) {
  const record = getStat(entry, "overall");
  const seed = getStat(entry, "playoffSeed");
  const streak = getStat(entry, "streak");
  const badge = teamName.replace("Detroit ", "").slice(0, 3).toUpperCase();

  return `
    <div class="standing-row">
      <div class="standing-badge">${badge}</div>
      <div class="standing-team">
        <strong>${teamName}</strong>
        <span>${league} · Seed ${seed} · ${streak}</span>
      </div>
      <div class="standing-record">
        <strong>${record}</strong>
        <span>Record</span>
      </div>
    </div>
  `;
}

function renderStandings(nflData, nbaData) {
  const lionsEntry = findTeamEntry(nflData, CONFIG.teams.nfl);
  const pistonsEntry = findTeamEntry(nbaData, CONFIG.teams.nba);
  const rows = [
    { entry: lionsEntry, team: CONFIG.teams.nfl, league: "NFL" },
    { entry: pistonsEntry, team: CONFIG.teams.nba, league: "NBA" },
  ];

  elements.standings.innerHTML = rows
    .map(({ entry, team, league }) =>
      entry
        ? renderStandingRow(entry, team, league)
        : `<div class="error-state">${league} standings unavailable.</div>`
    )
    .join("");
}

function renderF1(f1Data, raceInfo) {
  const entries = findStandingEntries(f1Data)
    .sort((a, b) => Number(getStat(a, "rank")) - Number(getStat(b, "rank")))
    .slice(0, 5);

  elements.f1Table.innerHTML =
    entries.length > 0
      ? entries
          .map(
            (entry) => `
              <div class="f1-row">
                <span class="f1-rank">${getStat(entry, "rank")}</span>
                <span class="f1-team">${entry.team.displayName}</span>
                <span class="f1-points">${getStat(entry, "points")} pts</span>
              </div>
            `
          )
          .join("")
      : `<div class="error-state">Constructor standings unavailable.</div>`;

  if (!raceInfo) {
    elements.f1Title.textContent = "No race on the calendar";
    elements.f1Meta.textContent = "The season calendar is unavailable";
    return;
  }

  const { event, race } = raceInfo;
  const isUpcoming = new Date(race.date) >= state.now;
  const date = formatEventDate(race.date);
  elements.f1Title.textContent = event.name;
  elements.f1Meta.textContent = isUpcoming
    ? `${date.time} · ${date.month} ${date.day}`
    : `Last race · ${date.month} ${date.day}`;
}

function setErrorState(error) {
  const message = error instanceof Error ? error.message : "Unknown data error";
  elements.matchups.innerHTML = `<div class="error-state">${message}. Try refreshing.</div>`;
  elements.standings.innerHTML = `<div class="error-state">${message}. Try refreshing.</div>`;
  elements.f1Table.innerHTML = `<div class="error-state">${message}. Try refreshing.</div>`;
  elements.lionsTitle.textContent = "Data unavailable";
  elements.pistonsTitle.textContent = "Data unavailable";
  elements.f1Title.textContent = "Data unavailable";
  elements.lionsMeta.textContent = "Refresh to try again";
  elements.pistonsMeta.textContent = "Refresh to try again";
  elements.f1Meta.textContent = "Refresh to try again";
}

async function loadDashboard() {
  state.now = new Date();
  elements.refreshButton.classList.add("is-loading");
  elements.refreshButton.disabled = true;

  try {
    const [
      nflSchedule,
      nbaSchedule,
      f1Schedule,
      nflStandings,
      nbaStandings,
      f1Standings,
    ] = await Promise.all([
      fetchJson(CONFIG.endpoints.nflSchedule),
      fetchJson(CONFIG.endpoints.nbaSchedule),
      fetchJson(CONFIG.endpoints.f1Schedule),
      fetchJson(CONFIG.endpoints.nflStandings),
      fetchJson(CONFIG.endpoints.nbaStandings),
      fetchJson(CONFIG.endpoints.f1Standings),
    ]);

    const lionsEvent = getUpcomingEvent(nflSchedule, CONFIG.teams.nfl);
    const pistonsEvent = getUpcomingEvent(nbaSchedule, CONFIG.teams.nba);
    const f1Race = getF1RaceEvent(f1Schedule);

    setQuickCard(
      elements.lionsTitle,
      elements.lionsMeta,
      lionsEvent,
      CONFIG.teams.nfl
    );
    setQuickCard(
      elements.pistonsTitle,
      elements.pistonsMeta,
      pistonsEvent,
      CONFIG.teams.nba
    );
    renderMatchups(lionsEvent, pistonsEvent);
    renderStandings(nflStandings, nbaStandings);
    renderF1(f1Standings, f1Race);

    elements.updated.textContent = `Updated ${new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date())}`;
  } catch (error) {
    setErrorState(error);
  } finally {
    elements.refreshButton.classList.remove("is-loading");
    elements.refreshButton.disabled = false;
  }
}

elements.refreshButton.addEventListener("click", loadDashboard);
loadDashboard();
