import { useMemo, useState } from 'react';
import { useEditor } from '../store';
import { TeamLogo } from '../components/shared';
import {
  Badge,
  Button,
  ColorInput,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  NumberInput,
  Panel,
  ProgressBar,
  SearchInput,
  Segmented,
  Select,
  Slider,
  TextInput,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { PlayerPanel } from '../components/PlayerPanel';
import { AddPlayerModal } from '../components/AddPlayerModal';
import { goProject } from '../router';
import {
  colorWithAlpha,
  fmtMoney,
  imageUrl,
  normalizeRef,
  payrollOf,
  uid,
  withCount,
} from '../utils';
import { extensionOf, uploadModFile } from '../assetOps';

function avgOverall(players: any[]): number {
  const values = players.map((p) => Number(p?.overall)).filter((n) => Number.isFinite(n) && n > 0);
  if (!values.length) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

export default function TeamsPage({ teamId }: { teamId?: string }) {
  if (teamId) return <TeamDetail teamId={teamId} />;
  return <TeamsGrid />;
}

function TeamsGrid() {
  const roster = useEditor((s) => s.docs.roster);
  const meta = useEditor((s) => s.meta);
  const league = roster?.league || {};
  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const [query, setQuery] = useState('');
  const [conference, setConference] = useState('');
  const [sort, setSort] = useState<'name' | 'players' | 'payroll' | 'overall'>('name');

  const conferences = useMemo(
    () => [...new Set(teams.map((t) => t?.conference).filter(Boolean))] as string[],
    [teams],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = teams.filter((team) => {
      if (conference && team.conference !== conference) return false;
      if (!q) return true;
      return [team.name, team.city, team.id, team.division, team.conference]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sort === 'players') return (b.players?.length || 0) - (a.players?.length || 0);
      if (sort === 'payroll') return payrollOf(b) - payrollOf(a);
      if (sort === 'overall') return avgOverall(b.players || []) - avgOverall(a.players || []);
      return String(a.name || '').localeCompare(String(b.name || ''), 'ru');
    });
    return sorted;
  }, [teams, query, conference, sort]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="shield" size={22} /> Команды
          </h1>
          <p className="page-sub">
            {withCount(teams.length, 'клуб', 'клуба', 'клубов')} в лиге{league.season ? ` · сезон ${league.season}` : ''}.
            Нажмите на карточку, чтобы изменить данные, логотип, тренеров и состав.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="calendar" onClick={() => meta && goProject(meta.id, 'schedule')}>
            Календарь
          </Button>
          <Button variant="primary" icon="wallet" onClick={() => meta && goProject(meta.id, 'finances')}>
            Финансы
          </Button>
        </div>
      </div>

      <div className="teams-toolbar">
        <div className="toolbar-group">
          <SearchInput value={query} onChange={setQuery} placeholder="Поиск по названию, городу, id…" />
          {conferences.length ? (
            <Select
              className="filter-select"
              value={conference}
              onChange={(e) => setConference(e.target.value)}
              placeholder="Все конференции"
              options={conferences.map((c) => ({ value: c, label: c }))}
            />
          ) : null}
        </div>
        <div className="toolbar-group">
          <Segmented
            size="sm"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'name', label: 'По названию' },
              { value: 'overall', label: 'По силе' },
              { value: 'payroll', label: 'По зарплатам' },
              { value: 'players', label: 'По составу' },
            ]}
          />
        </div>
      </div>

      {filtered.length ? (
        <div className="teams-grid">
          {filtered.map((team) => {
            const players: any[] = Array.isArray(team.players) ? team.players : [];
            const payroll = payrollOf(team);
            const cap = Number(team.salaryCap) || Number(league.salaryCap) || 0;
            const over = cap > 0 && payroll > cap;
            return (
              <article
                key={team.id}
                role="button"
                tabIndex={0}
                className="team-card"
                style={{ ['--team-color' as any]: colorWithAlpha(team.primaryColor, 0.4) }}
                onClick={() => goProject(meta!.id, 'teams', team.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    goProject(meta!.id, 'teams', team.id);
                  }
                }}
              >
                <div className="team-card-top">
                  <TeamLogo team={team} />
                  <div style={{ minWidth: 0 }}>
                    <div className="team-card-name">{team.name || team.id}</div>
                    <div className="team-card-city">
                      {team.city || '—'}
                      {team.division ? ` · дивизион ${team.division}` : ''}
                    </div>
                  </div>
                </div>
                <div className="team-card-badges">
                  {team.conference ? <Badge tone="neutral">{team.conference}</Badge> : null}
                  {team.division ? <Badge tone="neutral">{team.division}</Badge> : null}
                  {over ? <Badge tone="danger">превышение потолка</Badge> : null}
                </div>
                <div className="team-card-metrics">
                  <div className="metric">
                    <span className="metric-label">Состав</span>
                    <span className="metric-value">{players.length}</span>
                  </div>
                  <div className="metric">
                    <span className="metric-label">Средний OVR</span>
                    <span className="metric-value">{avgOverall(players) || '—'}</span>
                  </div>
                  <div className="metric">
                    <span className="metric-label">Ведомость</span>
                    <span className="metric-value" style={{ color: over ? 'var(--danger)' : undefined }}>
                      {fmtMoney(payroll)}
                    </span>
                  </div>
                </div>
                <div className="team-card-cap">
                  <div className="team-card-cap-row">
                    <span>{cap ? `${Math.round((payroll / cap) * 100)}% потолка` : 'потолок не задан'}</span>
                    <span>{cap ? fmtMoney(cap) : ''}</span>
                  </div>
                  <ProgressBar value={payroll} max={cap || 1} tone={over ? 'danger' : 'accent'} height={5} />
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="shield"
          title="Команды не найдены"
          description="Измените поисковый запрос или фильтр конференции."
        />
      )}
    </>
  );
}

function CoachCard({ teamId, coach }: { teamId: string; coach: any }) {
  const edit = useEditor((s) => s.edit);
  const meta = useEditor((s) => s.meta);
  const notify = useEditor((s) => s.notify);
  const [expanded, setExpanded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const photo = imageUrl(meta?.id || '', coach.face);

  const update = (recipe: (coach: any) => void, key: string) =>
    edit(
      'roster',
      (draft: any) => {
        const team = draft.teams?.find((t: any) => t?.id === teamId);
        const target = team?.coaches?.find((c: any) => c?.id === coach.id);
        if (target) recipe(target);
      },
      { coalesceKey: `${coach.id}:${key}` },
    );

  const removeCoach = () =>
    edit('roster', (draft: any) => {
      const team = draft.teams?.find((t: any) => t?.id === teamId);
      if (!team?.coaches) return;
      const idx = team.coaches.findIndex((c: any) => c?.id === coach.id);
      if (idx >= 0) team.coaches.splice(idx, 1);
    });

  const ratings = ['attack', 'defense', 'special', 'development', 'motivation'];
  const ratingLabels: Record<string, string> = {
    attack: 'Атака',
    defense: 'Оборона',
    special: 'Спецбригады',
    development: 'Развитие',
    motivation: 'Мотивация',
  };

  return (
    <div className="coach-card">
      <div className="coach-head">
        {photo && !imgFailed ? (
          <img className="coach-avatar" src={photo} alt="" onError={() => setImgFailed(true)} />
        ) : (
          <div className="coach-avatar" style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
            <Icon name="user" size={18} />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="coach-name">{coach.name || 'Без имени'}</div>
          <div className="coach-role">
            {coach.role === 'head' ? 'Главный тренер' : coach.role === 'assistant' ? 'Ассистент' : coach.role || 'Тренер'}
            {coach.label ? ` · ${coach.label}` : ''}
          </div>
        </div>
        <IconButton icon={expanded ? 'chevronDown' : 'chevronRight'} label="Подробнее" size="sm" onClick={() => setExpanded((v) => !v)} />
      </div>

      <div className="coach-ratings">
        {ratings.map((key) => {
          const value = Number(coach[key] ?? 0);
          return (
            <div className="coach-rating" key={key}>
              <div className="coach-rating-label">
                <span>{ratingLabels[key]}</span>
                <b>{value || '—'}</b>
              </div>
              <ProgressBar value={value} max={99} height={4} tone={value >= 85 ? 'success' : 'accent'} />
            </div>
          );
        })}
      </div>

      {expanded ? (
        <>
          <div className="form-grid form-grid-2">
            <Field label="Имя">
              <TextInput value={coach.name || ''} onValueChange={(v) => update((c) => { c.name = v; }, 'name')} />
            </Field>
            <Field label="Роль">
              <Select
                value={coach.role || 'assistant'}
                onChange={(e) => update((c) => { c.role = e.target.value; }, 'role')}
                options={[
                  { value: 'head', label: 'Главный тренер' },
                  { value: 'assistant', label: 'Ассистент' },
                  { value: 'goalie', label: 'Тренер вратарей' },
                  { value: 'development', label: 'Тренер по развитию' },
                ]}
              />
            </Field>
            <Field label="Профиль">
              <Select
                value={coach.profile || ''}
                placeholder="Не задан"
                onChange={(e) => update((c) => { c.profile = e.target.value; }, 'profile')}
                options={[
                  { value: 'attack', label: 'Атакующий' },
                  { value: 'defense', label: 'Оборонительный' },
                  { value: 'balanced', label: 'Сбалансированный' },
                  { value: 'development', label: 'Развивающий' },
                ]}
              />
            </Field>
            <Field label="Зарплата, ₽">
              <NumberInput
                value={coach.salary}
                step={100000}
                suffix="₽"
                onValueChange={(v) => update((c) => { c.salary = v ?? 0; }, 'salary')}
              />
            </Field>
          </div>
          <div className="skill-list">
            {ratings.map((key) => (
              <div className="skill-row" key={key}>
                <span className="skill-name">{ratingLabels[key]}</span>
                <Slider
                  value={Number(coach[key] ?? 0)}
                  min={1}
                  max={99}
                  onChange={(value) => update((c) => { c[key] = value; }, key)}
                />
                <span className="skill-value">{coach[key] ?? '—'}</span>
              </div>
            ))}
          </div>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-key">ID</span>
              <span className="kv-value mono">{coach.id}</span>
            </div>
            {coach.snapshot ? (
              <div className="kv-row">
                <span className="kv-key">Срез</span>
                <span className="kv-value">{coach.snapshot}</span>
              </div>
            ) : null}
          </div>
          <div className="inline-actions">
            <Button
              variant="danger"
              size="sm"
              icon="trash"
              onClick={() => {
                removeCoach();
                notify('success', 'Тренер удалён');
              }}
            >
              Удалить тренера
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon="user"
              onClick={() =>
                update((c) => {
                  c.acting = !c.acting;
                }, 'acting')
              }
            >
              {coach.acting ? 'И.о. снять' : 'И.о.'}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function TeamDetail({ teamId }: { teamId: string }) {
  const roster = useEditor((s) => s.docs.roster);
  const meta = useEditor((s) => s.meta);
  const edit = useEditor((s) => s.edit);
  const notify = useEditor((s) => s.notify);
  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const team = teams.find((t) => t?.id === teamId);
  const league = roster?.league || {};
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInput = useMemo(() => ({ current: null as HTMLInputElement | null }), []);

  if (!team || !meta) {
    return (
      <EmptyState
        icon="alert"
        title="Команда не найдена"
        description="Возможно, команда была удалена из roster.json."
        action={
          <Button variant="primary" icon="arrowLeft" onClick={() => goProject(meta?.id || '', 'teams')}>
            К списку команд
          </Button>
        }
      />
    );
  }

  const players: any[] = Array.isArray(team.players) ? team.players : [];
  const payroll = payrollOf(team);
  const cap = Number(team.salaryCap) || Number(league.salaryCap) || 0;
  const over = cap > 0 && payroll > cap;
  const coaches: any[] = Array.isArray(team.coaches) ? team.coaches : [];

  const updateTeam = (recipe: (team: any) => void, key: string) =>
    edit(
      'roster',
      (draft: any) => {
        const target = draft.teams?.find((t: any) => t?.id === teamId);
        if (target) recipe(target);
      },
      { coalesceKey: `team:${teamId}:${key}` },
    );

  const handleLogo = async (file: File) => {
    setUploadingLogo(true);
    try {
      const ext = extensionOf(file, 'png');
      const rel = `logos/${teamId}.${ext}`;
      await uploadModFile(rel, file);
      updateTeam((t) => {
        t.logo = rel;
      }, 'logo');
      notify('success', 'Логотип обновлён');
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось загрузить логотип');
    } finally {
      setUploadingLogo(false);
    }
  };

  const removePlayer = (id: string) =>
    edit('roster', (draft: any) => {
      const target = draft.teams?.find((t: any) => t?.id === teamId);
      if (!target?.players) return;
      const idx = target.players.findIndex((p: any) => p?.id === id);
      if (idx >= 0) target.players.splice(idx, 1);
    });

  const addCoach = () => {
    const id = `${teamId}-coach-${Math.random().toString(36).slice(2, 6)}`;
    edit('roster', (draft: any) => {
      const target = draft.teams?.find((t: any) => t?.id === teamId);
      if (!target) return;
      target.coaches = target.coaches || [];
      target.coaches.push({
        id,
        name: 'Новый тренер',
        role: target.coaches.some((c: any) => c.role === 'head') ? 'assistant' : 'head',
        profile: 'balanced',
        label: 'Сбалансированный',
        attack: 70,
        defense: 70,
        special: 70,
        development: 70,
        motivation: 70,
        salary: 5000000,
        fictional: true,
      });
    });
    notify('success', 'Тренер добавлен — раскройте карточку для настройки');
  };

  const logoRef = normalizeRef(team.logo);
  const addPlayer = (values: {
    name: string;
    position: string;
    number: string;
    age: string;
    overall: string;
    salary: string;
    years: string;
  }) => {
    const id = uid(`${teamId}-p`);
    const position = values.position || 'Ц';
    const goalie = position === 'В';
    const skills = goalie
      ? { reflexes: 70, positioning: 70, reboundControl: 70, puckHandling: 70, endurance: 70 }
      : { skating: 70, shooting: 70, passing: 70, puckControl: 70, checking: 70, defense: 70 };
    const overall = Number(values.overall) || 70;
    const player: any = {
      id,
      name: values.name.trim() || 'Новый игрок',
      position,
      age: Number(values.age) || 22,
      height: 185,
      weight: 85,
      number: Number(values.number) || players.length + 1,
      country: 'Россия',
      overall,
      potential: overall,
      skills,
      contract: { salary: Number(values.salary) || 5000000, years: Number(values.years) || 1 },
      face: './portraits/default.png',
      seasonStats: { games: 0, clubs: [teamId] },
    };
    edit('roster', (draft: any) => {
      const target = draft.teams?.find((t: any) => t?.id === teamId);
      if (!target) return;
      target.players = target.players || [];
      target.players.push(player);
    });
    setAddOpen(false);
    setPlayerId(id);
    notify('success', `${player.name} добавлен в состав`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <Button
            variant="ghost"
            size="sm"
            icon="arrowLeft"
            onClick={() => goProject(meta.id, 'teams')}
            style={{ marginBottom: 8, marginLeft: -6 }}
          >
            Все команды
          </Button>
          <h1 className="page-title">
            <TeamLogo team={team} size="sm" /> {team.name || team.id}
          </h1>
          <p className="page-sub">
            {[team.city, team.conference, team.division ? `дивизион ${team.division}` : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="shirt" onClick={() => goProject(meta.id, 'uniforms', teamId)}>
            Форма
          </Button>
          <Button variant="secondary" icon="calendar" onClick={() => goProject(meta.id, 'schedule', teamId)}>
            Календарь
          </Button>
          <Button variant="primary" icon="user" onClick={() => setPlayerId(players[0]?.id || null)} disabled={!players.length}>
            Открыть игрока
          </Button>
        </div>
      </div>

      <div
        className="team-hero"
        style={{
          ['--team-color' as any]: colorWithAlpha(team.primaryColor, 0.55),
          ['--team-color-2' as any]: colorWithAlpha(team.secondaryColor, 0.35),
        }}
      >
        <TeamLogo team={team} size="lg" />
        <div className="team-hero-main">
          <div className="team-hero-name">{team.name}</div>
          <div className="team-hero-sub">
            {team.city || 'Город не указан'} · бюджет {fmtMoney(team.budget)}
          </div>
          <div className="overview-meta">
            {team.conference ? <Badge tone="accent">{team.conference}</Badge> : null}
            {team.division ? <Badge tone="violet">{team.division}</Badge> : null}
            {over ? <Badge tone="danger">превышение потолка</Badge> : <Badge tone="success">в рамках потолка</Badge>}
          </div>
        </div>
        <div className="team-hero-stats">
          <div className="team-hero-stat">
            <span>Игроки</span>
            <strong>{players.length}</strong>
          </div>
          <div className="team-hero-stat">
            <span>Средний OVR</span>
            <strong>{avgOverall(players) || '—'}</strong>
          </div>
          <div className="team-hero-stat">
            <span>Ведомость</span>
            <strong style={{ color: over ? 'var(--danger)' : undefined }}>{fmtMoney(payroll)}</strong>
          </div>
          <div className="team-hero-stat">
            <span>Потолок</span>
            <strong>{fmtMoney(cap)}</strong>
          </div>
        </div>
      </div>

      <div className="team-layout">
        <div className="stack">
          <Panel title="Данные команды" subtitle="Отображается в игре и интерфейсе" icon="shield">
            <div className="form-stack">
              <Field label="Название">
                <TextInput value={team.name || ''} onValueChange={(v) => updateTeam((t) => { t.name = v; }, 'name')} />
              </Field>
              <div className="form-row">
                <Field label="Город">
                  <TextInput value={team.city || ''} onValueChange={(v) => updateTeam((t) => { t.city = v; }, 'city')} />
                </Field>
                <Field label="Дивизион">
                  <TextInput
                    value={team.division || ''}
                    onValueChange={(v) => updateTeam((t) => { t.division = v; }, 'division')}
                  />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Конференция">
                  <TextInput
                    value={team.conference || ''}
                    onValueChange={(v) => updateTeam((t) => { t.conference = v; }, 'conference')}
                  />
                </Field>
                <Field label="Бюджет, ₽">
                  <NumberInput
                    value={team.budget}
                    step={1000000}
                    suffix="₽"
                    onValueChange={(v) => updateTeam((t) => { t.budget = v ?? 0; }, 'budget')}
                  />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Основной цвет">
                  <ColorInput
                    value={team.primaryColor || '#1a2432'}
                    onChange={(v) => updateTeam((t) => { t.primaryColor = v; }, 'primaryColor')}
                  />
                </Field>
                <Field label="Второй цвет">
                  <ColorInput
                    value={team.secondaryColor || '#ffffff'}
                    onChange={(v) => updateTeam((t) => { t.secondaryColor = v; }, 'secondaryColor')}
                  />
                </Field>
              </div>
              <div className="divider" />
              <div className="face-actions">
                <TeamLogo team={team} size="lg" />
                <div style={{ flex: 1, minWidth: 170 }}>
                  <Field label="Логотип (путь в моде)">
                    <TextInput
                      value={team.logo || ''}
                      mono
                      onValueChange={(v) => updateTeam((t) => { t.logo = v; }, 'logo')}
                      placeholder="logos/team.png"
                    />
                  </Field>
                  <div className="inline-actions" style={{ marginTop: 8 }}>
                    <input
                      ref={(node) => {
                        logoInput.current = node;
                      }}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleLogo(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="upload"
                      loading={uploadingLogo}
                      onClick={() => logoInput.current?.click()}
                    >
                      Заменить логотип
                    </Button>
                    {logoRef ? (
                      <a className="btn btn-ghost btn-sm" href={imageUrl(meta.id, logoRef) || undefined} target="_blank" rel="noreferrer">
                        <Icon name="external" size={14} /> Открыть
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
              <details className="advanced">
                <summary>Идентификатор и служебные поля</summary>
                <div style={{ paddingTop: 10 }} className="form-stack">
                  <Field
                    label="ID команды"
                    hint="Используется в календаре и формах — меняйте только вместе с ссылками"
                  >
                    <TextInput
                      value={team.id || ''}
                      mono
                      onValueChange={(v) => updateTeam((t) => { t.id = v; }, 'id')}
                    />
                  </Field>
                  <div className="kv-list">
                    <div className="kv-row">
                      <span className="kv-key">salaryBudget</span>
                      <span className="kv-value">{fmtMoney(team.salaryBudget)}</span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-key">salaryCap</span>
                      <span className="kv-value">{fmtMoney(team.salaryCap)}</span>
                    </div>
                  </div>
                </div>
              </details>
            </div>
          </Panel>

          <Panel
            title="Зарплатная ведомость"
            subtitle="Сумма контрактов игроков команды"
            icon="wallet"
            actions={
              <Button variant="ghost" size="sm" icon="wallet" onClick={() => goProject(meta.id, 'finances')}>
                Все финансы
              </Button>
            }
          >
            <div className="form-stack">
              <div className="cap-labels">
                <span>{fmtMoney(payroll)}</span>
                <span className={over ? 'cap-over' : undefined}>
                  {cap ? fmtMoney(cap) : 'потолок не задан'}
                </span>
              </div>
              <ProgressBar value={payroll} max={cap || 1} tone={over ? 'danger' : 'success'} height={9} />
              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-key">Свободно под потолком</span>
                  <span className="kv-value" style={{ color: cap - payroll < 0 ? 'var(--danger)' : undefined }}>
                    {fmtMoney(cap - payroll)}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Средняя зарплата</span>
                  <span className="kv-value">
                    {fmtMoney(players.length ? payroll / players.length : 0)}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Бюджет клуба</span>
                  <span className="kv-value">{fmtMoney(team.budget)}</span>
                </div>
              </div>
            </div>
          </Panel>
        </div>

        <div className="stack" style={{ minWidth: 0 }}>
          <Panel
            title="Тренерский штаб"
            subtitle={`${coaches.length} специалистов`}
            icon="user"
            actions={
              <Button variant="secondary" size="sm" icon="plus" onClick={addCoach}>
                Добавить
              </Button>
            }
            bodyClassName="panel-body"
          >
            {coaches.length ? (
              <div className="stack" style={{ gap: 10 }}>
                {coaches.map((coach) => (
                  <CoachCard key={coach.id} teamId={teamId} coach={coach} />
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon="user"
                title="Тренеров нет"
                description="Добавьте главного тренера и ассистентов."
                action={
                  <Button variant="secondary" size="sm" icon="plus" onClick={addCoach}>
                    Добавить тренера
                  </Button>
                }
              />
            )}
          </Panel>

          <Panel
            title="Состав"
            subtitle={`${withCount(players.length, 'игрок', 'игрока', 'игроков')} · ${fmtMoney(payroll)}`}
            icon="users"
            flush
            actions={
              <Button variant="primary" size="sm" icon="plus" onClick={() => setAddOpen(true)}>
                Новый игрок
              </Button>
            }
          >
            {players.length ? (
              <div className="table-wrap">
                <table className="data-table data-table-cards">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>№</th>
                      <th>Игрок</th>
                      <th>Позиция</th>
                      <th className="num">Возраст</th>
                      <th className="num">OVR</th>
                      <th className="num">Потенциал</th>
                      <th className="num">Зарплата</th>
                      <th className="num">Лет</th>
                      <th style={{ width: 76 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {players.map((player) => (
                      <tr key={player.id} className="is-clickable" onClick={() => setPlayerId(player.id)}>
                        <td className="num cell-number" data-label="№">
                          <span className="tnum">{player.number ?? '—'}</span>
                        </td>
                        <td className="cell-main">
                          <div className="player-cell">
                            <span className="player-name">{player.name || player.id}</span>
                            {player.inVhl ? <Badge tone="violet">ВХЛ</Badge> : null}
                          </div>
                        </td>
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
                        <td className="num salary" data-label="Зарплата">{fmtMoney(player.contract?.salary)}</td>
                        <td className="num cell-secondary" data-label="Лет">{player.contract?.years ?? '—'}</td>
                        <td className="cell-actions">
                          <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                            <IconButton icon="edit" label="Открыть" size="sm" onClick={() => setPlayerId(player.id)} />
                            <IconButton
                              icon="trash"
                              label="Удалить игрока"
                              size="sm"
                              onClick={() => setConfirmRemove(player.id)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon="users"
                title="Состав пуст"
                description="Добавьте игроков, чтобы команда могла играть матчи."
                action={
                  <Button variant="primary" size="sm" icon="plus" onClick={() => setAddOpen(true)}>
                    Добавить игрока
                  </Button>
                }
              />
            )}
            <div className="table-foot">
              <span>
                Средний OVR: <b style={{ color: 'var(--text-soft)' }}>{avgOverall(players) || '—'}</b>
              </span>
              <span>
                Вратарей:{' '}
                <b style={{ color: 'var(--text-soft)' }}>
                  {players.filter((p) => p.position === 'В' || p.position === 'G').length}
                </b>
              </span>
            </div>
          </Panel>
        </div>
      </div>

      {playerId ? (
        <PlayerPanel teamId={teamId} playerId={playerId} onClose={() => setPlayerId(null)} />
      ) : null}

      <AddPlayerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        teams={[{ id: teamId, name: team.name || teamId }]}
        defaultTeamId={teamId}
        onSubmit={addPlayer}
      />

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        title="Удалить игрока из состава?"
        danger
        confirmLabel="Удалить"
        message="Игрок будет удалён из roster.json. Действие можно отменить через Ctrl+Z до сохранения."
        onConfirm={() => {
          if (confirmRemove) removePlayer(confirmRemove);
          setConfirmRemove(null);
        }}
      />
    </>
  );
}
