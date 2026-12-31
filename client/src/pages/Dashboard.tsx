import { useCallback, useEffect, useState } from 'react';
import { getBackend, isLocalMode } from '../backend';
import type { ProjectMeta } from '../types';
import { goProject, navigate } from '../router';
import {
  colorWithAlpha,
  fmtBytes,
  fmtNumber,
  imageUrl,
  relativeTime,
} from '../utils';
import { Button, ConfirmDialog, FileDrop, IconButton, Modal, Toasts } from '../components/ui';
import { HexagonLogo, Icon } from '../components/Icon';

function downloadProject(id: string) {
  void getBackend()
    .downloadExport(id)
    .catch(() => undefined);
}

function ProjectCard({
  project,
  onDuplicate,
  onDelete,
}: {
  project: ProjectMeta;
  onDuplicate: (project: ProjectMeta) => void;
  onDelete: (project: ProjectMeta) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const cover = imageUrl(project.id, project.cover);
  const accent = project.accent || '#56d8ff';
  return (
    <article
      className="project-card"
      onClick={() => goProject(project.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') goProject(project.id);
      }}
    >
      <div
        className="project-cover"
        style={{
          background: `radial-gradient(circle at 50% 0%, ${colorWithAlpha(accent, 0.55)}, transparent 70%), linear-gradient(160deg, #182432, #0a1118)`,
        }}
      >
        {cover && !imgFailed ? (
          <img src={cover} alt="" loading="lazy" onError={() => setImgFailed(true)} />
        ) : (
          <span className="project-cover-fallback">{project.name.slice(0, 1).toUpperCase()}</span>
        )}
      </div>
      <div className="project-body">
        <h3 className="project-name" title={project.name}>
          {project.name}
        </h3>
        <div className="project-meta">
          {project.sourceName ? (
            <span className="mono" title={project.sourceName}>
              {project.sourceName.length > 30 ? `${project.sourceName.slice(0, 28)}…` : project.sourceName}
            </span>
          ) : null}
        </div>
        <div className="project-stats">
          <span>
            <b>{fmtNumber(project.teams)}</b> команд
          </span>
          <span>
            <b>{fmtNumber(project.players)}</b> игроков
          </span>
          <span>
            <b>{fmtBytes(project.bytes)}</b>
          </span>
        </div>
      </div>
      <div className="project-foot">
        <span className="project-updated">Изменён {relativeTime(project.updatedAt)}</span>
        <div className="project-foot-left" onClick={(e) => e.stopPropagation()}>
          <IconButton
            icon="download"
            label="Скачать ZIP"
            size="sm"
            onClick={() => downloadProject(project.id)}
          />
          <IconButton icon="copy" label="Дублировать" size="sm" onClick={() => onDuplicate(project)} />
          <IconButton icon="trash" label="Удалить проект" size="sm" onClick={() => onDelete(project)} />
        </div>
      </div>
    </article>
  );
}

export default function Dashboard() {
  const local = isLocalMode();
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [examples, setExamples] = useState<{ name: string; size: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProjectMeta | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      const res = await getBackend().listProjects();
      setProjects(res.projects);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Не удалось загрузить список проектов');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
    getBackend()
      .examples()
      .then((res) => setExamples(res.examples))
      .catch(() => setExamples([]));
  }, [loadProjects]);

  const handleImport = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setImporting(file.name);
    setError(null);
    try {
      const res = await getBackend().importProject(file);
      goProject(res.meta.id);
    } catch (err: any) {
      setError(err?.message || 'Не удалось импортировать мод');
      setImporting(null);
    }
  };

  const handleExample = async (name: string) => {
    setImporting(name);
    setError(null);
    try {
      const res = await getBackend().importExample(name);
      goProject(res.meta.id);
    } catch (err: any) {
      setError(err?.message || 'Не удалось загрузить демо-мод');
      setImporting(null);
    }
  };

  const handleDuplicate = async (project: ProjectMeta) => {
    try {
      const res = await getBackend().duplicate(project.id);
      await loadProjects();
      goProject(res.meta.id);
    } catch (err: any) {
      setError(err?.message || 'Не удалось дублировать проект');
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await getBackend().remove(deleting.id);
      setProjects((list) => list.filter((p) => p.id !== deleting.id));
    } catch (err: any) {
      setError(err?.message || 'Не удалось удалить проект');
    }
  };

  return (
    <>
      <div className="dash">
        <div className="dash-nav">
          <a className="side-brand" href="#/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
            <HexagonLogo size={36} />
            <div className="brand-text">
              <strong>Hockey Manager</strong>
              <span>Mod Studio</span>
            </div>
          </a>
          <div className="inline-actions">
            {local ? (
              <span className="badge badge-info" title="Проекты хранятся в IndexedDB этого браузера. Для переноса используйте экспорт ZIP.">
                <Icon name="save" size={13} /> Локальный режим
              </span>
            ) : null}
            <Button variant="ghost" icon="info" onClick={() => setAboutOpen(true)}>
              О редакторе
            </Button>
            <Button variant="primary" icon="upload" onClick={() => document.querySelector<HTMLInputElement>('.dropzone input[type=file]')?.click()}>
              Загрузить мод
            </Button>
          </div>
        </div>

        <section className="dash-hero">
          <div className="hero-inner">
            <div>
              <span className="hero-kicker">
                <Icon name="sparkles" size={14} /> браузерный редактор модов
              </span>
              <h1 className="hero-title">
                Соберите свой мод <em>без единой строчки кода</em>
              </h1>
              <p className="hero-sub">
                Загрузите ZIP с ролями, календарём и формами — редактируйте составы, финансы, дизайн и
                календарь в удобном интерфейсе. Изменения{' '}
                <strong>автоматически сохраняются {local ? 'в этом браузере' : 'на сервере'}</strong>, а готовый
                мод выгружается обратно в ZIP.
              </p>
              <div className="hero-actions">
                <Button variant="primary" size="lg" icon="upload" onClick={() => document.querySelector<HTMLInputElement>('.dropzone input[type=file]')?.click()}>
                  Загрузить мод
                </Button>
                <Button variant="secondary" size="lg" icon="grid" onClick={() => document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' })}>
                  Мои проекты
                  {projects.length ? <span className="badge badge-neutral">{projects.length}</span> : null}
                </Button>
              </div>
            </div>
            <div className="hero-side">
              <div className="hero-feature">
                <span className="hero-feature-icon">
                  <Icon name="layers" size={17} />
                </span>
                <div>
                  <strong>Всё в одном месте</strong>
                  <span>Составы, тренеры, календарь, формы и финансы — связанные редакторы.</span>
                </div>
              </div>
              <div className="hero-feature">
                <span className="hero-feature-icon">
                  <Icon name="pulse" size={17} />
                </span>
                <div>
                  <strong>Проверка мода</strong>
                  <span>Дубли ID, зарплатная ведомость, битые ссылки на логотипы и матчи.</span>
                </div>
              </div>
              <div className="hero-feature">
                <span className="hero-feature-icon">
                  <Icon name="save" size={17} />
                </span>
                <div>
                  <strong>Продолжите позже</strong>
                  <span>
                    {local
                      ? 'Проекты хранятся в этом браузере (IndexedDB) — закрывайте вкладку и возвращайтесь.'
                      : 'Проекты хранятся на сервере — вернитесь к работе с любого устройства.'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="dash-section">
          <div className="section-head">
            <div>
              <h2 className="section-title">
                <Icon name="upload" size={17} /> Импорт мода
              </h2>
              <p className="section-sub">ZIP-архив с mod.json в корне или внутри папки мода</p>
            </div>
          </div>
          <FileDrop
            onFiles={handleImport}
            disabled={Boolean(importing)}
            title={importing ? 'Импортируем архив…' : 'Перетащите ZIP-архив мода сюда'}
            hint={importing ? 'Распаковываем файлы и создаём проект' : 'или нажмите, чтобы выбрать файл на компьютере'}
          />
          {examples.length ? (
            <div className="demo-row" style={{ marginTop: 14 }}>
              <span className="muted" style={{ fontSize: 12.5 }}>
                {local ? 'Демо-архивы рядом с сайтом:' : 'Демо-архивы на сервере:'}
              </span>
              {examples.map((example) => (
                <button
                  key={example.name}
                  type="button"
                  className="demo-chip"
                  disabled={Boolean(importing)}
                  onClick={() => handleExample(example.name)}
                >
                  <Icon name={importing === example.name ? 'refresh' : 'download'} size={14} />
                  {example.name.replace(/\.zip$/i, '')}
                  <small>{fmtBytes(example.size)}</small>
                </button>
              ))}
            </div>
          ) : null}
          {error ? (
            <div className="dash-footnote" style={{ marginTop: 14, borderColor: 'rgba(255,95,126,.4)', color: '#ff9aae' }}>
              <Icon name="alert" size={15} />
              <span>{error}</span>
            </div>
          ) : null}
        </section>

        <section className="dash-section" id="projects">
          <div className="section-head">
            <div>
              <h2 className="section-title">
                <Icon name="folder" size={17} /> Проекты
              </h2>
              <p className="section-sub">
                {local
                  ? 'Сохранены в этом браузере — открывайте и продолжайте редактирование в любое время'
                  : 'Сохранены на сервере — открывайте и продолжайте редактирование в любое время'}
              </p>
            </div>
            {projects.length ? (
              <Button variant="ghost" icon="refresh" size="sm" onClick={() => void loadProjects()}>
                Обновить
              </Button>
            ) : null}
          </div>

          {loading ? (
            <div className="projects-grid">
              {[0, 1, 2].map((i) => (
                <div key={i} className="project-card">
                  <div className="skeleton" style={{ height: 116 }} />
                  <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                    <div className="skeleton" style={{ height: 16, width: '80%' }} />
                    <div className="skeleton" style={{ height: 12, width: '55%' }} />
                    <div className="skeleton" style={{ height: 12, width: '65%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : projects.length ? (
            <div className="projects-grid">
              {projects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onDuplicate={handleDuplicate}
                  onDelete={setDeleting}
                />
              ))}
            </div>
          ) : (
            <div className="dash-empty">
              <Icon name="folder" size={26} />
              <strong style={{ color: 'var(--text-soft)', fontSize: 14 }}>Пока нет сохранённых проектов</strong>
              <span style={{ fontSize: 12.5 }}>
                Загрузите ZIP-мод или выберите демо-архив, чтобы начать редактирование.
              </span>
            </div>
          )}
        </section>

        <div className="dash-footnote">
          <Icon name="lock" size={15} />
          <span>
            Проекты хранятся в каталоге <span className="mono">data/projects</span> на сервере приложения.
            Редактирование идёт в копии архива: оригинал сохраняется, поэтому мод всегда можно вернуть к
            исходному состоянию. Рабочие файлы автоматически сохраняются после каждого изменения.
          </span>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Удалить проект?"
        danger
        confirmLabel="Удалить проект"
        message={
          <>
            Проект <b>«{deleting?.name}»</b> и все его файлы будут удалены с сервера без возможности
            восстановления. Скачайте ZIP заранее, если хотите сохранить мод.
          </>
        }
        onConfirm={handleDelete}
      />

      <Modal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        title="Как работает редактор"
        subtitle="Коротко о формате мода и сохранении"
        size="md"
        footer={
          <Button variant="primary" onClick={() => setAboutOpen(false)}>
            Понятно
          </Button>
        }
      >
        <div className="form-stack">
          <p className="help-text">
            Редактор работает с ZIP-архивом мода. Внутри должна быть папка мода с файлом{' '}
            <span className="mono">mod.json</span>, который ссылается на{' '}
            <span className="mono">roster.json</span> и <span className="mono">schedule.json</span>. Файл{' '}
            <span className="mono">uniforms.json</span> подхватывается автоматически, если он есть в архиве
            или указан в mod.json.
          </p>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-key">Импорт</span>
              <span className="kv-value">ZIP распаковывается в проект на сервере</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">Редактирование</span>
              <span className="kv-value">Составы, тренеры, календарь, формы, финансы, файлы</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">Сохранение</span>
              <span className="kv-value">Автоматически, сразу в проект на сервере</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">Экспорт</span>
              <span className="kv-value">ZIP с исходной структурой папок</span>
            </div>
          </div>
          <div className="export-note">
            <Icon name="info" size={15} />
            <span>
              Проект не привязан к аккаунту: он доступен всем, у кого есть ссылка на этот сервер. Для
              приватности запускайте редактор на своём сервере.
            </span>
          </div>
        </div>
      </Modal>

      <Toasts />
    </>
  );
}
