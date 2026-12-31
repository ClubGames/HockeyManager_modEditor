import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useEditor } from '../store';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Panel,
  SearchInput,
  Select,
  Segmented,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { PlayerFace } from '../components/shared';
import { PlayerPanel, FREE_TEAM, POSITIONS } from '../components/PlayerPanel';
import { AddPlayerModal, type NewPlayerValues } from '../components/AddPlayerModal';
import { cn } from '../utils';
import {
  fmtMoney,
  fmtNumber,
  isGoalie,
  overallFromSkills,
  positionLabel,
  uid,
  withCount,
} from '../utils';

const PAGE_STEP = 120;

type SortKey = 'overall' | 'salary' | 'age' | 'name' | 'potential';

interface Row {
  player: any;
  teamId: string;
  teamName: string;
  team: any;
}

interface PlayerRowProps {
  player: any;
  teamId: string;
  teamName: string;
  showTeam: boolean;
  leagueCap: number;
  isSelected: boolean;
  onOpen: (teamId: string, playerId: string) => void;
  onDelete: (teamId: string, player: any, teamName: string) => void;
}

/* Memoised row: editing a player in the drawer re-renders only that row,
   instead of the whole 120-row table. */
const PlayerRow = memo(function PlayerRow({
  player,
  teamId,
  teamName,
  showTeam,
  leagueCap,
  isSelected,
  onOpen,
  onDelete,
}: PlayerRowProps) {
  const salary = Number(player.contract?.salary) || 0;
  const highSalary = leagueCap ? salary > leagueCap * 0.15 : false;
  const goalie = isGoalie(player.position);
  return (
    <tr
      className={cn('is-clickable', isSelected && 'is-selected')}
      onClick={() => onOpen(teamId, player.id)}
    >
      <td className="num cell-number" data-label="№">{player.number ?? '—'}</td>
      <td className="cell-main">
        <div className="player-cell">
          <PlayerFace player={player} />
          <div style={{ minWidth: 0 }}>
            <div className="player-name">{player.name || player.id}</div>
            <div className="player-sub">
              {player.country || '—'}
              {player.inVhl ? ' · ВХЛ' : ''}
              {goalie ? ' · вратарь' : ''}
            </div>
          </div>
        </div>
      </td>
      {showTeam ? (
        <td data-label="Команда">
          <span style={{ whiteSpace: 'nowrap' }}>{teamName}</span>
        </td>
      ) : null}
      <td data-label="Позиция">
        <span className={`pos-chip pos-${player.position || ''}`}>{player.position || '—'}</span>
      </td>
      <td className="num" data-label="Возраст">{player.age ?? '—'}</td>
      <td className="num" data-label="OVR">
        <span
          className={`ovr ${(player.overall || 0) >= 88 ? 'ovr-elite' : (player.overall || 0) >= 80 ? 'ovr-high' : ''}`}
        >
          {player.overall ?? '—'}
        </span>
      </td>
      <td className="num cell-secondary" data-label="Потенциал">{player.potential ?? '—'}</td>
      <td className={`num salary ${highSalary ? 'salary-high' : ''}`} data-label="Зарплата">{fmtMoney(salary)}</td>
      <td className="num cell-secondary" data-label="Лет">{player.contract?.years ?? '—'}</td>
      <td className="cell-actions">
        <div className="row-actions" onClick={(e) => e.stopPropagation()}>
          <IconButton icon="edit" label="Открыть карточку" size="sm" onClick={() => onOpen(teamId, player.id)} />
          <IconButton
            icon="trash"
            label="Удалить"
            size="sm"
            onClick={() => onDelete(teamId, player, teamName)}
          />
        </div>
      </td>
    </tr>
  );
});

