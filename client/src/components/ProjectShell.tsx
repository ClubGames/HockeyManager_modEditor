import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { getBackend } from '../backend';
import { goHome, goProject, projectPath } from '../router';
import { cn, fmtBytes, imageUrl, relativeTime, withCount } from '../utils';
import { runChecks, checkCounts } from '../validation';
import { Button, ConfirmDialog, Field, IconButton, Modal, Spinner, TextInput, Toasts } from './ui';
import { HexagonLogo, Icon } from './Icon';
import { ErrorBoundary } from './ErrorBoundary';
import { ExportDialog } from './ExportDialog';
import OverviewPage from '../pages/Overview';
import TeamsPage from '../pages/Teams';
import PlayersPage from '../pages/Players';
import SchedulePage from '../pages/Schedule';
import UniformsPage from '../pages/Uniforms';
import FinancesPage from '../pages/Finances';
import FilesPage from '../pages/Files';
import ChecksPage from '../pages/Checks';

const NAV = [
  { page: 'overview', label: 'Обзор', icon: 'grid' },
  { page: 'teams', label: 'Команды', icon: 'shield' },
  { page: 'players', label: 'Игроки', icon: 'users' },
  { page: 'schedule', label: 'Календарь', icon: 'calendar' },
  { page: 'uniforms', label: 'Формы', icon: 'shirt' },
  { page: 'finances', label: 'Финансы', icon: 'wallet' },
  { page: 'files', label: 'Файлы', icon: 'folder' },
  { page: 'checks', label: 'Проверка', icon: 'checkCircle' },
];

const VALID_PAGES = new Set(NAV.map((item) => item.page));

function SavePill() {
  const saveState = useEditor((s) => s.saveState);
  const dirty = useEditor((s) => s.dirty);
  const lastSavedAt = useEditor((s) => s.lastSavedAt);
  const saveNow = useEditor((s) => s.saveNow);
  const hasDirty = Object.values(dirty).some(Boolean);
  const state = saveState === 'saving' ? 'saving' : saveState === 'error' ? 'error' : hasDirty ? 'idle' : 'saved';
  const label =
    state === 'saving'
      ? 'Сохранение…'
      : state === 'error'
        ? 'Ошибка сохранения'
        : state === 'idle'
          ? 'Есть изменения'
          : 'Сохранено';
  return (
    <button
      type="button"
      className={cn('save-pill', `is-${state}`)}
      onClick={() => void saveNow()}
      title={
        state === 'idle'
          ? 'Нажмите, чтобы сохранить сейчас'
          : lastSavedAt
            ? `Последнее сохранение: ${relativeTime(lastSavedAt)}`
            : 'Автосохранение включено'
      }
    >
      <span className="save-dot" />
      <span>{label}</span>
    </button>
  );
}

function ProjectMenu({
  onRename,
  onDuplicate,
  onReset,
  onDelete,
  onDownload,
}: {
  onRename: () => void;
  onDuplicate: () => void;
  onReset: () => void;
  onDelete: () => void;
  onDownload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);
  const item = (icon: string, label: string, action: () => void, danger?: boolean) => (
    <button
      type="button"
      className={cn('dropdown-item', danger && 'dropdown-danger')}
      onClick={() => {
        setOpen(false);
        action();
      }}
    >
      <Icon name={icon} size={15} />
      {label}
    </button>
  );
  return (
    <div className="dropdown" ref={ref}>
      <IconButton icon="more" label="Действия с проектом" active={open} onClick={() => setOpen((v) => !v)} />
      {open ? (
        <div className="dropdown-menu">
          {item('edit', 'Переименовать проект', onRename)}
          {item('copy', 'Создать копию', onDuplicate)}
          {item('download', 'Скачать ZIP', onDownload)}
          <div className="dropdown-sep" />
          {item('refresh', 'Вернуть к исходному архиву', onReset)}
          <div className="dropdown-sep" />
          {item('trash', 'Удалить проект', onDelete, true)}
        </div>
      ) : null}
    </div>
  );
}

