import { useEffect, useState } from 'react';
import { positionLabel } from '../utils';
import { Button, Field, Modal, NumberInput, Select, TextInput } from './ui';

export interface NewPlayerValues {
  teamId: string;
  name: string;
  position: string;
  number: string;
  age: string;
  overall: string;
  salary: string;
  years: string;
}

const EMPTY = {
  name: '',
  position: 'Ц',
  number: '',
  age: '22',
  overall: '70',
  salary: '5000000',
  years: '1',
};

const POSITIONS = ['В', 'З', 'Ц', 'ЛК', 'ПК'];

export function AddPlayerModal({
  open,
  onClose,
  teams,
  defaultTeamId,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  teams: { id: string; name: string }[];
  defaultTeamId?: string;
  onSubmit: (values: NewPlayerValues) => void;
}) {
  const [values, setValues] = useState({ ...EMPTY, teamId: defaultTeamId || teams[0]?.id || '' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValues({ ...EMPTY, teamId: defaultTeamId || teams[0]?.id || '' });
      setError(null);
    }
  }, [open, defaultTeamId, teams]);

  const set = (key: keyof typeof values, value: string) => setValues((v) => ({ ...v, [key]: value }));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Новый игрок"
      subtitle="Карточка создаётся с базовыми навыками — настройте их сразу после добавления"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button
            variant="primary"
            icon="plus"
            disabled={!values.name.trim()}
            onClick={() => {
              if (!values.teamId) {
                setError('Выберите команду');
                return;
              }
              onSubmit(values);
            }}
          >
            Добавить
          </Button>
        </>
      }
    >
      <div className="form-stack">
        {!defaultTeamId ? (
          <Field label="Команда" error={error || undefined}>
            <Select
              value={values.teamId}
              onChange={(e) => set('teamId', e.target.value)}
              options={teams.map((team) => ({ value: team.id, label: team.name }))}
              placeholder="Выберите команду"
            />
          </Field>
        ) : null}
        <Field label="Имя и фамилия">
          <TextInput value={values.name} onValueChange={(v) => set('name', v)} placeholder="Иван Иванов" autoFocus />
        </Field>
        <div className="form-row">
          <Field label="Позиция">
            <Select
              value={values.position}
              onChange={(e) => set('position', e.target.value)}
              options={POSITIONS.map((pos) => ({ value: pos, label: `${pos} · ${positionLabel(pos)}` }))}
            />
          </Field>
          <Field label="Номер">
            <NumberInput
              value={values.number ? Number(values.number) : null}
              min={1}
              max={99}
              onValueChange={(v) => set('number', v ? String(v) : '')}
            />
          </Field>
        </div>
        <div className="form-row">
          <Field label="Возраст">
            <NumberInput value={Number(values.age)} min={14} max={60} onValueChange={(v) => set('age', String(v ?? 22))} />
          </Field>
          <Field label="Overall">
            <NumberInput value={Number(values.overall)} min={1} max={99} onValueChange={(v) => set('overall', String(v ?? 70))} />
          </Field>
        </div>
        <div className="form-row">
          <Field label="Зарплата, ₽">
            <NumberInput
              value={Number(values.salary)}
              step={100000}
              suffix="₽"
              onValueChange={(v) => set('salary', String(v ?? 0))}
            />
          </Field>
          <Field label="Контракт, лет">
            <NumberInput value={Number(values.years)} min={1} max={15} onValueChange={(v) => set('years', String(v ?? 1))} />
          </Field>
        </div>
        <p className="help-text">
          Навыки и потенциал выставляются равными overall. Портрет по умолчанию —{' '}
          <span className="mono">./portraits/default.png</span>.
        </p>
      </div>
    </Modal>
  );
}
