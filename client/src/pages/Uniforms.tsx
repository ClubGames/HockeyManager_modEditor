import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import {
  Badge,
  Button,
  ColorInput,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Panel,
  TextInput,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { TeamLogo } from '../components/shared';
import { fmtNumber, isValidHex, revealIfNeeded } from '../utils';

interface Kit {
  jersey?: string;
  trim?: string;
  helmet?: string;
  [key: string]: any;
}

export function Jersey({
  colors,
  label,
  size = 150,
}: {
  colors: Kit;
  label?: string;
  size?: number;
}) {
  const gradientId = `jersey-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const jersey = isValidHex(colors?.jersey) ? colors.jersey : '#1a2432';
  const trim = isValidHex(colors?.trim) ? colors.trim : '#ffffff';
  const helmet = isValidHex(colors?.helmet) ? colors.helmet : jersey;
  return (
    <div className="jersey-block">
      <svg width={size} height={size * 1.08} viewBox="0 0 120 130" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.24" />
          </linearGradient>
        </defs>
        <ellipse cx="60" cy="123" rx="34" ry="5" fill="rgba(0,0,0,0.4)" />
        <path
          d="M40 16 L22 24 L8 58 L25 65 L25 116 Q60 126 95 116 L95 65 L112 58 L98 24 L80 16 C74 26 46 26 40 16Z"
          fill={jersey}
          stroke="rgba(0,0,0,0.35)"
          strokeWidth="1.4"
        />
        <path
          d="M40 16 L22 24 L8 58 L25 65 L25 116 Q60 126 95 116 L95 65 L112 58 L98 24 L80 16 C74 26 46 26 40 16Z"
          fill={`url(#${gradientId})`}
        />
        <path d="M40 16 C46 26 74 26 80 16" stroke={trim} strokeWidth="3.4" fill="none" />
        <path d="M29 20 L25 116" stroke={trim} strokeWidth="2" opacity="0.85" />
        <path d="M91 20 L95 116" stroke={trim} strokeWidth="2" opacity="0.85" />
        <path d="M8 55 L25 61 L25 71 L10 65Z" fill={trim} opacity="0.95" />
        <path d="M112 55 L95 61 L95 71 L110 65Z" fill={trim} opacity="0.95" />
        <text
          x="60"
          y="82"
          textAnchor="middle"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="30"
          fontWeight="700"
          fill={trim}
          opacity="0.92"
        >
          10
        </text>
        <circle cx="60" cy="104" r="4.6" fill={trim} opacity="0.4" />
        <g transform="translate(87 4)">
          <circle cx="12" cy="12" r="11" fill={helmet} stroke="rgba(255,255,255,0.35)" strokeWidth="1.4" />
          <path d="M3 12h18" stroke={trim} strokeWidth="2.4" opacity="0.8" />
          <circle cx="12" cy="6" r="2.4" fill={trim} opacity="0.7" />
        </g>
      </svg>
      {label ? <span className="jersey-label">{label}</span> : null}
      <div className="jersey-colors">
        {[jersey, trim, helmet].map((color, index) => (
          <span key={`${color}-${index}`} className="jersey-color-dot" style={{ background: color }} />
        ))}
      </div>
    </div>
  );
}

export default function UniformsPage({ initialTeamId }: { initialTeamId?: string }) {
  const uniforms = useEditor((s) => s.docs.uniforms);
  const roster = useEditor((s) => s.docs.roster);
  const edit = useEditor((s) => s.edit);
  const createUniforms = useEditor((s) => s.createUniforms);
  const removeUniforms = useEditor((s) => s.removeUniforms);
  const notify = useEditor((s) => s.notify);

  const teams: any[] = Array.isArray(roster?.teams) ? roster.teams : [];
  const kits = uniforms?.teams && typeof uniforms.teams === 'object' ? uniforms.teams : {};
  const [selectedId, setSelectedId] = useState<string>(initialTeamId || teams[0]?.id || '');

  const detailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    revealIfNeeded(detailRef.current);
  }, [selectedId]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (initialTeamId) setSelectedId(initialTeamId);
  }, [initialTeamId]);

  useEffect(() => {
    if (!selectedId && teams[0]?.id) setSelectedId(teams[0].id);
  }, [selectedId, teams]);

  const team = teams.find((t) => t.id === selectedId) || teams[0];
  const kit: any = team ? kits[team.id] : null;

  const stats = useMemo(() => {
    const configured = teams.filter((t) => kits[t.id]).length;
    const alternates = Object.values<any>(kits).reduce(
      (sum, item) => sum + (Array.isArray(item?.alternates) ? item.alternates.length : 0),
      0,
    );
    return { configured, alternates };
  }, [teams, kits]);

  const updateKit = (path: (kit: any) => void, key: string) => {
    if (!team) return;
    edit(
      'uniforms',
      (draft: any) => {
        draft.teams = draft.teams || {};
        if (!draft.teams[team.id]) draft.teams[team.id] = createDefaultKit(team);
        path(draft.teams[team.id]);
      },
      { coalesceKey: `kit:${team.id}:${key}` },
    );
  };

  const setColor = (part: 'home' | 'away', key: 'jersey' | 'trim' | 'helmet', value: string) =>
    updateKit((kitDraft) => {
      kitDraft[part] = kitDraft[part] || {};
      kitDraft[part][key] = value;
    }, `${part}:${key}`);

  const createKit = () => {
    if (!team) return;
    updateKit((kitDraft) => {
      const defaults = createDefaultKit(team);
      kitDraft.home = kitDraft.home || defaults.home;
      kitDraft.away = kitDraft.away || defaults.away;
      kitDraft.alternates = kitDraft.alternates || [];
    }, 'create');
    notify('success', `Комплект формы для «${team.name}» создан`);
  };

  const syncTeamColors = () => {
    if (!team) return;
    updateKit((kitDraft) => {
      kitDraft.home = { ...kitDraft.home, jersey: team.primaryColor || '#1a2432', trim: team.secondaryColor || '#ffffff' };
      kitDraft.away = { ...kitDraft.away, trim: team.primaryColor || '#1a2432' };
    }, 'sync');
    notify('success', 'Цвета формы синхронизированы с клубными');
  };

  const addAlternate = () => {
    updateKit((kitDraft) => {
      kitDraft.alternates = kitDraft.alternates || [];
      kitDraft.alternates.push({
        name: `Альтернативный ${kitDraft.alternates.length + 1}`,
        jersey: team?.secondaryColor || '#eaeaea',
        trim: team?.primaryColor || '#1a2432',
        helmet: team?.primaryColor || '#1a2432',
      });
    }, 'add-alt');
  };

  if (!uniforms) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1 className="page-title">
              <Icon name="shirt" size={22} /> Формы
            </h1>
            <p className="page-sub">Цвета домашних, гостевых и альтернативных комплектов формы.</p>
          </div>
        </div>
        <Panel>
          <EmptyState
            icon="shirt"
            title="uniforms.json не подключён"
            description="В моде нет файла форм. Создайте его — редактор заполнит комплекты цветами клубов, а затем вы сможете их настроить."
            action={
              <Button variant="primary" icon="plus" onClick={() => createUniforms()}>
                Создать uniforms.json
              </Button>
            }
          />
        </Panel>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="shirt" size={22} /> Формы команд
          </h1>
          <p className="page-sub">
            {stats.configured} из {teams.length} команд настроены
            {stats.alternates ? ` · ${fmtNumber(stats.alternates)} альтернативных комплектов` : ''}. Цвета
            используются игрой для свитеров и шлемов.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="refresh" onClick={syncTeamColors} disabled={!team}>
            Цвета клуба
          </Button>
          <Button variant="danger" icon="trash" onClick={() => setConfirmDelete(true)}>
            Удалить формы
          </Button>
        </div>
      </div>

      <div className="uniforms-layout">
        <Panel title="Команды" subtitle={`${teams.length} клубов`} icon="shield">
          <div className="uniforms-grid">
            {teams.map((item) => {
              const itemKit = kits[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`uniform-tile ${selectedId === item.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <Jersey colors={itemKit?.home || createDefaultKit(item).home} label="" size={64} />
                  <span className="uniform-tile-name">{item.name || item.id}</span>
                  {!itemKit ? <Badge tone="neutral">не настроено</Badge> : null}
                </button>
              );
            })}
          </div>
        </Panel>

        <div className="stack detail-panel" ref={detailRef}>
          {team ? (
            <Panel
              title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <TeamLogo team={team} size="sm" /> {team.name}
                </span>
              }
              subtitle={kit ? 'Настроенные комплекты' : 'Форма ещё не создана'}
              icon="shirt"
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="arrowLeft"
                    className="only-mobile"
                    onClick={() => document.querySelector('.uniforms-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    Команды
                  </Button>
                  {kit ? (
                    <Button variant="secondary" size="sm" icon="plus" onClick={addAlternate}>
                      Альтернативный комплект
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" icon="plus" onClick={createKit}>
                      Создать комплект
                    </Button>
                  )}
                </>
              }
            >
              <div className="jersey-stage">
                <Jersey colors={kit?.home || createDefaultKit(team).home} label="Дома" size={168} />
                <Jersey colors={kit?.away || createDefaultKit(team).away} label="В гостях" size={168} />
                {Array.isArray(kit?.alternates)
                  ? kit.alternates.map((alt: Kit, index: number) => (
                      <Jersey
                        key={`alt-${index}`}
                        colors={alt}
                        label={alt.name || `Альтернативный ${index + 1}`}
                        size={168}
                      />
                    ))
                  : null}
              </div>

              <div className="section-gap" />
              <div className="form-grid">
                {(['home', 'away'] as const).map((part) => (
                  <div className="panel" key={part} style={{ background: 'rgba(148,183,217,.03)' }}>
                    <div className="panel-body">
                      <div className="drawer-section-title" style={{ marginBottom: 12 }}>
                        {part === 'home' ? 'Домашний комплект' : 'Гостевой комплект'}
                      </div>
                      <div className="form-stack">
                        <Field label="Свитер">
                          <ColorInput
                            value={kit?.[part]?.jersey || createDefaultKit(team)[part].jersey}
                            onChange={(v) => setColor(part, 'jersey', v)}
                          />
                        </Field>
                        <Field label="Отделка">
                          <ColorInput
                            value={kit?.[part]?.trim || createDefaultKit(team)[part].trim}
                            onChange={(v) => setColor(part, 'trim', v)}
                          />
                        </Field>
                        <Field label="Шлем">
                          <ColorInput
                            value={kit?.[part]?.helmet || createDefaultKit(team)[part].helmet}
                            onChange={(v) => setColor(part, 'helmet', v)}
                          />
                        </Field>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {Array.isArray(kit?.alternates) && kit.alternates.length ? (
                <>
                  <div className="section-gap" />
                  <div className="drawer-section-title">Альтернативные комплекты</div>
                  <div className="stack" style={{ gap: 10 }}>
                    {kit.alternates.map((alt: any, index: number) => (
                      <div className="alternate-row" key={`alt-row-${index}`}>
                        <Jersey colors={alt} size={56} />
                        <div className="form-stack" style={{ flex: 1, minWidth: 220 }}>
                          <Field label="Название">
                            <TextInput
                              value={alt.name || ''}
                              onValueChange={(v) =>
                                updateKit((draft) => {
                                  draft.alternates[index].name = v;
                                }, `alt:${index}:name`)
                              }
                            />
                          </Field>
                          <div className="alternate-colors">
                            {(['jersey', 'trim', 'helmet'] as const).map((key) => (
                              <Field key={key} label={key === 'jersey' ? 'Свитер' : key === 'trim' ? 'Отделка' : 'Шлем'}>
                                <ColorInput
                                  value={alt[key] || '#000000'}
                                  onChange={(v) =>
                                    updateKit((draft) => {
                                      draft.alternates[index][key] = v;
                                    }, `alt:${index}:${key}`)
                                  }
                                />
                              </Field>
                            ))}
                          </div>
                        </div>
                        <IconButton
                          icon="trash"
                          label="Удалить комплект"
                          onClick={() =>
                            updateKit((draft) => {
                              draft.alternates.splice(index, 1);
                            }, `alt:${index}:remove`)
                          }
                        />
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </Panel>
          ) : (
            <Panel>
              <EmptyState icon="shield" title="Нет команд" description="Добавьте команды в roster.json." />
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Удалить файл форм?"
        danger
        confirmLabel="Удалить"
        message="uniforms.json будет удалён из проекта, игра вернётся к стандартным цветам. Действие можно отменить через Ctrl+Z до сохранения."
        onConfirm={() => {
          removeUniforms();
          notify('success', 'uniforms.json удалён из проекта');
        }}
      />
    </>
  );
}

function createDefaultKit(team: any) {
  const primary = isValidHex(team?.primaryColor) ? team.primaryColor : '#1a2432';
  const secondary = isValidHex(team?.secondaryColor) ? team.secondaryColor : '#ffffff';
  return {
    home: { jersey: primary, trim: secondary, helmet: primary },
    away: { jersey: '#FFFFFF', trim: primary, helmet: '#FFFFFF' },
    alternates: [],
  };
}