export default function PlayersPage() {
  const roster = useEditor((s) => s.docs.roster);
  const edit = useEditor((s) => s.edit);
  const notify = useEditor((s) => s.notify);
  const [tab, setTab] = useState<'roster' | 'free'>('roster');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [teamFilter, setTeamFilter] = useState('');
  const [position, setPosition] = useState('');
  const [sort, setSort] = useState<SortKey>('overall');
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [limit, setLimit] = useState(PAGE_STEP);
  const [selected, setSelected] = useState<{ teamId: string; playerId: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [recalcOpen, setRecalcOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);

  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const freeAgents: any[] = Array.isArray(roster?.freeAgents) ? roster.freeAgents : [];
  const leagueCap = Number(roster?.league?.salaryCap) || 0;

  const rows: Row[] = useMemo(() => {
    if (tab === 'free') {
      return freeAgents.map((player) => ({ player, teamId: FREE_TEAM, teamName: 'Свободный агент', team: null }));
    }
    const list: Row[] = [];
    for (const team of teams) {
      for (const player of Array.isArray(team.players) ? team.players : []) {
        list.push({ player, teamId: team.id, teamName: team.name || team.id, team });
      }
    }
    return list;
  }, [teams, freeAgents, tab]);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = rows.filter(({ player, teamName, teamId }) => {
      if (teamFilter && teamFilter !== teamId) return false;
      if (position && player.position !== position) return false;
      if (!q) return true;
      return [player.name, player.country, player.id, teamName, positionLabel(player.position)]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
    const sorted = [...list].sort((a, b) => {
      const pick = (row: Row) => {
        if (sort === 'name') return String(row.player.name || '');
        if (sort === 'overall') return Number(row.player.overall) || 0;
        if (sort === 'potential') return Number(row.player.potential) || 0;
        if (sort === 'age') return Number(row.player.age) || 0;
        return Number(row.player.contract?.salary) || 0;
      };
      const av = pick(a);
      const bv = pick(b);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
      return String(av).localeCompare(String(bv), 'ru') * sortDir;
    });
    return sorted;
  }, [rows, deferredQuery, teamFilter, position, sort, sortDir]);

  useEffect(() => {
    setLimit(PAGE_STEP);
  }, [query, teamFilter, position, tab, sort, sortDir]);

  useEffect(() => {
    setTeamFilter('');
  }, [tab]);

  const visible = filtered.slice(0, limit);

  const summary = useMemo(() => {
    const players = filtered.map((row) => row.player);
    const ages = players.map((p) => Number(p.age)).filter((n) => Number.isFinite(n) && n > 0);
    const overalls = players.map((p) => Number(p.overall)).filter((n) => Number.isFinite(n) && n > 0);
    const payroll = players.reduce((sum, p) => sum + (Number(p.contract?.salary) || 0), 0);
    return {
      count: players.length,
      avgAge: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0,
      avgOvr: overalls.length ? Math.round(overalls.reduce((a, b) => a + b, 0) / overalls.length) : 0,
      payroll,
    };
  }, [filtered]);

  const mismatchCount = useMemo(() => {
    return rows.reduce((count, { player }) => {
      const calc = overallFromSkills(player);
      if (calc === null || typeof player.overall !== 'number') return count;
      return Math.abs(calc - player.overall) > 0 ? count + 1 : count;
    }, 0);
  }, [rows]);

  const openPlayer = useCallback((teamId: string, playerId: string) => {
    setSelected({ teamId, playerId });
  }, []);

  const requestDelete = useCallback((teamId: string, player: any, teamName: string) => {
    setDeleteTarget({ teamId, teamName, player, team: null });
  }, []);

  const toggleSort = (key: SortKey) => {
    if (sort === key) setSortDir((dir) => (dir === 1 ? -1 : 1));
    else {
      setSort(key);
      setSortDir(key === 'name' ? 1 : -1);
    }
  };

  const sortIndicator = (key: SortKey) =>
    sort === key ? <span className="sort-ind">{sortDir === 1 ? '↑' : '↓'}</span> : null;

  const addPlayer = (values: NewPlayerValues) => {
    const position = values.position || 'Ц';
    const goalie = position === 'В';
    const overall = Number(values.overall) || 70;
    const id = uid(`${values.teamId}-p`);
    const player: any = {
      id,
      name: values.name.trim() || 'Новый игрок',
      position,
      age: Number(values.age) || 22,
      height: 185,
      weight: 85,
      number: Number(values.number) || 0,
      country: 'Россия',
      overall,
      potential: overall,
      skills: goalie
        ? { reflexes: 70, positioning: 70, reboundControl: 70, puckHandling: 70, endurance: 70 }
        : { skating: 70, shooting: 70, passing: 70, puckControl: 70, checking: 70, defense: 70 },
      contract: { salary: Number(values.salary) || 5000000, years: Number(values.years) || 1 },
      face: './portraits/default.png',
      seasonStats: { games: 0, clubs: [values.teamId] },
    };
    edit('roster', (draft: any) => {
      const target = draft.teams?.find((t: any) => t?.id === values.teamId);
      if (!target) return;
      target.players = target.players || [];
      target.players.push(player);
    });
    setAddOpen(false);
    setSelected({ teamId: values.teamId, playerId: id });
    notify('success', `${player.name} добавлен в состав`);
  };

  const recalcAll = () => {
    let updated = 0;
    edit('roster', (draft: any) => {
      const lists = [...(draft.teams || []).map((t: any) => t.players || []), draft.freeAgents || []];
      for (const list of lists) {
        for (const player of list) {
          const calc = overallFromSkills(player);
          if (calc !== null && calc !== player.overall) {
            player.overall = calc;
            updated += 1;
          }
        }
      }
    });
    notify('success', `Пересчитано рейтингов: ${updated}`);
  };

  const deletePlayer = (row: Row) => {
    edit('roster', (draft: any) => {
      if (row.teamId === FREE_TEAM) {
        const list: any[] = draft.freeAgents || [];
        const idx = list.findIndex((p: any) => p?.id === row.player.id);
        if (idx >= 0) list.splice(idx, 1);
        return;
      }
      const team = draft.teams?.find((t: any) => t?.id === row.teamId);
      const idx = team?.players?.findIndex((p: any) => p?.id === row.player.id) ?? -1;
      if (team && idx >= 0) team.players.splice(idx, 1);
    });
    notify('success', 'Игрок удалён');
  };

  if (!roster) {
    return (
      <EmptyState
        icon="alert"
        title="roster.json не найден"
        description="В проекте нет файла составов — добавьте его в разделе «Файлы»."
      />
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="users" size={22} /> Игроки
          </h1>
          <p className="page-sub">
            {withCount(rows.length, 'игрок', 'игрока', 'игроков')} в составах
            {freeAgents.length ? ` и ${freeAgents.length} свободных агентов` : ''}. Изменяйте рейтинги, навыки,
            контракты и портреты.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="sparkles" onClick={() => setRecalcOpen(true)}>
            Пересчитать OVR
          </Button>
          <Button variant="primary" icon="plus" onClick={() => setAddOpen(true)}>
            Новый игрок
          </Button>
        </div>
      </div>

      <div className="teams-toolbar">
        <div className="toolbar-group">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'roster', label: `Составы`, icon: 'users' },
              { value: 'free', label: `Свободные агенты${freeAgents.length ? ` (${freeAgents.length})` : ''}`, icon: 'user' },
            ]}
          />
        </div>
        <div className="toolbar-group">
          <Badge tone={mismatchCount ? 'warning' : 'success'}>
            {mismatchCount ? `${mismatchCount} рейтингов расходятся` : 'рейтинги сходятся с навыками'}
          </Badge>
        </div>
      </div>

      <Panel flush className="list-panel">
        <div className="table-toolbar">
          <SearchInput value={query} onChange={setQuery} placeholder="Имя, страна, команда, id…" />
          {tab === 'roster' ? (
            <Select
              className="filter-select"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              placeholder="Все команды"
              options={teams.map((team) => ({ value: team.id, label: team.name }))}
            />
          ) : null}
          <Select
            className="filter-select"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="Все позиции"
            options={POSITIONS.map((pos) => ({ value: pos, label: `${pos} · ${positionLabel(pos)}` }))}
          />
          <div className="spacer" />
          <div className="players-summary">
            <span>
              Найдено <b>{fmtNumber(summary.count)}</b>
            </span>
            <span>
              Ср. OVR <b>{summary.avgOvr || '—'}</b>
            </span>
            <span>
              Ср. возраст <b>{summary.avgAge || '—'}</b>
            </span>
            <span>
              Ведомость <b>{fmtMoney(summary.payroll)}</b>
            </span>
          </div>
        </div>

        {visible.length ? (
          <div className="table-wrap">
            <table className="data-table data-table-cards">
              <thead>
                <tr>
                  <th style={{ width: 44 }}>№</th>
                  <th>Игрок</th>
                  {tab === 'roster' ? <th>Команда</th> : null}
                  <th>Позиция</th>
                  <th className="sortable num" onClick={() => toggleSort('age')}>
                    Возраст{sortIndicator('age')}
                  </th>
                  <th className="sortable num" onClick={() => toggleSort('overall')}>
                    OVR{sortIndicator('overall')}
                  </th>
                  <th className="sortable num" onClick={() => toggleSort('potential')}>
                    Потенциал{sortIndicator('potential')}
                  </th>
                  <th className="sortable num" onClick={() => toggleSort('salary')}>
                    Зарплата{sortIndicator('salary')}
                  </th>
                  <th className="num">Лет</th>
                  <th style={{ width: 72 }} />
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <PlayerRow
                    key={`${row.teamId}-${row.player.id}`}
                    player={row.player}
                    teamId={row.teamId}
                    teamName={row.teamName}
                    showTeam={tab === 'roster'}
                    leagueCap={leagueCap}
                    isSelected={selected?.teamId === row.teamId && selected?.playerId === row.player.id}
                    onOpen={openPlayer}
                    onDelete={requestDelete}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon="users"
            title="Игроки не найдены"
            description="Измените фильтры или добавьте нового игрока."
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={() => setAddOpen(true)}>
                Добавить игрока
              </Button>
            }
          />
        )}

        <div className="table-foot">
          <span>
            Показано {visible.length} из {fmtNumber(filtered.length)}
          </span>
          {filtered.length > visible.length ? (
            <Button variant="secondary" size="sm" icon="chevronDown" onClick={() => setLimit((v) => v + PAGE_STEP)}>
              Показать ещё {Math.min(PAGE_STEP, filtered.length - visible.length)}
            </Button>
          ) : null}
        </div>
      </Panel>

      {selected ? (
        <PlayerPanel
          teamId={selected.teamId}
          playerId={selected.playerId}
          onClose={() => setSelected(null)}
        />
      ) : null}

      <AddPlayerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        teams={teams.map((team) => ({ id: team.id, name: team.name || team.id }))}
        onSubmit={addPlayer}
      />

      <ConfirmDialog
        open={recalcOpen}
        onClose={() => setRecalcOpen(false)}
        title="Пересчитать Overall по навыкам?"
        confirmLabel="Пересчитать"
        message={
          <>
            Рейтинг будет пересчитан по формуле лиги: среднее профильных навыков (для вратарей — вратарские,
            для полевых — катание, бросок, пас и владение). Изменения затронут всех игроков и свободных
            агентов, их можно отменить через Ctrl+Z.
          </>
        }
        onConfirm={recalcAll}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Удалить игрока?"
        danger
        confirmLabel="Удалить"
        message={
          deleteTarget ? (
            <>
              <b>{deleteTarget.player.name}</b> будет удалён из{' '}
              {deleteTarget.teamId === FREE_TEAM ? 'списка свободных агентов' : `состава «${deleteTarget.teamName}»`}.
              Действие можно отменить через Ctrl+Z до сохранения.
            </>
          ) : ''
        }
        onConfirm={() => deleteTarget && deletePlayer(deleteTarget)}
      />
    </>
  );
}
