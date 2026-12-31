import type { CheckItem, FileEntry } from './types';
import { isValidHex, normalizeRef, overallFromSkills, payrollOf } from './utils';

interface CheckContext {
  docs: { mod: any; roster: any; schedule: any; uniforms: any };
  files: FileEntry[];
  meta: { root?: string; paths?: { roster?: string | null; schedule?: string | null; uniforms?: string | null } } | null;
  parseErrors: string[];
}

export function runChecks({ docs, files, meta, parseErrors }: CheckContext): CheckItem[] {
  const checks: CheckItem[] = [];
  const roster = docs.roster;
  const schedule = docs.schedule;
  const uniforms = docs.uniforms;
  const mod = docs.mod;
  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const root = String(meta?.root || '');
  const fileSet = new Set(files.map((f) => f.path));
  const fileExists = (ref: unknown) => {
    const clean = normalizeRef(ref);
    if (!clean) return null;
    return fileSet.has(root ? `${root}/${clean}` : clean);
  };

  const add = (item: CheckItem) => checks.push(item);

  if (parseErrors.length) {
    add({
      id: 'parse',
      severity: 'error',
      title: 'Файлы мода не читаются как JSON',
      detail: 'Исправьте синтаксис в файлах или замените их в разделе «Файлы».',
      page: 'files',
      items: parseErrors,
    });
  }

  if (!mod) {
    add({
      id: 'mod-missing',
      severity: 'error',
      title: 'mod.json не найден',
      detail: 'Без описания мода игра не сможет его загрузить.',
      page: 'files',
    });
  } else {
    if (!mod.name || !String(mod.name).trim()) {
      add({
        id: 'mod-name',
        severity: 'warning',
        title: 'У мода нет названия',
        detail: 'Укажите название в разделе «Обзор» — оно используется в лаунчере и при экспорте.',
        page: 'overview',
      });
    }
    if (!mod.version) {
      add({
        id: 'mod-version',
        severity: 'info',
        title: 'Не указана версия мода',
        detail: 'Рекомендуется заполнить поле version в mod.json — так проще различать сборки.',
        page: 'overview',
      });
    }
    for (const [key, label] of [
      ['roster', 'roster.json'],
      ['schedule', 'schedule.json'],
    ] as const) {
      if (!meta?.paths?.[key]) {
        add({
          id: `ref-${key}`,
          severity: 'error',
          title: `В моде нет ${label}`,
          detail: `mod.json ссылается на ${label}, но файл не найден в архиве.`,
          page: 'files',
        });
      }
    }
  }

  if (!roster) {
    add({
      id: 'roster-missing',
      severity: 'error',
      title: 'roster.json не найден',
      detail: 'Без состава команд мод не загрузится.',
      page: 'files',
    });
  } else {
    if (!teams.length) {
      add({
        id: 'teams-empty',
        severity: 'error',
        title: 'В roster.json нет команд',
        detail: 'Массив teams пуст — игра не сможет построить лигу.',
        page: 'teams',
      });
    }

    const teamIds = new Map<string, number>();
    const playerIds = new Map<string, string>();
    const duplicateNumbers: string[] = [];
    const missingLogos: string[] = [];
    const smallRosters: string[] = [];
    const noGoalies: string[] = [];
    const noFace: string[] = [];
    let overCap = 0;
    let underFloor = 0;
    let skillIssues = 0;
    let overallMismatch = 0;
    const capChanges: string[] = [];
    const floorChanges: string[] = [];

    const leagueCap = Number(roster?.league?.salaryCap);
    const leagueFloor = Number(roster?.league?.salaryFloor);

    for (const team of teams) {
      const tid = String(team?.id || '');
      if (!tid) {
        add({
          id: `team-no-id-${Math.random().toString(36).slice(2, 7)}`,
          severity: 'error',
          title: 'У команды нет id',
          detail: `Команда «${team?.name || 'без названия'}» не имеет идентификатора — ссылки календаря не сработают.`,
          page: 'teams',
        });
        continue;
      }
      teamIds.set(tid, (teamIds.get(tid) || 0) + 1);
      if (team.logo) {
        if (fileExists(team.logo) === false) missingLogos.push(`${tid}: ${team.logo}`);
      } else {
        missingLogos.push(`${tid}: логотип не задан`);
      }

      const players: any[] = Array.isArray(team.players) ? team.players : [];
      if (players.length > 0 && players.length < 15) smallRosters.push(`${team.name || tid} — ${players.length}`);
      if (players.length && !players.some((p) => p?.position === 'В' || p?.position === 'G'))
        noGoalies.push(`${team.name || tid}`);

      const numbers = new Map<string, number>();
      for (const player of players) {
        const pid = String(player?.id || '');
        if (pid) playerIds.set(pid, playerIds.has(pid) ? `${playerIds.get(pid)}, ${tid}` : tid);
        const num = String(player?.number ?? '');
        if (num) numbers.set(num, (numbers.get(num) || 0) + 1);
        if (!player?.face) noFace.push(`${player?.name || pid}`);
        else if (fileExists(player.face) === false) noFace.push(`${player?.name || pid}`);
        const skills = player?.skills;
        if (skills && typeof skills === 'object') {
          for (const value of Object.values(skills)) {
            if (typeof value !== 'number' || !Number.isFinite(value) || value < 1 || value > 99) {
              skillIssues += 1;
              break;
            }
          }
          const calc = overallFromSkills(player);
          if (calc !== null && typeof player.overall === 'number' && Math.abs(calc - player.overall) >= 4) {
            overallMismatch += 1;
          }
        }
      }
      for (const [num, count] of numbers) if (count > 1) duplicateNumbers.push(`${team.name || tid}: №${num}`);

      const cap = Number(team.salaryCap) || leagueCap;
      const payroll = payrollOf(team);
      if (cap && payroll > cap) {
        overCap += 1;
        capChanges.push(`${team.name || tid}`);
      }
      if (leagueFloor && payroll > 0 && payroll < leagueFloor) {
        underFloor += 1;
        floorChanges.push(`${team.name || tid}`);
      }
    }

    const dupTeams = [...teamIds.entries()].filter(([, count]) => count > 1).map(([id]) => id);
    if (dupTeams.length) {
      add({
        id: 'dup-team-ids',
        severity: 'error',
        title: 'Повторяющиеся id команд',
        detail: 'Идентификаторы должны быть уникальными — иначе календарь и формы будут ссылаться не на ту команду.',
        page: 'teams',
        items: dupTeams,
      });
    }
    const dupPlayers = [...playerIds.entries()].filter(([, v]) => v.includes(',')).map(([id]) => id);
    if (dupPlayers.length) {
      add({
        id: 'dup-player-ids',
        severity: 'error',
        title: 'Повторяющиеся id игроков',
        detail: 'Найдены одинаковые идентификаторы у разных игроков.',
        page: 'players',
        items: dupPlayers.slice(0, 12),
      });
    }
    if (duplicateNumbers.length) {
      add({
        id: 'dup-numbers',
        severity: 'warning',
        title: 'Повторяющиеся игровые номера',
        detail: 'В одной команде у нескольких игроков одинаковый номер.',
        page: 'players',
        items: duplicateNumbers.slice(0, 12),
      });
    }
    if (missingLogos.length) {
      add({
        id: 'missing-logos',
        severity: 'warning',
        title: 'Проблемы с логотипами команд',
        detail: 'Файл логотипа не найден в архиве или ссылка не задана.',
        page: 'teams',
        items: missingLogos.slice(0, 10),
        count: missingLogos.length,
      });
    }
    if (noFace.length) {
      add({
        id: 'missing-faces',
        severity: 'info',
        title: 'Игроки без доступных портретов',
        detail: 'Портрет не указан или файл отсутствует — в игре будет показан силуэт.',
        page: 'players',
        items: noFace.slice(0, 8),
        count: noFace.length,
      });
    }
    if (skillIssues) {
      add({
        id: 'skills-range',
        severity: 'warning',
        title: 'Навыки вне диапазона 1–99',
        detail: `У ${skillIssues} игроков найдены навыки с некорректными значениями.`,
        page: 'players',
        count: skillIssues,
      });
    }
    if (overallMismatch) {
      add({
        id: 'overall-mismatch',
        severity: 'info',
        title: 'Overall расходится с навыками',
        detail: `У ${overallMismatch} игроков OVR отличается от среднего профильных навыков более чем на 3 пункта. Пересчитайте рейтинги на странице «Игроки».`,
        page: 'players',
        count: overallMismatch,
      });
    }
    if (smallRosters.length) {
      add({
        id: 'small-rosters',
        severity: 'warning',
        title: 'Слишком короткие составы',
        detail: 'В команде меньше 15 игроков — игра может не запустить матчи.',
        page: 'teams',
        items: smallRosters,
      });
    }
    if (noGoalies.length) {
      add({
        id: 'no-goalies',
        severity: 'warning',
        title: 'В командах нет вратарей',
        detail: 'Хотя бы один вратарь нужен для проведения матча.',
        page: 'teams',
        items: noGoalies,
      });
    }
    if (overCap) {
      add({
        id: 'cap-over',
        severity: 'warning',
        title: 'Превышение зарплатного потолка',
        detail: `В ${overCap} командах сумма контрактов игроков больше salaryCap.`,
        page: 'finances',
        items: capChanges,
        count: overCap,
      });
    }
    if (underFloor) {
      add({
        id: 'cap-floor',
        severity: 'info',
        title: 'Зарплатная ведомость ниже минимума',
        detail: `В ${underFloor} командах сумма контрактов меньше salaryFloor лиги.`,
        page: 'finances',
        items: floorChanges,
        count: underFloor,
      });
    }
  }

  const freeAgents: any[] = Array.isArray(roster?.freeAgents) ? roster.freeAgents : [];
  if (freeAgents.length) {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const agent of freeAgents) {
      const id = String(agent?.id || '');
      if (!id) continue;
      if (seen.has(id)) dupes.push(id);
      seen.add(id);
    }
    if (dupes.length) {
      add({
        id: 'fa-dupes',
        severity: 'warning',
        title: 'Повторяющиеся id свободных агентов',
        detail: 'Свободные агенты должны иметь уникальные идентификаторы.',
        page: 'players',
        items: dupes.slice(0, 10),
      });
    }
  }

  if (schedule) {
    const games: any[] = Array.isArray(schedule.games) ? schedule.games : [];
    if (!games.length) {
      add({
        id: 'schedule-empty',
        severity: 'warning',
        title: 'Календарь пуст',
        detail: 'В schedule.json нет матчей — сезон не запустится.',
        page: 'schedule',
      });
    }
    const teamIdSet = new Set(teams.map((team) => String(team?.id || '')));
    const unknown = new Set<string>();
    const sameTeam: string[] = [];
    const sameDayTeam = new Map<string, number>();
    const pairDate = new Map<string, number>();
    const perTeam = new Map<string, number>();
    let badDates = 0;

    for (const game of games) {
      const home = String(game?.home || '');
      const away = String(game?.away || '');
      const date = String(game?.date || '');
      if (home && !teamIdSet.has(home)) unknown.add(home);
      if (away && !teamIdSet.has(away)) unknown.add(away);
      if (home && home === away) sameTeam.push(`${date}: ${home}`);
      if (date) {
        if (Number.isNaN(new Date(date).getTime())) badDates += 1;
        sameDayTeam.set(`${date}|${home}`, (sameDayTeam.get(`${date}|${home}`) || 0) + 1);
        sameDayTeam.set(`${date}|${away}`, (sameDayTeam.get(`${date}|${away}`) || 0) + 1);
        const pair = [home, away].sort().join('|');
        pairDate.set(`${date}|${pair}`, (pairDate.get(`${date}|${pair}`) || 0) + 1);
      }
      if (home) perTeam.set(home, (perTeam.get(home) || 0) + 1);
      if (away) perTeam.set(away, (perTeam.get(away) || 0) + 1);
    }

    if (unknown.size) {
      add({
        id: 'schedule-unknown',
        severity: 'error',
        title: 'В календаре неизвестные команды',
        detail: 'Матчи ссылаются на id, которых нет в roster.json.',
        page: 'schedule',
        items: [...unknown].slice(0, 12),
      });
    }
    if (sameTeam.length) {
      add({
        id: 'schedule-self',
        severity: 'error',
        title: 'Команда играет сама с собой',
        detail: 'Проверьте пары home/away в календаре.',
        page: 'schedule',
        items: sameTeam.slice(0, 10),
      });
    }
    const doubleBooked = [...sameDayTeam.entries()].filter(([, count]) => count > 1);
    if (doubleBooked.length) {
      add({
        id: 'schedule-double',
        severity: 'warning',
        title: 'Две игры команды в один день',
        detail: 'Каждая команда может проводить не больше одного матча в день.',
        page: 'schedule',
        items: doubleBooked.map(([key]) => key.replace('|', ' · ')).slice(0, 10),
      });
    }
    const repeated = [...pairDate.entries()].filter(([, count]) => count > 1);
    if (repeated.length) {
      add({
        id: 'schedule-repeat',
        severity: 'info',
        title: 'Повторяющиеся матчи в один день',
        detail: 'Одна и та же пара команд указана в календаре дважды на одну дату.',
        page: 'schedule',
        items: repeated.map(([key]) => key.replace(/\|/g, ' · ')).slice(0, 10),
      });
    }
    if (badDates) {
      add({
        id: 'schedule-dates',
        severity: 'warning',
        title: 'Некорректные даты матчей',
        detail: `У ${badDates} матчей дата не читается как календарная (нужен формат ГГГГ-ММ-ДД).`,
        page: 'schedule',
        count: badDates,
      });
    }
    const expected = Number(roster?.league?.gamesPerTeam);
    if (expected && perTeam.size) {
      const wrong = [...perTeam.entries()]
        .filter(([, count]) => count !== expected)
        .map(([id, count]) => {
          const team = teams.find((t) => String(t?.id) === id);
          return `${team?.name || id}: ${count} из ${expected}`;
        });
      if (wrong.length) {
        add({
          id: 'schedule-count',
          severity: 'info',
          title: 'Количество матчей у команд отличается от лиги',
          detail: `В лиге задано ${expected} игр на команду.`,
          page: 'schedule',
          items: wrong.slice(0, 10),
          count: wrong.length,
        });
      }
    }
  }

  if (uniforms) {
    const uniformTeams = uniforms?.teams && typeof uniforms.teams === 'object' ? uniforms.teams : {};
    const missing = teams.map((t) => String(t?.id || '')).filter((id) => id && !uniformTeams[id]);
    if (missing.length) {
      add({
        id: 'uniforms-missing',
        severity: 'info',
        title: 'Формы заданы не для всех команд',
        detail: 'Для команд без формы игра использует цвета по умолчанию.',
        page: 'uniforms',
        items: missing.slice(0, 10),
        count: missing.length,
      });
    }
    const badColors: string[] = [];
    for (const [teamId, kit] of Object.entries<any>(uniformTeams)) {
      for (const part of ['home', 'away']) {
        const colors = kit?.[part];
        if (!colors) continue;
        for (const key of ['jersey', 'trim', 'helmet']) {
          if (colors[key] && !isValidHex(colors[key])) badColors.push(`${teamId} · ${part} · ${key}`);
        }
      }
    }
    if (badColors.length) {
      add({
        id: 'uniforms-colors',
        severity: 'warning',
        title: 'Некорректные цвета формы',
        detail: 'Цвета должны быть в формате HEX (#RRGGBB).',
        page: 'uniforms',
        items: badColors.slice(0, 10),
        count: badColors.length,
      });
    }
  }

  return checks;
}

export const checkCounts = (checks: CheckItem[]) => ({
  errors: checks.filter((c) => c.severity === 'error').length,
  warnings: checks.filter((c) => c.severity === 'warning').length,
  infos: checks.filter((c) => c.severity === 'info').length,
  total: checks.length,
});
