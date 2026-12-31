import { useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import {
  GOALIE_SKILLS,
  SKATER_SKILLS,
  clamp,
  fmtMoney,
  imageUrl,
  isGoalie,
  normalizeRef,
  overallFromSkills,
  positionLabel,
  skillsFor,
} from '../utils';
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  Field,
  NumberInput,
  Select,
  Slider,
  TextInput,
} from './ui';
import { PlayerFace } from './shared';
import { ScalarFields } from './ScalarFields';
import { extensionOf, uploadModFile } from '../assetOps';

const POSITIONS = ['В', 'З', 'Ц', 'ЛК', 'ПК'];
const FREE_TEAM = '__free';

const STAT_LABELS: Record<string, string> = {
  games: 'Игры',
  goals: 'Голы',
  assists: 'Передачи',
  points: 'Очки',
  plusMinus: 'Плюс/минус',
  pim: 'Штраф (мин)',
  ppg: 'Голы в большинстве',
  shg: 'Голы в меньшинстве',
  shots: 'Броски',
  shotPct: 'Броски, %',
  faceoffPct: 'Вбрасывания, %',
  toi: 'Время на льду',
  ppToi: 'Большинство',
  pkToi: 'Меньшинство',
  hits: 'Хиты',
  blocks: 'Блоки',
  wins: 'Победы',
  losses: 'Поражения',
  savePercentage: '% отражённых',
  goalsAgainstAverage: 'Коэффициент надёжности',
  shutouts: 'Сухие матчи',
  toiMinutes: 'Минуты на льду',
  snapshot: 'Срез статистики',
};

const DEFAULT_SKILLS: Record<string, Record<string, number>> = {
  goalie: Object.fromEntries(GOALIE_SKILLS.map((skill) => [skill.key, 70])),
  skater: Object.fromEntries(SKATER_SKILLS.map((skill) => [skill.key, 70])),
};

interface PlayerPanelProps {
  teamId: string;
  playerId: string;
  onClose: () => void;
  onDeleted?: () => void;
}

