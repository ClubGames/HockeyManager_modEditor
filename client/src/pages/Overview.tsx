import { useMemo } from 'react';
import { useEditor } from '../store';
import type { CheckItem } from '../types';
import {
  colorWithAlpha,
  fmtBytes,
  fmtDateTime,
  fmtMoney,
  fmtNumber,
  imageUrl,
  payrollOf,
  withCount,
} from '../utils';
import { Badge, Button, Field, Panel, ProgressBar, Stat, TextInput, Textarea } from '../components/ui';
import { Icon } from '../components/Icon';
import { ScalarFields } from '../components/ScalarFields';
import { TeamLogo } from '../components/shared';

export default function OverviewPage({
  onNavigate,
  checks,
}: {
  onNavigate: (page: string, param?: string) => void;
  checks: CheckItem[];
}) {
  const meta = useEditor((s) => s.meta);
  const projectId = useEditor((s) => s.projectId);
  const docs = useEditor((s) => s.docs);
  const files = useEditor((s) => s.files);
  const paths = useEditor((s) => s.paths);
  const edit = useEditor((s) => s.edit);

  const mod = docs.mod || {};
  const roster = docs.roster || {};
  const league = roster.league || {};
  const teams: any[] = Array.isArray(roster.teams) ? roster.teams : [];
  const players = useMemo(
    () => teams.flatMap((team) => (Array.isArray(team.players) ? team.players : [])),
    [teams],
  );

  const metrics = useMemo(() => {
    const overalls = players
      .map((p) => Number(p?.overall))
      .filter((n) => Number.isFinite(n) && n > 0);
    const payroll = teams.reduce((sum, team) => sum + payrollOf(team), 0);
    const cap = Number(league.salaryCap) || 0;
    const avgOvr = overalls.length ? Math.round(overalls.reduce((a, b) => a + b, 0) / overalls.length) : 0;
    const overCap = cap
      ? teams.filter((team) => payrollOf(team) > (Number(team.salaryCap) || cap)).length
      : 0;
    const logoFiles = files.filter((f) => /\/logos?\//i.test(`/${f.path}`) || /(^|\/)logos?\//i.test(f.path));
    const portraitFiles = files.filter((f) => /portraits?\//i.test(f.path));
    const docsFiles = files.filter((f) => /\.(md|txt)$/i.test(f.path));
    return { avgOvr, payroll, cap, overCap, logoFiles, portraitFiles, docsFiles };
  }, [players, teams, league.salaryCap, files]);

  const cover = imageUrl(projectId || '', meta?.cover);
  const accent = teams[0]?.primaryColor || meta?.accent || '#56d8ff';
  const secondary = teams[0]?.secondaryColor || '#ff7a45';

  const setMod = (key: string, value: any) =>
    edit('mod', (draft: any) => {
      draft[key] = value;
    }, { coalesceKey: `mod:${key}` });

  const setLeague = (key: string, value: any) =>
    edit('roster', (draft: any) => {
      if (!draft.league || typeof draft.league !== 'object') draft.league = {};
      draft.league[key] = value;
    }, { coalesceKey: `league:${key}` });

  if (!meta) return null;

  const errors = checks.filter((c) => c.severity === 'error');
  const warnings = checks.filter((c) => c.severity === 'warning');

  const modExtra = Object.keys(mod).filter(
    (key) => !['name', 'description', 'author', 'version', 'roster', 'schedule', 'uniforms'].includes(key),
  );
  const leaguePrimary = [
    'name',
    'season',
    'gamesPerTeam',
    'salaryCap',
    'salaryFloor',
    'farm',
    'rosterSnapshot',
    'financialSnapshot',
  ];
  const leagueExtra = Object.keys(league).filter((key) => !leaguePrimary.includes(key));

  return (
    <>
      <div
        className="overview-hero"
        style={{
          background: `linear-gradient(120deg, ${colorWithAlpha(accent, 0.22)}, transparent 60%), linear-gradient(180deg, rgba(20,29,40,.9), rgba(9,14,20,.95))`,
        }}
      >
        <div
          className="overview-hero-bg"
          style={{
            background: `radial-gradient(600px 260px at 12% -30%, ${colorWithAlpha(accent, 0.5)}, transparent 70%), radial-gradient(500px 240px at 92% 120%, ${colorWithAlpha(secondary, 0.28)}, transparent 70%)`,
          }}
        />
        <div className="overview-cover">
          {cover ? (
            <img src={cover} alt="" />
          ) : (
            <span className="overview-cover-fallback">{meta.name.slice(0, 1)}</span>
          )}
        </div>
        <div className="overview-headline">
          <h1 className="overview-title">{mod.name || meta.name}</h1>
          {mod.description ? <p className="overview-desc">{mod.description}</p> : null}
          <div className="overview-meta">
            {mod.version ? <Badge tone="accent">v{mod.version}</Badge> : <Badge tone="warning">без версии</Badge>}
            {mod.author ? <Badge tone="neutral">{mod.author}</Badge> : null}
            {league.season ? <Badge tone="violet">Сезон {league.season}</Badge> : null}
            {league.farm ? <Badge tone="neutral">Фарм: {league.farm}</Badge> : null}
            <Badge tone="neutral">
              {fmtDateTime(meta.updatedAt)}
            </Badge>
          </div>
        </div>
        <div className="overview-hero-actions">
          <Button variant="secondary" icon="folder" onClick={() => onNavigate('files')}>
            Файлы
          </Button>
          <Button variant="secondary" icon="checkCircle" onClick={() => onNavigate('checks')}>
            Проверка
          </Button>
        </div>
      </div>

      <div className="stats-row">
        <Stat label="Команды" value={fmtNumber(teams.length)} icon="shield" hint={`${withCount(players.length, 'игрок', 'игрока', 'игроков')} в составах`} />
        <Stat
          label="Средний рейтинг"
          value={metrics.avgOvr || '—'}
          icon="star"
          tone="accent"
          hint={metrics.avgOvr ? 'по всем игрокам' : 'нет данных'}
        />
        <Stat
          label="Зарплатная ведомость"
          value={fmtMoney(metrics.payroll)}
          icon="wallet"
          tone={metrics.overCap ? 'warning' : 'success'}
          hint={metrics.overCap ? `превышение в ${withCount(metrics.overCap, 'клубе', 'клубах', 'клубах')}` : 'в рамках потолка'}
        />
        <Stat label="Файлы проекта" value={fmtNumber(files.length)} icon="layers" hint={fmtBytes(meta.bytes)} />
        <Stat
          label="Проверка"
          value={errors.length ? `${errors.length} ошиб.` : warnings.length ? `${warnings.length} предупр.` : 'ОК'}
          icon={errors.length ? 'alert' : 'checkCircle'}
          tone={errors.length ? 'danger' : warnings.length ? 'warning' : 'success'}
          hint={errors.length ? 'требует внимания' : 'мод корректен'}
        />
      </div>

      <div className="overview-grid">
        <div className="stack">
          <Panel
            title="Описание мода"
            subtitle="mod.json — имя, автор и версия сборки"
            icon="edit"
            actions={<Badge tone="neutral" className="mono">{paths?.mod || 'mod.json'}</Badge>}
          >
            <div className="form-stack">
              <Field label="Название">
                <TextInput value={mod.name || ''} onValueChange={(v) => setMod('name', v)} placeholder="Название мода" />
              </Field>
              <div className="form-row">
                <Field label="Автор">
                  <TextInput
                    value={mod.author ?? ''}
                    onValueChange={(v) => setMod('author', v)}
                    placeholder="Не указан"
                  />
                </Field>
                <Field label="Версия">
                  <TextInput value={mod.version ?? ''} onValueChange={(v) => setMod('version', v)} placeholder="1.0" />
                </Field>
              </div>
              <Field label="Описание">
                <Textarea
                  value={mod.description || ''}
                  rows={4}
                  onValueChange={(v) => setMod('description', v)}
                  placeholder="Коротко расскажите, что меняет мод"
                />
              </Field>
              {modExtra.length ? (
                <details className="advanced">
                  <summary>Дополнительные поля mod.json ({modExtra.length})</summary>
                  <div style={{ paddingTop: 12 }}>
                    <ScalarFields data={mod} exclude={['name', 'description', 'author', 'version', 'roster', 'schedule', 'uniforms']} onChange={setMod} />
                  </div>
                </details>
              ) : null}
            </div>
          </Panel>

          <Panel
            title="Структура мода"
            subtitle="Как файлы связаны между собой"
            icon="layers"
            actions={
              <Button variant="ghost" size="sm" icon="folder" onClick={() => onNavigate('files')}>
                Открыть файлы
              </Button>
            }
          >
            <div className="kv-list">
              {[
                ['Описание', paths?.mod],
                ['Составы', paths?.roster],
                ['Календарь', paths?.schedule],
                ['Формы', paths?.uniforms],
              ].map(([label, value]) => (
                <div className="kv-row" key={String(label)}>
                  <span className="kv-key">{label}</span>
                  <span className={value ? 'kv-value mono' : 'kv-value muted'}>
                    {value || 'не подключено'}
                  </span>
                </div>
              ))}
              <div className="kv-row">
                <span className="kv-key">Папка мода</span>
                <span className="kv-value mono">{meta.root || '/'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Исходный архив</span>
                <span className="kv-value mono">{meta.sourceName || '—'}</span>
              </div>
            </div>
          </Panel>

          <Panel title="Логотипы команд" subtitle="Ассеты из папки logos" icon="image">
            {metrics.logoFiles.length ? (
              <>
                <div className="logo-marquee">
                  {teams.slice(0, 24).map((team) => (
                    <TeamLogo key={team.id} team={team} size="sm" />
                  ))}
                </div>
                <p className="help-text" style={{ marginTop: 12 }}>
                  {withCount(metrics.logoFiles.length, 'файл логотипа', 'файла логотипов', 'файлов логотипов')} ·{' '}
                  {withCount(metrics.portraitFiles.length, 'портрет', 'портрета', 'портретов')}. Заменить логотип можно
                  на странице команды, портрет — в карточке игрока.
                </p>
              </>
            ) : (
              <p className="help-text">В проекте не найдено папки logos. Добавьте её через раздел «Файлы».</p>
            )}
          </Panel>
        </div>

        <div className="stack">
          <Panel
            title="Лига"
            subtitle="Параметры сезона из roster.json"
            icon="flag"
            actions={
              <Button variant="ghost" size="sm" icon="wallet" onClick={() => onNavigate('finances')}>
                Финансы
              </Button>
            }
          >
            <div className="form-stack">
              <div className="form-row">
                <Field label="Название лиги">
                  <TextInput value={league.name || ''} onValueChange={(v) => setLeague('name', v)} />
                </Field>
                <Field label="Сезон">
                  <TextInput value={league.season || ''} onValueChange={(v) => setLeague('season', v)} />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Матчей за команду" hint="gamesPerTeam">
                  <TextInput
                    value={String(league.gamesPerTeam ?? '')}
                    onValueChange={(v) => setLeague('gamesPerTeam', Number(v) || 0)}
                    mono
                  />
                </Field>
                <Field label="Фарм-лига">
                  <TextInput value={league.farm || ''} onValueChange={(v) => setLeague('farm', v)} />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Потолок зарплат" hint="salaryCap">
                  <TextInput
                    value={String(league.salaryCap ?? '')}
                    onValueChange={(v) => setLeague('salaryCap', Number(v.replace(/\D/g, '')) || 0)}
                    mono
                  />
                </Field>
                <Field label="Минимум зарплат" hint="salaryFloor">
                  <TextInput
                    value={String(league.salaryFloor ?? '')}
                    onValueChange={(v) => setLeague('salaryFloor', Number(v.replace(/\D/g, '')) || 0)}
                    mono
                  />
                </Field>
              </div>
              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-key">Снимок составов</span>
                  <span className="kv-value">{league.rosterSnapshot || '—'}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Снимок финансов</span>
                  <span className="kv-value">{league.financialSnapshot || '—'}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Свободные агенты</span>
                  <span className="kv-value">
                    {withCount(Array.isArray(roster.freeAgents) ? roster.freeAgents.length : 0, 'игрок', 'игрока', 'игроков')}
                    {Array.isArray(roster.freeCoaches) && roster.freeCoaches.length
                      ? ` · ${withCount(roster.freeCoaches.length, 'тренер', 'тренера', 'тренеров')}`
                      : ''}
                  </span>
                </div>
              </div>
              {leagueExtra.length ? (
                <details className="advanced">
                  <summary>Все параметры лиги ({leagueExtra.length})</summary>
                  <div style={{ paddingTop: 12 }}>
                    <ScalarFields data={league} order={leagueExtra} exclude={leaguePrimary} onChange={setLeague} />
                  </div>
                </details>
              ) : null}
            </div>
          </Panel>

          <Panel
            title="Состояние мода"
            subtitle="Быстрая сводка проверки"
            icon="pulse"
            actions={
              <Button variant="ghost" size="sm" icon="arrowRight" onClick={() => onNavigate('checks')}>
                Подробно
              </Button>
            }
          >
            {checks.length === 0 ? (
              <div className="inline-actions">
                <Badge tone="success">
                  <Icon name="check" size={13} /> Проблем не найдено
                </Badge>
              </div>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {errors.slice(0, 3).map((check) => (
                  <div key={check.id} className="check-item check-error" style={{ marginBottom: 0 }}>
                    <span className="check-icon">
                      <Icon name="alert" size={15} />
                    </span>
                    <div className="check-content">
                      <div className="check-title">{check.title}</div>
                      <div className="check-detail">{check.detail}</div>
                    </div>
                  </div>
                ))}
                {warnings.slice(0, 3).map((check) => (
                  <div key={check.id} className="check-item check-warning" style={{ marginBottom: 0 }}>
                    <span className="check-icon">
                      <Icon name="alert" size={15} />
                    </span>
                    <div className="check-content">
                      <div className="check-title">{check.title}</div>
                      <div className="check-detail">{check.detail}</div>
                    </div>
                  </div>
                ))}
                {!errors.length && !warnings.length ? (
                  <p className="help-text">Есть только информационные замечания — мод можно экспортировать.</p>
                ) : null}
              </div>
            )}
          </Panel>

          <Panel title="Зарплаты и потолок" subtitle="Сумма контрактов всех клубов" icon="wallet">
            <div className="form-stack">
              <div>
                <div className="cap-labels" style={{ marginBottom: 6 }}>
                  <span>{fmtMoney(metrics.payroll)}</span>
                  <span>{metrics.cap ? fmtMoney(metrics.cap) : 'потолок не задан'}</span>
                </div>
                <ProgressBar
                  value={metrics.payroll}
                  max={metrics.cap || 1}
                  tone={metrics.overCap ? 'danger' : 'success'}
                  height={9}
                />
              </div>
              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-key">Всего контрактов</span>
                  <span className="kv-value">
                    {players.filter((p: any) => Number(p?.contract?.salary) > 0).length} из {players.length}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Документов README</span>
                  <span className="kv-value">{metrics.docsFiles.length}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Средняя зарплата</span>
                  <span className="kv-value">
                    {fmtMoney(
                      players.length
                        ? players.reduce((sum: number, p: any) => sum + (Number(p?.contract?.salary) || 0), 0) /
                            players.length
                        : 0,
                    )}
                  </span>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
