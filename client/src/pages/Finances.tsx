import { useMemo, useState } from 'react';
import { useEditor } from '../store';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Modal,
  NumberInput,
  Panel,
  ProgressBar,
  SearchInput,
  Stat,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { TeamLogo } from '../components/shared';
import { ScalarFields } from '../components/ScalarFields';
import { fmtMoney, fmtNumber, payrollOf, withCount } from '../utils';

export default function FinancesPage() {
  const roster = useEditor((s) => s.docs.roster);
  const edit = useEditor((s) => s.edit);
  const notify = useEditor((s) => s.notify);
  const [query, setQuery] = useState('');
  const [editTeamId, setEditTeamId] = useState<string | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);

  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const league = roster?.league || {};
  const leagueCap = Number(league.salaryCap) || 0;
  const leagueFloor = Number(league.salaryFloor) || 0;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return teams
      .map((team) => {
        const payroll = payrollOf(team);
        const cap = Number(team.salaryCap) || leagueCap;
        const budget = Number(team.budget) || 0;
        const salaryBudget = Number(team.salaryBudget) || 0;
        return { team, payroll, cap, budget, salaryBudget, delta: cap - payroll };
      })
      .filter(({ team }) => !q || String(team.name || team.id).toLowerCase().includes(q))
      .sort((a, b) => b.payroll - a.payroll);
  }, [teams, leagueCap, query]);

  const totals = useMemo(() => {
    const payroll = teams.reduce((sum, team) => sum + payrollOf(team), 0);
    const budget = teams.reduce((sum, team) => sum + (Number(team.budget) || 0), 0);
    const caps = teams.reduce((sum, team) => sum + (Number(team.salaryCap) || leagueCap), 0);
    const over = teams.filter((team) => payrollOf(team) > (Number(team.salaryCap) || leagueCap || Infinity)).length;
    const under = leagueFloor
      ? teams.filter((team) => {
          const payroll = payrollOf(team);
          return payroll > 0 && payroll < leagueFloor;
        }).length
      : 0;
    return { payroll, budget, caps, over, under };
  }, [teams, leagueCap, leagueFloor]);

  const setLeague = (key: string, value: any) =>
    edit('roster', (draft: any) => {
      if (!draft.league || typeof draft.league !== 'object') draft.league = {};
      draft.league[key] = value;
    }, { coalesceKey: `league:${key}` });

  const editingTeam = teams.find((team) => team.id === editTeamId) || null;

  const updateTeam = (key: string, value: any) =>
    edit('roster', (draft: any) => {
      const team = draft.teams?.find((t: any) => t?.id === editTeamId);
      if (team) team[key] = value;
    }, { coalesceKey: `finance:${editTeamId}:${key}` });

  const syncCaps = () => {
    if (!leagueCap) return;
    edit('roster', (draft: any) => {
      for (const team of draft.teams || []) {
        team.salaryCap = leagueCap;
        if (team.financials && typeof team.financials === 'object') {
          team.financials.salaryCap = leagueCap;
          if (leagueFloor) team.financials.salaryFloor = leagueFloor;
        }
      }
    });
    notify('success', `Потолок ${fmtMoney(leagueCap)} применён ко всем клубам`);
  };

  if (!roster) {
    return (
      <EmptyState
        icon="alert"
        title="roster.json не найден"
        description="Финансы хранятся в файле составов — добавьте его в разделе «Файлы»."
      />
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="wallet" size={22} /> Финансы
          </h1>
          <p className="page-sub">
            Потолок и минимум зарплат лиги, бюджеты клубов и соответствие контрактов правилам.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="refresh" onClick={() => setSyncOpen(true)} disabled={!leagueCap}>
            Потолок для всех
          </Button>
          <Button
            variant="primary"
            icon="users"
            onClick={() => {
              const over = teams.find((team) => payrollOf(team) > (Number(team.salaryCap) || leagueCap));
              if (over) setEditTeamId(over.id);
              else notify('info', 'Ни один клуб не превышает потолок');
            }}
          >
            Найти превышение
          </Button>
        </div>
      </div>

      <div className="finance-summary">
        <Stat label="Общая ведомость" value={fmtMoney(totals.payroll)} icon="wallet" tone="accent" hint={`${fmtNumber(teams.length)} клубов`} />
        <Stat label="Суммарный потолок" value={fmtMoney(totals.caps)} icon="shield" hint="сумма salaryCap клубов" />
        <Stat
          label="Превышение потолка"
          value={totals.over || '—'}
          icon="alert"
          tone={totals.over ? 'danger' : 'success'}
          hint={totals.over ? 'нужно скорректировать' : 'все в рамках'}
        />
        <Stat
          label="Ниже минимума"
          value={totals.under || '—'}
          icon="pulse"
          tone={totals.under ? 'warning' : 'success'}
          hint={leagueFloor ? `правило ${fmtMoney(leagueFloor)}` : 'минимум не задан'}
        />
        <Stat label="Бюджеты клубов" value={fmtMoney(totals.budget)} icon="flag" hint="суммарно по лиге" />
      </div>

      <div className="stack">
        <Panel title="Правила лиги" subtitle="Параметры зарплат из блока league" icon="flag">
          <div className="form-grid">
            <Field label="Потолок зарплат (salaryCap)">
              <NumberInput
                value={leagueCap}
                step={1000000}
                suffix="₽"
                onValueChange={(v) => setLeague('salaryCap', v ?? 0)}
              />
            </Field>
            <Field label="Минимум зарплат (salaryFloor)">
              <NumberInput
                value={leagueFloor}
                step={1000000}
                suffix="₽"
                onValueChange={(v) => setLeague('salaryFloor', v ?? 0)}
              />
            </Field>
            <Field label="Минимальная зарплата (minSalary)">
              <NumberInput
                value={Number(league.minSalary) || 0}
                step={100000}
                suffix="₽"
                onValueChange={(v) => setLeague('minSalary', v ?? 0)}
              />
            </Field>
            <Field label="Мин. зарплата до 21 (minSalaryU21)">
              <NumberInput
                value={Number(league.minSalaryU21) || 0}
                step={50000}
                suffix="₽"
                onValueChange={(v) => setLeague('minSalaryU21', v ?? 0)}
              />
            </Field>
            <Field label="Максимальная зарплата (maxSalary)">
              <NumberInput
                value={Number(league.maxSalary) || 0}
                step={1000000}
                suffix="₽"
                onValueChange={(v) => setLeague('maxSalary', v ?? 0)}
              />
            </Field>
            <Field label="Коммерческая надбавка">
              <NumberInput
                value={Number(league.commercialPool) || 0}
                step={1000000}
                suffix="₽"
                onValueChange={(v) => setLeague('commercialPool', v ?? 0)}
              />
            </Field>
          </div>
          <details className="advanced" style={{ marginTop: 16 }}>
            <summary>Все финансовые параметры лиги</summary>
            <div style={{ paddingTop: 12 }}>
              <ScalarFields
                data={league}
                order={['maxBonusShare', 'maxSigningShare', 'bonusCapExemptShare', 'commercialAllowance', 'financialMethod']}
                exclude={[
                  'name',
                  'season',
                  'gamesPerTeam',
                  'salaryCap',
                  'salaryFloor',
                  'minSalary',
                  'minSalaryU21',
                  'maxSalary',
                  'commercialPool',
                  'farm',
                  'rosterSnapshot',
                  'financialSnapshot',
                  'ratingMethod',
                ]}
                onChange={setLeague}
              />
            </div>
          </details>
        </Panel>

        <Panel
          flush
          className="list-panel"
          title="Клубы и зарплатные ведомости"
          subtitle={`${withCount(teams.length, 'клуб', 'клуба', 'клубов')} · сумма контрактов игроков`}
          icon="shield"
          actions={<SearchInput value={query} onChange={setQuery} placeholder="Поиск клуба…" />}
        >
          <div className="table-wrap">
            <table className="data-table data-table-cards">
              <thead>
                <tr>
                  <th>Клуб</th>
                  <th className="num">Ведомость</th>
                  <th className="num">Потолок</th>
                  <th style={{ minWidth: 160 }}>Заполнение</th>
                  <th className="num">Остаток</th>
                  <th className="num">Salary budget</th>
                  <th className="num">Бюджет</th>
                  <th style={{ width: 56 }} />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ team, payroll, cap, budget, salaryBudget, delta }) => {
                  const over = cap > 0 && payroll > cap;
                  const under = leagueFloor > 0 && payroll > 0 && payroll < leagueFloor;
                  return (
                    <tr key={team.id}>
                      <td className="cell-main">
                        <div className="player-cell">
                          <TeamLogo team={team} size="sm" />
                          <div style={{ minWidth: 0 }}>
                            <div className="player-name">{team.name}</div>
                            <div className="player-sub">{team.city || team.id}</div>
                          </div>
                        </div>
                      </td>
                      <td className="num salary" data-label="Ведомость">
                        {fmtMoney(payroll)}
                        {over ? <Badge tone="danger" className="ml-tiny">cap</Badge> : null}
                      </td>
                      <td className="num" data-label="Потолок">{fmtMoney(cap)}</td>
                      <td data-label="Заполнение">
                        <div className="cap-cell">
                          <div className="cap-labels">
                            <span>{cap ? `${Math.round((payroll / cap) * 100)}%` : '—'}</span>
                            {under ? <span className="cap-over">ниже минимума</span> : null}
                          </div>
                          <ProgressBar value={payroll} max={cap || 1} tone={over ? 'danger' : under ? 'warning' : 'success'} height={5} />
                        </div>
                      </td>
                      <td className="num" data-label="Остаток" style={{ color: delta < 0 ? 'var(--danger)' : 'var(--text-soft)' }}>
                        {fmtMoney(delta)}
                      </td>
                      <td className="num" data-label="Salary budget">{fmtMoney(salaryBudget)}</td>
                      <td className="num" data-label="Бюджет">{fmtMoney(budget)}</td>
                      <td className="cell-actions">
                        <div className="row-actions">
                          <IconButton icon="edit" label="Изменить бюджет" size="sm" onClick={() => setEditTeamId(team.id)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <span>
              Ведомость считается по контрактам игроков в roster.json
            </span>
            <span>
              Потолок лиги: <b style={{ color: 'var(--text-soft)' }}>{fmtMoney(leagueCap)}</b>
            </span>
          </div>
        </Panel>
      </div>

      <Modal
        open={Boolean(editingTeam)}
        onClose={() => setEditTeamId(null)}
        title={editingTeam ? `Финансы: ${editingTeam.name}` : 'Финансы клуба'}
        subtitle="Бюджет, потолок и дополнительные параметры"
        footer={
          <Button variant="primary" onClick={() => setEditTeamId(null)}>
            Готово
          </Button>
        }
      >
        {editingTeam ? (
          <div className="form-stack">
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-key">Ведомость по контрактам</span>
                <span className="kv-value">{fmtMoney(payrollOf(editingTeam))}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Игроков в составе</span>
                <span className="kv-value">{editingTeam.players?.length || 0}</span>
              </div>
            </div>
            <div className="form-row">
              <Field label="Бюджет клуба, ₽">
                <NumberInput
                  value={Number(editingTeam.budget) || 0}
                  step={1000000}
                  suffix="₽"
                  onValueChange={(v) => updateTeam('budget', v ?? 0)}
                />
              </Field>
              <Field label="Зарплатный бюджет, ₽">
                <NumberInput
                  value={Number(editingTeam.salaryBudget) || 0}
                  step={1000000}
                  suffix="₽"
                  onValueChange={(v) => updateTeam('salaryBudget', v ?? 0)}
                />
              </Field>
            </div>
            <Field label="Потолок клуба, ₽" hint="По умолчанию равен потолку лиги">
              <NumberInput
                value={Number(editingTeam.salaryCap) || 0}
                step={1000000}
                suffix="₽"
                onValueChange={(v) => updateTeam('salaryCap', v ?? 0)}
              />
            </Field>
            <div className="inline-actions">
              <Button
                variant="secondary"
                size="sm"
                icon="refresh"
                onClick={() => updateTeam('salaryCap', leagueCap)}
                disabled={!leagueCap}
              >
                Потолок лиги ({fmtMoney(leagueCap)})
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="wallet"
                onClick={() => updateTeam('salaryBudget', payrollOf(editingTeam))}
              >
                Salary budget = ведомость
              </Button>
            </div>
            {editingTeam.financials && typeof editingTeam.financials === 'object' ? (
              <details className="advanced">
                <summary>Финансовые поля клуба ({Object.keys(editingTeam.financials).length})</summary>
                <div style={{ paddingTop: 12 }}>
                  <ScalarFields
                    data={editingTeam.financials}
                    onChange={(key, value) =>
                      edit('roster', (draft: any) => {
                        const team = draft.teams?.find((t: any) => t?.id === editTeamId);
                        if (team?.financials) team.financials[key] = value;
                      }, { coalesceKey: `fin:${editTeamId}:${key}` })
                    }
                  />
                </div>
              </details>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        title="Применить потолок ко всем клубам?"
        confirmLabel="Применить"
        message={
          <>
            Параметр salaryCap каждого клуба будет установлен в{' '}
            <b>{fmtMoney(leagueCap)}</b>
            {leagueFloor ? `, минимум — ${fmtMoney(leagueFloor)}` : ''}. Значения в financials также обновятся.
            Изменения можно отменить через Ctrl+Z.
          </>
        }
        onConfirm={syncCaps}
      />
    </>
  );
}
