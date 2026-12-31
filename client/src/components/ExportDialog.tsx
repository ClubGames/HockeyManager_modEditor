import { useState } from 'react';
import { api } from '../api';
import { useEditor } from '../store';
import { fmtBytes, fmtNumber, withCount } from '../utils';
import { Button, Modal } from './ui';
import { Icon } from './Icon';
import type { CheckItem } from '../types';

export function ExportDialog({
  open,
  onClose,
  checks,
}: {
  open: boolean;
  onClose: () => void;
  checks: CheckItem[];
}) {
  const meta = useEditor((s) => s.meta);
  const files = useEditor((s) => s.files);
  const docs = useEditor((s) => s.docs);
  const saveState = useEditor((s) => s.saveState);
  const saveNow = useEditor((s) => s.saveNow);
  const notify = useEditor((s) => s.notify);
  const [preparing, setPreparing] = useState(false);

  if (!meta) return null;
  const errors = checks.filter((c) => c.severity === 'error').length;
  const warnings = checks.filter((c) => c.severity === 'warning').length;
  const teams = Array.isArray(docs.roster?.teams) ? docs.roster.teams.length : 0;
  const players = Array.isArray(docs.roster?.teams)
    ? docs.roster.teams.reduce((sum: number, t: any) => sum + (Array.isArray(t?.players) ? t.players.length : 0), 0)
    : 0;
  const totalSize = files.reduce((sum, file) => sum + file.size, 0);
  const hasDirty = saveState === 'saving' || saveState === 'idle';

  const download = async () => {
    setPreparing(true);
    try {
      if (saveState !== 'saved') await saveNow();
      const a = document.createElement('a');
      a.href = api.exportUrl(meta.id);
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      notify('success', 'Экспорт ZIP начался');
      onClose();
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось выгрузить мод');
    } finally {
      setPreparing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Экспорт мода"
      subtitle="ZIP с сохранением структуры папок и всех файлов проекта"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="primary" icon="download" loading={preparing} onClick={download}>
            Скачать ZIP
          </Button>
        </>
      }
    >
      <div className="export-summary">
        <div className="export-row">
          <span>Название мода</span>
          <b>{meta.name}</b>
        </div>
        <div className="export-row">
          <span>Корневая папка в архиве</span>
          <b className="mono" style={{ fontSize: 12 }}>
            {meta.root || 'корень архива'}/</b>
        </div>
        <div className="export-row">
          <span>Команды / игроки</span>
          <b>
            {fmtNumber(teams)} / {fmtNumber(players)}
          </b>
        </div>
        <div className="export-row">
          <span>Файлов в архиве</span>
          <b>
            {withCount(files.length, 'файл', 'файла', 'файлов')} · {fmtBytes(totalSize)}
          </b>
        </div>
        <div className="export-row">
          <span>Несохранённые правки</span>
          <b style={{ color: hasDirty ? 'var(--warning)' : 'var(--success)' }}>
            {saveState === 'saving' ? 'сохраняются…' : hasDirty ? 'будут сохранены' : 'нет'}
          </b>
        </div>
        <div className="export-row">
          <span>Проверка мода</span>
          <b style={{ color: errors ? 'var(--danger)' : warnings ? 'var(--warning)' : 'var(--success)' }}>
            {errors ? `${errors} ошибок` : warnings ? `${warnings} предупреждений` : 'проблем не найдено'}
          </b>
        </div>
      </div>
      <div className="export-note">
        <Icon name={errors ? 'alert' : 'info'} size={15} />
        <span>
          {errors
            ? 'В моде есть критические ошибки. Архив всё равно будет выгружен, но игра может его не загрузить. Проверьте раздел «Проверка».'
            : 'Экспортируется текущее состояние проекта со всеми файлами: roster.json, schedule.json, uniforms.json, логотипами и портретами.'}
        </span>
      </div>
    </Modal>
  );
}