export default function ProjectShell({
  projectId,
  page,
  param,
}: {
  projectId: string;
  page: string;
  param?: string;
}) {
  const meta = useEditor((s) => s.meta);
  const loading = useEditor((s) => s.loading);
  const loadError = useEditor((s) => s.loadError);
  const docs = useEditor((s) => s.docs);
  const files = useEditor((s) => s.files);
  const parseErrors = useEditor((s) => s.parseErrors);
  const load = useEditor((s) => s.load);
  const reload = useEditor((s) => s.reload);
  const resetHistory = useEditor((s) => s.resetHistory);
  const saveState = useEditor((s) => s.saveState);
  const saveNow = useEditor((s) => s.saveNow);
  const history = useEditor((s) => s.history);
  const future = useEditor((s) => s.future);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const notify = useEditor((s) => s.notify);
  const [exportOpen, setExportOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [duplicating, setDuplicating] = useState(false);

  useEffect(() => {
    void load(projectId);
  }, [projectId, load]);

  useEffect(() => {
    if (page && !VALID_PAGES.has(page)) goProject(projectId, 'overview');
  }, [page, projectId]);

  // Keep the active section visible in the horizontally scrollable mobile nav.
  useEffect(() => {
    const active = document.querySelector<HTMLElement>('.mobile-nav a.is-active');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [page]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveNow();
        return;
      }
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [saveNow, undo, redo]);

  // Validation is expensive (693 players + schedule), so it runs on a deferred
  // copy of the documents: typing in the editors stays responsive.
  const deferredDocs = useDeferredValue(docs);
  const checks = useMemo(
    () => runChecks({ docs: deferredDocs, files, meta, parseErrors }),
    [deferredDocs, files, meta, parseErrors],
  );
  const counts = useMemo(() => checkCounts(checks), [checks]);

  const countsByPage = useMemo(() => {
    const map = new Map<string, number>();
    for (const check of checks) {
      if (!check.page) continue;
      if (check.severity !== 'error') continue;
      map.set(check.page, (map.get(check.page) || 0) + 1);
    }
    return map;
  }, [checks]);

  if (loading && !meta) {
    return (
      <div className="app-shell">
        <div style={{ gridColumn: '1 / -1', display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
          <Spinner label="Загружаем проект и файлы мода…" />
        </div>
      </div>
    );
  }

  if (loadError || !meta) {
    return (
      <div className="dash" style={{ display: 'grid', placeItems: 'center', minHeight: '80vh' }}>
        <div className="panel" style={{ maxWidth: 460 }}>
          <div className="panel-body" style={{ textAlign: 'center', display: 'grid', gap: 12, justifyItems: 'center' }}>
            <span className="empty-icon">
              <Icon name="alert" size={24} />
            </span>
            <h2 style={{ fontSize: 18 }}>Проект недоступен</h2>
            <p className="muted" style={{ fontSize: 13 }}>
              {loadError || 'Проект не найден. Возможно, он был удалён.'}
            </p>
            <Button variant="primary" icon="arrowLeft" onClick={goHome}>
              Ко всем проектам
            </Button>
          </div>
        </div>
        <Toasts />
      </div>
    );
  }

  const cover = imageUrl(meta.id, meta.cover);
  const activePage = VALID_PAGES.has(page) ? page : 'overview';

  const handleDuplicate = async () => {
    setDuplicating(true);
    try {
      if (saveState === 'idle' || saveState === 'saving') await saveNow();
      const res = await getBackend().duplicate(projectId);
      notify('success', 'Создана копия проекта');
      goProject(res.meta.id);
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось создать копию');
    } finally {
      setDuplicating(false);
    }
  };

  const handleReset = async () => {
    try {
      await getBackend().reset(projectId);
      resetHistory();
      await reload();
      notify('success', 'Проект восстановлен из исходного архива');
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось восстановить проект');
    }
  };

  const handleDelete = async () => {
    try {
      await getBackend().remove(projectId);
      useEditor.setState({ projectId: null, meta: null });
      notify('success', 'Проект удалён');
      goHome();
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось удалить проект');
    }
  };

  const handleRename = async () => {
    const name = renameValue.trim();
    if (!name) return;
    try {
      const res = await getBackend().rename(projectId, name);
      useEditor.setState({ meta: { ...meta, ...res.meta } });
      setRenameOpen(false);
      notify('success', 'Проект переименован');
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось переименовать проект');
    }
  };

  const handleDownload = async () => {
    try {
      if (saveState === 'idle' || saveState === 'saving') await saveNow();
      await getBackend().downloadExport(projectId);
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось выгрузить мод');
    }
  };

  const pages: Record<string, JSX.Element> = {
    overview: <OverviewPage onNavigate={(target, pageParam) => goProject(projectId, target, pageParam)} checks={checks} />,
    teams: <TeamsPage teamId={activePage === 'teams' ? param : undefined} />,
    players: <PlayersPage />,
    schedule: <SchedulePage initialTeamId={activePage === 'schedule' ? param : undefined} />,
    uniforms: <UniformsPage initialTeamId={activePage === 'uniforms' ? param : undefined} />,
    finances: <FinancesPage />,
    files: <FilesPage />,
    checks: <ChecksPage checks={checks} />,
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="side-brand"
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            if (saveState !== 'saved') void saveNow();
            goHome();
          }}
          title="Все проекты"
        >
          <HexagonLogo size={34} />
          <div className="brand-text">
            <strong>Hockey Manager</strong>
            <span>Mod Studio</span>
          </div>
        </a>

        <a
          className="side-project"
          href={`#${projectPath(projectId)}`}
          onClick={(e) => {
            e.preventDefault();
            goProject(projectId, 'overview');
          }}
          title={meta.name}
        >
          <span className="side-project-logo" style={{ display: 'grid', placeItems: 'center' }}>
            {cover ? (
              <img src={cover} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : (
              <Icon name="layers" size={16} />
            )}
          </span>
          <span className="side-project-text">
            <span className="side-project-name">{meta.name}</span>
            <span className="side-project-version">
              {docs.mod?.version ? `v${docs.mod.version}` : 'без версии'} ·{' '}
              {withCount(Array.isArray(docs.roster?.teams) ? docs.roster.teams.length : 0, 'команда', 'команды', 'команд')}
            </span>
          </span>
          <Icon name="chevronDown" size={14} />
        </a>

        <nav className="side-nav">
          <span className="nav-label">Редактор</span>
          {NAV.map((item) => {
            const badge =
              item.page === 'teams'
                ? Array.isArray(docs.roster?.teams)
                  ? docs.roster.teams.length
                  : null
                : item.page === 'players'
                  ? meta.players
                  : item.page === 'checks' && counts.total
                    ? counts.total
                    : null;
            const warn = item.page === 'checks' ? counts.errors > 0 : (countsByPage.get(item.page) || 0) > 0;
            return (
              <a
                key={item.page}
                className={cn('nav-item', activePage === item.page && 'is-active')}
                href={`#${projectPath(projectId, item.page)}`}
                onClick={(e) => {
                  e.preventDefault();
                  goProject(projectId, item.page);
                }}
              >
                <Icon name={item.icon} size={17} />
                <span>{item.label}</span>
                {badge !== null && badge !== undefined && badge !== 0 ? (
                  <span className={cn('nav-badge', warn && 'is-warn')}>{badge}</span>
                ) : null}
              </a>
            );
          })}
        </nav>

        <div className="side-footer">
          <div className="side-storage">
            <div className="side-storage-row">
              <span>Файлы проекта</span>
              <span>{fmtBytes(meta.bytes)}</span>
            </div>
            <div className="side-storage-row">
              <span>Автосохранение</span>
              <span style={{ color: saveState === 'error' ? 'var(--danger)' : 'var(--success)' }}>
                {saveState === 'error' ? 'ошибка' : 'включено'}
              </span>
            </div>
          </div>
          <div className="side-hint">
            Проект хранится на сервере. Закройте вкладку — и вернитесь к работе позже.
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <div className="crumb">
              <a
                href="#/"
                onClick={(e) => {
                  e.preventDefault();
                  goHome();
                }}
              >
                Проекты
              </a>
              <span className="crumb-sep">/</span>
            </div>
            <span className="topbar-title">{meta.name}</span>
          </div>
          <div className="topbar-actions">
            <SavePill />
            <div className="inline-actions" style={{ gap: 2 }}>
              <IconButton
                icon="undo"
                label="Отменить (Ctrl+Z)"
                disabled={!history.length}
                onClick={undo}
                size="sm"
              />
              <IconButton
                icon="redo"
                label="Повторить (Ctrl+Shift+Z)"
                disabled={!future.length}
                onClick={redo}
                size="sm"
              />
            </div>
            <Button variant="secondary" size="sm" icon="save" onClick={() => void saveNow()} className="hide-sm">
              Сохранить
            </Button>
            <Button variant="primary" size="sm" icon="download" onClick={() => setExportOpen(true)}>
              Экспорт
            </Button>
            <ProjectMenu
              onRename={() => {
                setRenameValue(meta.name);
                setRenameOpen(true);
              }}
              onDuplicate={handleDuplicate}
              onReset={() => setResetOpen(true)}
              onDelete={() => setDeleteOpen(true)}
              onDownload={handleDownload}
            />
          </div>
        </header>

        <nav className="mobile-nav">
          {NAV.map((item) => (
            <a
              key={item.page}
              className={cn(activePage === item.page && 'is-active')}
              href={`#${projectPath(projectId, item.page)}`}
              onClick={(e) => {
                e.preventDefault();
                goProject(projectId, item.page);
              }}
            >
              <Icon name={item.icon} size={15} />
              {item.label}
            </a>
          ))}
        </nav>

        <main className="content">
          <ErrorBoundary resetKey={`${activePage}:${param || ''}`}>{pages[activePage]}</ErrorBoundary>
        </main>
      </div>

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} checks={checks} />

      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Переименовать проект"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameOpen(false)}>
              Отмена
            </Button>
            <Button variant="primary" onClick={handleRename} disabled={!renameValue.trim()}>
              Сохранить
            </Button>
          </>
        }
      >
        <Field label="Название проекта" hint="Отображается только в редакторе, mod.json не изменяется">
          <TextInput value={renameValue} onValueChange={setRenameValue} autoFocus />
        </Field>
      </Modal>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Вернуть к исходному архиву?"
        confirmLabel="Восстановить"
        message="Все изменения будут потеряны: файлы проекта заменятся содержимым загруженного ZIP. Действие нельзя отменить."
        danger
        onConfirm={handleReset}
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Удалить проект?"
        confirmLabel="Удалить"
        message={
          <>
            Проект <b>«{meta.name}»</b> будет удалён с сервера вместе со всеми файлами. Скачайте ZIP заранее,
            если хотите сохранить мод.
          </>
        }
        danger
        onConfirm={handleDelete}
      />

      {duplicating ? (
        <div className="toasts">
          <div className="toast toast-info">
            <span className="spinner spinner-sm" />
            <span>Создаём копию проекта…</span>
          </div>
        </div>
      ) : null}

      <Toasts />
    </div>
  );
}
