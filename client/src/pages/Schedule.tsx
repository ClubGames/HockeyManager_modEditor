import { useEffect, useMemo, useState } from 'react';
import { useEditor } from '../store';
import { useTeamMap } from '../components/shared';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Modal,
  Panel,
  SearchInput,
  Select,
  TextInput,
  Toggle,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { TeamLogo } from '../components/shared';
import { fmtDate, groupBy, withCount } from '../utils';
import { goProject } from '../router';

interface GameDraft {
  date: string;
  home: string;
  away: string;
}

const weekday = (date: string) => {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(parsed);
};

const monthLabel = (key: string) => {
  const parsed = new Date(`${key}-01T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return key;
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(parsed);
};

export default function SchedulePage({ initialTeamId }: { initialTeamId?: string }) {
  const schedule = useEditor((s) => s.docs.schedule);
  const roster = useEditor((s) => s.docs.roster);
  const meta = useEditor((s) => s.meta);
  const edit = useEditor((s) => s.edit);
  const notify = useEditor((s) => s.notify);
  const teamMap = useTeamMap();

  const games: any[] = Array.isArray(schedule?.games) ? schedule.games : [];
  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const events: any[] = Array.isArray(schedule?.events) ? schedule.events : [];

  const [teamFilter, setTeamFilter] = useState(initialTeamId && teamMap.has(initialTeamId) ? initialTeamId : '');
  const [monthFilter, setMonthFilter] = useState('');
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<{ idx: number; game: GameDraft } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [eventEditing, setEventEditing] = useState<{ idx: number | null; event: any } | null>(null);
  const [visibleDays, setVisibleDays] = useState(21);

  useEffect(() => {
    if (initialTeamId && teamMap.has(initialTeamId)) setTeamFilter(initialTeamId);
  }, [initialTeamId, teamMap]);

  const indexed = useMemo(() => games.map((game, idx) => ({ game, idx })), [games]);

  const months = useMemo(() => {
    const set = new Set<string>();
    for (const { game } of indexed) {
      const date = String(game?.date || '');
      if (/^\d{4}-\d{2}/.test(date)) set.add(date.slice(0, 7));
    }
    return [...set].sort();
  }, [indexed]);

  const perTeam = useMemo(() => {
    const map = new Map<string, number>();
    for (const { game } of indexed) {
      for (const key of ['home', 'away']) {
        const id = String(game?.[key] || '');
        if (!id) continue;
        map.set(id, (map.get(id) || 0) + 1);
      }
    }
    return map;
  }, [indexed]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return indexed
      .filter(({ game }) => {
        if (teamFilter && game.home !== teamFilter && game.away !== teamFilter) return false;
        if (monthFilter && !String(game.date || '').startsWith(monthFilter)) return false;
        if (!q) return true;
        const home = teamMap.get(game.home)?.name || game.home;
        const away = teamMap.get(game.away)?.name || game.away;
        return `${home} ${away} ${game.date}`.toLowerCase().includes(q);
      })
      .sort((a, b) => String(a.game.date || '').localeCompare(String(b.game.date || '')) || a.idx - b.idx);
  }, [indexed, teamFilter, monthFilter, query, teamMap]);

  const grouped = useMemo(() => groupBy(filtered, ({ game }) => String(game.date || 'без даты')), [filtered]);
  const dayEntries = useMemo(() => [...grouped.entries()], [grouped]);
  const shownDays = dayEntries.slice(0, visibleDays);

  useEffect(() => {
    setVisibleDays(21);
  }, [teamFilter, monthFilter, query]);

  const expected = Number(roster?.league?.gamesPerTeam) || 0;

  const updateGame = (idx: number, draft: GameDraft) => {
    edit('schedule', (doc: any) => {
      doc.games = doc.games || [];
      if (!doc.games[idx]) return;
      doc.games[idx].date = draft.date;
      doc.games[idx].home = draft.home;
      doc.games[idx].away = draft.away;
    });
    setEditing(null);
    notify('success', 'Матч обновлён');
  };

  const addGame = (draft: GameDraft) => {
    edit('schedule', (doc: any) => {
      doc.games = doc.games || [];
      doc.games.push({ date: draft.date, home: draft.home, away: draft.away });
    });
    setAddOpen(false);
    notify('success', 'Матч добавлен в календарь');
  };

  const removeGame = (idx: number) => {
    edit('schedule', (doc: any) => {
      if (Array.isArray(doc.games)) doc.games.splice(idx, 1);
    });
    notify('success', 'Матч удалён');
  };

  const saveEvent = (idx: number | null, event: any) => {
    edit('schedule', (doc: any) => {
      doc.events = doc.events || [];
      if (idx === null) doc.events.push(event);
      else doc.events[idx] = { ...doc.events[idx], ...event };
    });
    setEventEditing(null);
    notify('success', 'Событие сохранено');
  };

  const removeEvent = (idx: number) => {
    edit('schedule', (doc: any) => {
      if (Array.isArray(doc.events)) doc.events.splice(idx, 1);
    });
    notify('success', 'Событие удалено');
  };

  if (!schedule) {
    return (
      <EmptyState
        icon="alert"
        title="schedule.json не найден"
        description="В моде нет файла календаря. Добавьте его в разделе «Файлы» или проверьте ссылку в mod.json."
      />
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="calendar" size={22} /> Календарь
          </h1>
          <p className="page-sub">
            {withCount(games.length, 'матч', 'матча', 'матчей')} · {months.length} мес. ·{' '}
            {expected ? `${expected} игр на команду` : 'количество игр не задано'}
            {schedule.season ? ` · сезон ${schedule.season}` : ''}
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="users" onClick={() => meta && goProject(meta.id, 'teams')}>
            Команды
          </Button>
          <Button variant="primary" icon="plus" onClick={() => setAddOpen(true)}>
            Добавить матч
          </Button>
        </div>
      </div>

      <div className="teams-toolbar">
        <div className="toolbar-group">
          <SearchInput value={query} onChange={setQuery} placeholder="Команда или дата…" />
          <Select
            className="filter-select"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            placeholder="Все команды"
            options={teams.map((team) => ({ value: team.id, label: team.name }))}
          />
        </div>
        <div className="toolbar-group">
          <Badge tone={teamFilter ? 'accent' : 'neutral'}>
            {teamFilter ? `Фильтр: ${teamMap.get(teamFilter)?.name || teamFilter}` : 'Все матчи'}
          </Badge>
        </div>
      </div>

      <div className="month-pills">
        <button type="button" className={`month-pill ${!monthFilter ? 'is-active' : ''}`} onClick={() => setMonthFilter('')}>
          Весь сезон
        </button>
        {months.map((month) => (
          <button
            key={month}
            type="button"
            className={`month-pill ${monthFilter === month ? 'is-active' : ''}`}
            onClick={() => setMonthFilter(month)}
          >
            {monthLabel(month)}
          </button>
        ))}
      </div>

      <div className="schedule-layout">
        <Panel
          flush
          className="list-panel list-panel-scroll schedule-panel"
          title="Матчи"
          subtitle={`${filtered.length} из ${games.length}`}
          icon="calendar"
        >
          {filtered.length ? (
            shownDays.map(([date, rows]) => (
              <div className="day-group" key={date}>
                <div className="day-head">
                  <span className="day-date">{fmtDate(date)}</span>
                  <span className="day-weekday">{weekday(date)}</span>
                  <span className="day-count">{withCount(rows.length, 'матч', 'матча', 'матчей')}</span>
                </div>
                {rows.map(({ game, idx }) => {
                  const homeMissing = !teamMap.has(game.home);
                  const awayMissing = !teamMap.has(game.away);
                  return (
                    <div className="game-row" key={`${idx}-${game.home}-${game.away}`}>
                      <div className="game-team is-home">
                        {homeMissing ? (
                          <span className="game-team-name muted">{game.home || '—'}</span>
                        ) : (
                          <>
                            <span className="game-team-name">{teamMap.get(game.home)?.name}</span>
                            <TeamLogo team={teamMap.get(game.home)} size="sm" />
                          </>
                        )}
                      </div>
                      <div className="game-vs">VS</div>
                      <div className="game-team">
                        {awayMissing ? (
                          <span className="game-team-name muted">{game.away || '—'}</span>
                        ) : (
                          <>
                            <TeamLogo team={teamMap.get(game.away)} size="sm" />
                            <span className="game-team-name">{teamMap.get(game.away)?.name}</span>
                          </>
                        )}
                      </div>
                      <div className="game-actions">
                        {homeMissing || awayMissing ? (
                          <Icon name="alert" size={14} style={{ color: 'var(--danger)', marginRight: 4 }} />
                        ) : null}
                        <IconButton
                          icon="edit"
                          label="Изменить матч"
                          size="sm"
                          onClick={() =>
                            setEditing({
                              idx,
                              game: { date: game.date || '', home: game.home || '', away: game.away || '' },
                            })
                          }
                        />
                        <IconButton icon="trash" label="Удалить матч" size="sm" onClick={() => setDeleting(idx)} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          ) : (
            <EmptyState
              icon="calendar"
              title="Матчи не найдены"
              description="Измените фильтры или добавьте первый матч в календарь."
              action={
                <Button variant="primary" size="sm" icon="plus" onClick={() => setAddOpen(true)}>
                  Добавить матч
                </Button>
              }
            />
          )}
          {dayEntries.length > shownDays.length ? (
            <div className="table-foot">
              <span>
                Показано {shownDays.length} из {dayEntries.length} игровых дней
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon="chevronDown"
                onClick={() => setVisibleDays((value) => value + 30)}
              >
                Показать ещё 30 дней
              </Button>
            </div>
          ) : null}
        </Panel>

        <div className="schedule-side">
          <Panel title="Матчи по командам" subtitle={expected ? `Ожидается ${expected}` : 'Без нормы'} icon="shield">
            <div className="team-filter-list">
              {teams.map((team) => {
                const count = perTeam.get(team.id) || 0;
                const mismatch = expected > 0 && count !== expected;
                return (
                  <button
                    key={team.id}
                    type="button"
                    className={`team-filter-item ${teamFilter === team.id ? 'is-active' : ''}`}
                    onClick={() => setTeamFilter(teamFilter === team.id ? '' : team.id)}
                  >
                    <TeamLogo team={team} size="sm" />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {team.name}
                    </span>
                    <span style={{ color: mismatch ? 'var(--warning)' : undefined }}>{count}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel
            title="События сезона"
            subtitle="Паузы, турниры и сборы"
            icon="flag"
            actions={
              <Button
                variant="ghost"
                size="sm"
                icon="plus"
                onClick={() =>
                  setEventEditing({
                    idx: null,
                    event: {
                      type: 'break',
                      title: 'Новая пауза',
                      from: '',
                      to: '',
                      note: '',
                      enabled: true,
                    },
                  })
                }
              >
                Добавить
              </Button>
            }
          >
            {events.length ? (
              <div>
                {events.map((event, idx) => (
                  <div className="event-item" key={`${idx}-${event.title}`}>
                    <div className="event-title">
                      {event.enabled === false ? <Icon name="close" size={13} style={{ color: 'var(--muted-2)' }} /> : null}
                      {event.title || event.type || 'Событие'}
                      <span className="inline-actions" style={{ marginLeft: 'auto', gap: 2 }}>
                        <IconButton
                          icon="edit"
                          label="Изменить событие"
                          size="sm"
                          onClick={() => setEventEditing({ idx, event: { ...event } })}
                        />
                        <IconButton icon="trash" label="Удалить событие" size="sm" onClick={() => removeEvent(idx)} />
                      </span>
                    </div>
                    <div className="event-dates">
                      {event.from || '—'} → {event.to || '—'}
                      {event.type ? ` · ${event.type}` : ''}
                    </div>
                    {event.note ? <div className="event-note">{event.note}</div> : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="help-text">Событий нет. Добавьте паузы и турниры, чтобы сезон прерывался корректно.</p>
            )}
          </Panel>
        </div>
      </div>

      <GameModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Новый матч"
        teams={teams}
        initial={{ date: '', home: '', away: '' }}
        onSubmit={addGame}
      />
      <GameModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Изменить матч"
        teams={teams}
        initial={editing?.game || { date: '', home: '', away: '' }}
        onSubmit={(draft) => editing && updateGame(editing.idx, draft)}
      />

      <EventModal
        data={eventEditing}
        onClose={() => setEventEditing(null)}
        onSave={(idx, event) => saveEvent(idx, event)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Удалить матч?"
        danger
        confirmLabel="Удалить"
        message="Матч будет удалён из schedule.json. Действие можно отменить через Ctrl+Z до сохранения."
        onConfirm={() => {
          if (deleting !== null) removeGame(deleting);
          setDeleting(null);
        }}
      />
    </>
  );
}

function GameModal({
  open,
  onClose,
  title,
  teams,
  initial,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  teams: any[];
  initial: GameDraft;
  onSubmit: (draft: GameDraft) => void;
}) {
  const [draft, setDraft] = useState<GameDraft>(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(initial);
      setError(null);
    }
  }, [open, initial.date, initial.home, initial.away]);

  const options = teams.map((team) => ({ value: team.id, label: team.name }));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              if (!draft.date) return setError('Укажите дату матча');
              if (!draft.home || !draft.away) return setError('Выберите обе команды');
              if (draft.home === draft.away) return setError('Команды должны быть разными');
              onSubmit(draft);
            }}
          >
            Сохранить
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Дата" error={error?.includes('дату') ? error : undefined}>
          <input
            className="input"
            type="date"
            value={draft.date}
            onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
          />
        </Field>
        <div className="form-row">
          <Field label="Хозяева">
            <Select
              value={draft.home}
              placeholder="Выберите команду"
              options={options}
              onChange={(e) => setDraft((d) => ({ ...d, home: e.target.value }))}
            />
          </Field>
          <Field label="Гости">
            <Select
              value={draft.away}
              placeholder="Выберите команду"
              options={options}
              onChange={(e) => setDraft((d) => ({ ...d, away: e.target.value }))}
            />
          </Field>
        </div>
        {error ? <span className="field-error">{error}</span> : null}
      </div>
    </Modal>
  );
}

function EventModal({
  data,
  onClose,
  onSave,
}: {
  data: { idx: number | null; event: any } | null;
  onClose: () => void;
  onSave: (idx: number | null, event: any) => void;
}) {
  const [draft, setDraft] = useState<any>(data?.event || {});
  useEffect(() => {
    if (data) setDraft(data.event);
  }, [data]);

  if (!data) return null;
  const set = (key: string, value: any) => setDraft((d: any) => ({ ...d, [key]: value }));

  return (
    <Modal
      open
      onClose={onClose}
      title={data.idx === null ? 'Новое событие' : 'Событие сезона'}
      subtitle="Пауза, турнир или сборная — в календаре и правилах сезона"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="primary" onClick={() => onSave(data.idx, draft)}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Название">
          <TextInput value={draft.title || ''} onValueChange={(v) => set('title', v)} />
        </Field>
        <div className="form-row">
          <Field label="Тип">
            <Select
              value={draft.type || 'break'}
              onChange={(e) => set('type', e.target.value)}
              options={[
                { value: 'break', label: 'Пауза' },
                { value: 'tournament', label: 'Турнир' },
                { value: 'holiday', label: 'Праздники' },
                { value: 'camp', label: 'Сбор' },
              ]}
            />
          </Field>
          <Field label="Активно">
            <Toggle checked={draft.enabled !== false} onChange={(v) => set('enabled', v)} />
          </Field>
        </div>
        <div className="form-row">
          <Field label="С">
            <input
              className="input"
              type="date"
              value={draft.from || ''}
              onChange={(e) => set('from', e.target.value)}
            />
          </Field>
          <Field label="По">
            <input className="input" type="date" value={draft.to || ''} onChange={(e) => set('to', e.target.value)} />
          </Field>
        </div>
        <Field label="Описание">
          <TextInput value={draft.note || ''} onValueChange={(v) => set('note', v)} />
        </Field>
        {draft.config && typeof draft.config === 'object' ? (
          <div className="export-note">
            <Icon name="info" size={15} />
            <span>
              Дополнительная конфигурация события ({Object.keys(draft.config).length} параметров) сохраняется
              без изменений. Отредактировать её можно в файле schedule.json.
            </span>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