export function PlayerPanel({ teamId, playerId, onClose, onDeleted }: PlayerPanelProps) {
  const roster = useEditor((s) => s.docs.roster);
  const meta = useEditor((s) => s.meta);
  const edit = useEditor((s) => s.edit);
  const notify = useEditor((s) => s.notify);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const faceInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const team = useMemo(() => {
    if (teamId === FREE_TEAM) return { id: FREE_TEAM, name: 'Свободные агенты', players: roster?.freeAgents || [] };
    return (roster?.teams || []).find((t: any) => t?.id === teamId);
  }, [roster, teamId]);
  const player = useMemo(
    () => (team?.players || []).find((p: any) => p?.id === playerId),
    [team, playerId],
  );
  const teamsList: any[] = Array.isArray(roster?.teams) ? roster.teams : [];

  if (!player) return null;

  const update = (recipe: (player: any, team: any, draft: any) => void, coalesceKey: string) => {
    edit(
      'roster',
      (draft: any) => {
        if (teamId === FREE_TEAM) {
          const target = (draft.freeAgents || []).find((p: any) => p?.id === playerId);
          if (target) recipe(target, { id: FREE_TEAM, players: draft.freeAgents }, draft);
          return;
        }
        const targetTeam = (draft.teams || []).find((t: any) => t?.id === teamId);
        const target = (targetTeam?.players || []).find((p: any) => p?.id === playerId);
        if (target) recipe(target, targetTeam, draft);
      },
      { coalesceKey },
    );
  };

  const setField = (key: string, value: any) => update((p) => { p[key] = value; }, `${playerId}:${key}`);
  const setContract = (key: string, value: any) => update((p) => { p.contract = p.contract || {}; p.contract[key] = value; }, `${playerId}:contract:${key}`);
  const setSkill = (key: string, value: number) =>
    update((p) => { p.skills = p.skills || {}; p.skills[key] = clamp(Math.round(value), 1, 99); }, `${playerId}:skill:${key}`);
  const setStat = (key: string, value: any) =>
    update((p) => { p.seasonStats = p.seasonStats || {}; p.seasonStats[key] = value; }, `${playerId}:stat:${key}`);

  const calculated = overallFromSkills(player);
  const skillDefs = skillsFor(player.position, player.skills);
  const goalie = isGoalie(player.position);

  const normalizeSkills = () => {
    update((p) => {
      const base = goalie ? { ...DEFAULT_SKILLS.goalie } : { ...DEFAULT_SKILLS.skater };
      const existing = p.skills && typeof p.skills === 'object' ? p.skills : {};
      if (goalie) {
        for (const key of Object.keys(existing)) {
          if (!(key in base)) delete existing[key];
        }
      } else {
        for (const key of Object.keys(existing)) {
          if (!(key in base)) delete existing[key];
        }
      }
      p.skills = { ...base, ...existing };
    }, `${playerId}:skills-normalize`);
    notify('info', 'Набор навыков приведён к позиции игрока');
  };

  const applyCalculated = () => {
    if (calculated === null) return;
    setField('overall', calculated);
    notify('success', `Overall обновлён: ${calculated}`);
  };

  const handlePortrait = async (file: File) => {
    setUploading(true);
    try {
      const ext = extensionOf(file, 'png');
      const rel = `portraits/players/${player.id}.${ext}`;
      await uploadModFile(rel, file);
      setField('face', `./${rel}`);
      notify('success', 'Портрет загружен');
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось загрузить портрет');
    } finally {
      setUploading(false);
    }
  };

  const movePlayer = (targetId: string) => {
    if (!targetId || targetId === teamId) return;
    const target = teamsList.find((t) => t.id === targetId);
    if (!target) return;
    edit('roster', (draft: any) => {
      let source: any[] | null = null;
      if (teamId === FREE_TEAM) source = draft.freeAgents;
      else source = draft.teams?.find((t: any) => t.id === teamId)?.players;
      if (!source) return;
      const idx = source.findIndex((p: any) => p?.id === playerId);
      if (idx < 0) return;
      const [moved] = source.splice(idx, 1);
      const destination = draft.teams?.find((t: any) => t.id === targetId);
      if (destination) {
        destination.players = destination.players || [];
        destination.players.push(moved);
      }
    });
    notify('success', `Игрок переведён в «${target.name}»`);
  };

  const removePlayer = () => {
    update((_p, t) => {
      const list = t.players || [];
      const idx = list.findIndex((item: any) => item?.id === playerId);
      if (idx >= 0) list.splice(idx, 1);
    }, `${playerId}:delete`);
    notify('success', 'Игрок удалён из состава');
    onClose();
    onDeleted?.();
  };

  const stats = player.seasonStats;
  const faceRef = normalizeRef(player.face);
  const faceSrc = imageUrl(meta?.id || '', faceRef);
  const extraContractKeys = Object.keys(player.contract || {}).filter(
    (key) => !['salary', 'years'].includes(key),
  );

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        wide
        title="Карточка игрока"
        subtitle={`${team?.name || 'Состав'}${player.number ? ` · №${player.number}` : ''}`}
        footer={
          <>
            <Button variant="danger" size="sm" icon="trash" onClick={() => setConfirmDelete(true)}>
              Удалить игрока
            </Button>
            <Button variant="primary" size="sm" onClick={onClose}>
              Готово
            </Button>
          </>
        }
      >
        <div className="player-hero">
          <div className="face-wrap">
            <PlayerFace player={player} size="lg" />
          </div>
          <div className="player-hero-main">
            <div className="player-hero-name">{player.name || 'Без имени'}</div>
            <div className="player-hero-meta">
              <Badge tone="neutral">{positionLabel(player.position)}</Badge>
              {player.country ? <Badge tone="neutral">{player.country}</Badge> : null}
              {player.age ? <Badge tone="neutral">{player.age} лет</Badge> : null}
              {player.inVhl ? <Badge tone="violet">ВХЛ</Badge> : null}
              {player.loan ? <Badge tone="warning">Аренда</Badge> : null}
            </div>
            <div className="player-hero-numbers">
              <div className="player-hero-number">
                <span>Overall</span>
                <b style={{ color: (player.overall || 0) >= 85 ? 'var(--warning)' : 'var(--accent)' }}>
                  {player.overall ?? '—'}
                </b>
              </div>
              <div className="player-hero-number">
                <span>Потенциал</span>
                <b>{player.potential ?? '—'}</b>
              </div>
              <div className="player-hero-number">
                <span>По навыкам</span>
                <b style={{ color: calculated !== null && calculated !== player.overall ? 'var(--warning)' : undefined }}>
                  {calculated ?? '—'}
                </b>
              </div>
              <div className="player-hero-number">
                <span>Зарплата</span>
                <b style={{ fontSize: 14 }}>{fmtMoney(player.contract?.salary)}</b>
              </div>
            </div>
          </div>
        </div>

        <div className="drawer-section">
          <div className="drawer-section-title">Основное</div>
          <div className="form-stack">
            <Field label="Имя и фамилия">
              <TextInput value={player.name || ''} onValueChange={(v) => setField('name', v)} />
            </Field>
            <div className="form-grid form-grid-2">
              <Field label="Позиция">
                <Select
                  value={player.position || ''}
                  onChange={(e) => setField('position', e.target.value)}
                  options={POSITIONS.map((pos) => ({ value: pos, label: `${pos} · ${positionLabel(pos)}` }))}
                />
              </Field>
              <Field label="Номер">
                <NumberInput value={player.number} min={1} max={99} onValueChange={(v) => setField('number', v ?? 0)} />
              </Field>
              <Field label="Возраст">
                <NumberInput value={player.age} min={14} max={60} onValueChange={(v) => setField('age', v ?? 0)} />
              </Field>
              <Field label="Страна">
                <TextInput value={player.country || ''} onValueChange={(v) => setField('country', v)} />
              </Field>
              <Field label="Рост, см">
                <NumberInput value={player.height} min={140} max={230} onValueChange={(v) => setField('height', v ?? 0)} />
              </Field>
              <Field label="Вес, кг">
                <NumberInput value={player.weight} min={45} max={150} onValueChange={(v) => setField('weight', v ?? 0)} />
              </Field>
              <Field label="Overall">
                <NumberInput value={player.overall} min={1} max={99} onValueChange={(v) => setField('overall', v ?? 0)} />
              </Field>
              <Field label="Потенциал">
                <NumberInput value={player.potential} min={1} max={99} onValueChange={(v) => setField('potential', v ?? 0)} />
              </Field>
            </div>
          </div>
        </div>

        <div className="drawer-section">
          <div className="drawer-section-title">
            <span>Навыки ({goalie ? 'вратарь' : 'полевой'})</span>
            <span className="inline-actions">
              <Button variant="ghost" size="sm" icon="refresh" onClick={normalizeSkills}>
                Набор по позиции
              </Button>
              {calculated !== null && calculated !== player.overall ? (
                <Button variant="soft" size="sm" icon="sparkles" onClick={applyCalculated}>
                  OVR = {calculated}
                </Button>
              ) : null}
            </span>
          </div>
          <div className="skill-list">
            {skillDefs.map((skill) => {
              const value = Number(player.skills?.[skill.key] ?? 0);
              return (
                <div className="skill-row" key={skill.key}>
                  <span className="skill-name">{skill.label}</span>
                  <Slider value={value} onChange={(next) => setSkill(skill.key, next)} min={1} max={99} />
                  <span className="skill-value">{value || '—'}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="drawer-section">
          <div className="drawer-section-title">Контракт</div>
          <div className="form-grid form-grid-2">
            <Field label="Зарплата, ₽">
              <NumberInput
                value={player.contract?.salary}
                step={100000}
                suffix="₽"
                onValueChange={(v) => setContract('salary', v ?? 0)}
              />
            </Field>
            <Field label="Срок, лет">
              <NumberInput value={player.contract?.years} min={0} max={15} onValueChange={(v) => setContract('years', v ?? 0)} />
            </Field>
          </div>
          {extraContractKeys.length ? (
            <div style={{ marginTop: 12 }}>
              <ScalarFields
                data={player.contract}
                exclude={['salary', 'years']}
                onChange={(key, value) => setContract(key, value)}
              />
            </div>
          ) : null}
        </div>

        <div className="drawer-section">
          <div className="drawer-section-title">Портрет</div>
          <div className="face-actions">
            <img
              className="face-preview"
              src={faceSrc || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="76" height="76"><rect width="76" height="76" fill="%230d151e"/></svg>'}
              alt=""
            />
            <div style={{ flex: 1, minWidth: 180 }}>
              <Field label="Путь к файлу в моде">
                <TextInput
                  value={player.face || ''}
                  onValueChange={(v) => setField('face', v)}
                  placeholder="./portraits/default.png"
                  mono
                />
              </Field>
              <div className="inline-actions" style={{ marginTop: 8 }}>
                <input
                  ref={faceInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handlePortrait(file);
                    e.target.value = '';
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="upload"
                  loading={uploading}
                  onClick={() => faceInput.current?.click()}
                >
                  Загрузить портрет
                </Button>
                {player.face ? (
                  <Button variant="ghost" size="sm" icon="close" onClick={() => setField('face', './portraits/default.png')}>
                    Сбросить
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {stats && typeof stats === 'object' ? (
          <div className="drawer-section">
            <div className="drawer-section-title">Статистика сезона</div>
            <ScalarFields
              data={stats}
              exclude={['clubs']}
              labelFor={STAT_LABELS}
              onChange={(key, value) => setStat(key, value)}
            />
          </div>
        ) : null}

        <div className="drawer-section">
          <div className="drawer-section-title">Команда</div>
          <Field label="Перевести в другой клуб" hint="Игрок будет перенесён из текущего состава">
            <Select
              value=""
              placeholder={teamId === FREE_TEAM ? 'Выберите клуб…' : 'Остаётся в текущем клубе'}
              onChange={(e) => movePlayer(e.target.value)}
              options={teamsList.map((t) => ({ value: t.id, label: t.name }))}
            />
          </Field>
        </div>

        <div className="drawer-section">
          <div className="drawer-section-title">Служебные поля</div>
          <ScalarFields
            data={player}
            order={['ratingBasis', 'statsSource', 'source', 'snapshot', 'contractNote']}
            exclude={[
              'id',
              'name',
              'position',
              'age',
              'height',
              'weight',
              'number',
              'country',
              'overall',
              'potential',
              'skills',
              'contract',
              'face',
              'seasonStats',
              'preferences',
            ]}
            onChange={(key, value) => setField(key, value)}
          />
          <div className="kv-list" style={{ marginTop: 10 }}>
            <div className="kv-row">
              <span className="kv-key">ID игрока</span>
              <span className="kv-value mono">{player.id}</span>
            </div>
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Удалить игрока?"
        message={
          <>
            <b>{player.name || player.id}</b> будет удалён из состава. Это изменение можно отменить через
            Ctrl+Z до сохранения.
          </>
        }
        confirmLabel="Удалить"
        danger
        onConfirm={removePlayer}
      />
    </>
  );
}

export { FREE_TEAM, POSITIONS };
