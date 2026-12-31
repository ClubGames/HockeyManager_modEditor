import { useMemo } from 'react';
import { useEditor } from '../store';
import type { CheckItem } from '../types';
import { Badge, Button, Panel, Stat } from '../components/ui';
import { Icon } from '../components/Icon';
import { goProject } from '../router';

const SEVERITY_META = {
  error: { label: 'Ошибки', icon: 'alert', tone: 'danger' as const },
  warning: { label: 'Предупреждения', icon: 'alert', tone: 'warning' as const },
  info: { label: 'Рекомендации', icon: 'info', tone: 'accent' as const },
};

const PAGE_LABELS: Record<string, string> = {
  overview: 'Обзор',
  teams: 'Команды',
  players: 'Игроки',
  schedule: 'Календарь',
  uniforms: 'Формы',
  finances: 'Финансы',
  files: 'Файлы',
  checks: 'Проверка',
};

export default function ChecksPage({ checks }: { checks: CheckItem[] }) {
  const meta = useEditor((s) => s.meta);
  const counts = useMemo(
    () => ({
      errors: checks.filter((c) => c.severity === 'error').length,
      warnings: checks.filter((c) => c.severity === 'warning').length,
      infos: checks.filter((c) => c.severity === 'info').length,
    }),
    [checks],
  );

  const grouped = useMemo(
    () => ({
      error: checks.filter((c) => c.severity === 'error'),
      warning: checks.filter((c) => c.severity === 'warning'),
      info: checks.filter((c) => c.severity === 'info'),
    }),
    [checks],
  );

  const open = (check: CheckItem) => {
    if (!meta) return;
    goProject(meta.id, check.page || 'overview', check.teamId);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="checkCircle" size={22} /> Проверка мода
          </h1>
          <p className="page-sub">
            Автоматический аудит структуры и данных: ссылки, дубли, зарплаты, календарь и формы. Проверка
            выполняется при каждом изменении.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone={counts.errors ? 'danger' : counts.warnings ? 'warning' : 'success'}>
            {counts.errors
              ? `${counts.errors} ошибок`
              : counts.warnings
                ? `${counts.warnings} предупреждений`
                : 'мод корректен'}
          </Badge>
        </div>
      </div>

      <div className="checks-summary">
        <Stat label="Ошибки" value={counts.errors} icon="alert" tone={counts.errors ? 'danger' : 'success'} hint="блокируют загрузку" />
        <Stat
          label="Предупреждения"
          value={counts.warnings}
          icon="alert"
          tone={counts.warnings ? 'warning' : 'success'}
          hint="могут помешать игре"
        />
        <Stat label="Рекомендации" value={counts.infos} icon="info" tone="accent" hint="не критично" />
        <Stat label="Всего проверок" value={checks.length} icon="pulse" hint="по всем разделам" />
      </div>

      {checks.length === 0 ? (
        <Panel>
          <div className="check-all-good">
            <span className="big-check">
              <Icon name="check" size={30} />
            </span>
            <h2 style={{ fontSize: 18 }}>Проблем не найдено</h2>
            <p className="help-text" style={{ maxWidth: 420 }}>
              Структура мода в порядке: файлы на месте, Id уникальны, календарь и зарплаты не противоречат
              правилам лиги. Можно экспортировать ZIP.
            </p>
          </div>
        </Panel>
      ) : (
        <>
          {(['error', 'warning', 'info'] as const).map((severity) => {
            const list = grouped[severity];
            if (!list.length) return null;
            const severityMeta = SEVERITY_META[severity];
            return (
              <div className="check-group" key={severity}>
                <div className="check-group-title">
                  <Badge tone={severityMeta.tone}>{severityMeta.label}</Badge>
                  <span>{list.length}</span>
                </div>
                {list.map((check) => (
                  <div key={check.id} className={`check-item check-${severity}`}>
                    <span className="check-icon">
                      <Icon name={severityMeta.icon} size={15} />
                    </span>
                    <div className="check-content">
                      <div className="check-title">
                        {check.title}
                        {check.count ? <Badge tone={severityMeta.tone}>{check.count}</Badge> : null}
                      </div>
                      <div className="check-detail">{check.detail}</div>
                      {check.items?.length ? (
                        <div className="check-items">
                          {check.items.map((item, index) => (
                            <span className="check-chip" key={`${item}-${index}`}>
                              {item}
                            </span>
                          ))}
                          {check.count && check.count > check.items.length ? (
                            <span className="check-chip">и ещё {check.count - check.items.length}…</span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    {check.page ? (
                      <Button variant="ghost" size="sm" iconRight="arrowRight" onClick={() => open(check)}>
                        {PAGE_LABELS[check.page] || check.page}
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            );
          })}
          <Panel title="Как исправить?" icon="info">
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-key">Ошибки</span>
                <span className="kv-value">Критичные проблемы — мод может не загрузиться в игре</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Предупреждения</span>
                <span className="kv-value">Данные выглядят некорректно, но мод запустится</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Рекомендации</span>
                <span className="kv-value">Улучшения качества и консистентности данных</span>
              </div>
            </div>
            <p className="help-text" style={{ marginTop: 10 }}>
              Перейдите в нужный раздел кнопкой справа от замечания, исправьте данные — проверка обновится
              автоматически, а изменения сохранятся на сервере.
            </p>
          </Panel>
        </>
      )}
    </>
  );
}
