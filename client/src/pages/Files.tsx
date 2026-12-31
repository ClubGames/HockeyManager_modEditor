import { useEffect, useMemo, useRef, useState } from 'react';
import { getBackend } from '../backend';
import { useEditor } from '../store';
import type { DocKey } from '../types';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Modal,
  Panel,
  SearchInput,
  Segmented,
  TextInput,
} from '../components/ui';
import { Icon } from '../components/Icon';
import {
  basename,
  dirname,
  extname,
  fmtBytes,
  imageUrl,
  isEditableText,
  isImage,
  revealIfNeeded,
  safeJson,
} from '../utils';
import { uploadModFile } from '../assetOps';

export default function FilesPage() {
  const meta = useEditor((s) => s.meta);
  const projectId = useEditor((s) => s.projectId);
  const files = useEditor((s) => s.files);
  const paths = useEditor((s) => s.paths);
  const refreshFiles = useEditor((s) => s.refreshFiles);
  const syncDocFromDisk = useEditor((s) => s.syncDocFromDisk);
  const notify = useEditor((s) => s.notify);
  const saveNow = useEditor((s) => s.saveNow);
  const saveState = useEditor((s) => s.saveState);

  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [content, setContent] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFile, setNewFile] = useState({ path: '', content: '' });
  const uploadInput = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedPath = useRef<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const trackedPaths = useMemo(() => {
    const map: Record<string, DocKey> = {};
    if (paths?.mod) map[paths.mod] = 'mod';
    if (paths?.roster) map[paths.roster] = 'roster';
    if (paths?.schedule) map[paths.schedule] = 'schedule';
    if (paths?.uniforms) map[paths.uniforms] = 'uniforms';
    return map;
  }, [paths]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((file) => !q || file.path.toLowerCase().includes(q));
  }, [files, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof files>();
    for (const file of filtered) {
      const dir = dirname(file.path) || 'корень проекта';
      const list = map.get(dir);
      if (list) list.push(file);
      else map.set(dir, [file]);
    }
    return map;
  }, [filtered]);

  const selectedFile = files.find((file) => file.path === selected) || null;
  const selectedIsImage = selected ? isImage(selected) : false;
  const selectedIsText = selected ? isEditableText(selected) : false;
  const selectedIsJson = selected ? extname(selected) === 'json' : false;
  const selectedIsMarkdown = selected ? /\.(md|markdown)$/i.test(selected) : false;
  const selectedDocKey = selected ? trackedPaths[selected] : undefined;

  const loadFile = async (path: string) => {
    if (!projectId) return;
    // Keep raw file edits consistent with unsaved changes from visual editors.
    if (Object.values(useEditor.getState().dirty).some(Boolean)) {
      await useEditor.getState().saveNow();
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    setSelected(path);
    loadedPath.current = path;
    setMode('edit');
    setFileError(null);
    setJsonError(null);
    if (!isEditableText(path)) {
      setContent('');
      return;
    }
    setLoadingFile(true);
    try {
      const res = await getBackend().getFile(projectId, path);
      if (loadedPath.current === path) {
        setContent(res.content);
        if (path.endsWith('.json')) {
          try {
            JSON.parse(res.content);
            setJsonError(null);
          } catch (err: any) {
            setJsonError(err?.message || 'Некорректный JSON');
          }
        }
      }
    } catch (err: any) {
      setFileError(err?.message || 'Не удалось открыть файл');
    } finally {
      setLoadingFile(false);
    }
  };

  useEffect(() => {
    revealIfNeeded(detailRef.current);
  }, [selected]);

  useEffect(() => {
    if (!selected && files.length) {
      const preferred =
        files.find((file) => file.path === paths?.roster)?.path ||
        files.find((file) => file.path === paths?.mod)?.path ||
        files[0].path;
      void loadFile(preferred);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files.length, selected]);

  const saveContent = async (pathOverride?: string, valueOverride?: string) => {
    const path = pathOverride ?? selected;
    const value = valueOverride ?? content;
    if (!projectId || !path) return;
    setSaving(true);
    setFileError(null);
    try {
      await getBackend().putFile(projectId, path, value);
      const docKey = trackedPaths[path];
      if (docKey && path.endsWith('.json')) {
        try {
          syncDocFromDisk(docKey, JSON.parse(value));
        } catch {
          /* keep UI in sync with editor state only when parseable */
        }
      }
      notify('success', `Файл ${basename(path)} сохранён`);
    } catch (err: any) {
      setFileError(err?.message || 'Не удалось сохранить файл');
      notify('error', err?.message || 'Не удалось сохранить файл');
    } finally {
      setSaving(false);
    }
  };

  const scheduleFileSave = (value: string) => {
    if (!selected) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveContent(selected, value);
    }, 1200);
  };

  const onChangeContent = (value: string) => {
    setContent(value);
    if (selected?.endsWith('.json')) {
      try {
        JSON.parse(value);
        setJsonError(null);
      } catch (err: any) {
        setJsonError(err?.message || 'Некорректный JSON');
      }
    }
    scheduleFileSave(value);
  };

  const formatJson = () => {
    try {
      const parsed = JSON.parse(content);
      const formatted = safeJson(parsed);
      onChangeContent(formatted);
      setJsonError(null);
      notify('info', 'JSON отформатирован');
    } catch {
      notify('error', 'Не удалось отформатировать: JSON содержит ошибку');
    }
  };

  const handleUpload = async (fileList: File[]) => {
    if (!fileList.length) return;
    setUploading(true);
    try {
      const dir = selected ? dirname(selected) : '';
      let lastPath = '';
      for (const file of fileList) {
        const path = dir ? `${dir}/${file.name}` : file.name;
        await uploadModFile(path, file);
        lastPath = path;
      }
      await refreshFiles();
      if (lastPath) void loadFile(lastPath);
      notify('success', `Загружено файлов: ${fileList.length}`);
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
    }
  };

  const removeFile = async () => {
    if (!projectId || !selected) return;
    try {
      await getBackend().deleteFile(projectId, selected);
      await refreshFiles();
      setSelected(null);
      setContent('');
      notify('success', 'Файл удалён');
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось удалить файл');
    }
  };

  const createFile = async () => {
    if (!projectId || !newFile.path.trim()) return;
    try {
      await getBackend().putFile(projectId, newFile.path.trim(), newFile.content);
      await refreshFiles();
      setNewFileOpen(false);
      const path = newFile.path.trim();
      setNewFile({ path: '', content: '' });
      void loadFile(path);
      notify('success', 'Файл создан');
    } catch (err: any) {
      notify('error', err?.message || 'Не удалось создать файл');
    }
  };

  if (!meta || !projectId) return null;

  const docBadge: Record<DocKey, string> = {
    mod: 'mod.json',
    roster: 'составы',
    schedule: 'календарь',
    uniforms: 'формы',
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            <Icon name="folder" size={22} /> Файлы проекта
          </h1>
          <p className="page-sub">
            {files.length} файлов · {fmtBytes(meta.bytes)}. Здесь можно открыть любой файл, заменить логотип или
            портрет, создать и отредактировать JSON/Markdown напрямую.
          </p>
        </div>
        <div className="page-actions">
          {saveState !== 'saved' ? (
            <Button variant="secondary" icon="save" onClick={() => void saveNow()}>
              Сохранить изменения
            </Button>
          ) : null}
          <Button variant="secondary" icon="plus" onClick={() => setNewFileOpen(true)}>
            Создать файл
          </Button>
          <Button variant="primary" icon="upload" loading={uploading} onClick={() => uploadInput.current?.click()}>
            Загрузить файл
          </Button>
          <input
            ref={uploadInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const list = Array.from(e.target.files || []);
              if (list.length) void handleUpload(list);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="files-layout">
        <Panel title="Файлы" subtitle={`${filtered.length} из ${files.length}`} icon="folder" bodyClassName="panel-body-flush">
          <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
            <SearchInput value={query} onChange={setQuery} placeholder="Поиск по имени файла…" />
          </div>
          <div className="file-tree">
            {[...grouped.entries()].map(([dir, list]) => (
              <div key={dir}>
                <div className="file-group-label">{dir}</div>
                {list.map((file) => {
                  const ext = extname(file.path);
                  const icon = isImage(file.path)
                    ? 'image'
                    : ext === 'json'
                      ? 'layers'
                      : /^md|markdown$/.test(ext)
                        ? 'edit'
                        : 'hash';
                  const tracked = trackedPaths[file.path];
                  return (
                    <button
                      key={file.path}
                      type="button"
                      className={`file-item ${selected === file.path ? 'is-active' : ''}`}
                      onClick={() => void loadFile(file.path)}
                      title={file.path}
                    >
                      <Icon name={icon} size={14} />
                      <span className="file-item-name">{basename(file.path)}</span>
                      {tracked ? <span className="badge badge-accent">{docBadge[tracked]}</span> : null}
                      <span className="file-item-size">{fmtBytes(file.size)}</span>
                    </button>
                  );
                })}
              </div>
            ))}
            {!filtered.length ? (
              <EmptyState compact icon="folder" title="Файлы не найдены" description="Измените запрос или загрузите файлы." />
            ) : null}
          </div>
        </Panel>

        <div className="stack detail-panel" ref={detailRef}>
          {selectedFile ? (
            <Panel
              title={<span className="file-preview-path">{selectedFile.path}</span>}
              subtitle={`${fmtBytes(selectedFile.size)}${selectedDocKey ? ` · связан с редактором (${docBadge[selectedDocKey]})` : ''}`}
              icon={selectedIsImage ? 'image' : 'edit'}
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="arrowLeft"
                    className="only-mobile"
                    onClick={() => document.querySelector('.file-tree')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    К файлам
                  </Button>
                  {selectedIsMarkdown ? (
                    <Segmented
                      size="sm"
                      value={mode}
                      onChange={setMode}
                      options={[
                        { value: 'edit', label: 'Редактор' },
                        { value: 'preview', label: 'Просмотр' },
                      ]}
                    />
                  ) : null}
                  {selectedIsJson ? (
                    <Button variant="ghost" size="sm" icon="sparkles" onClick={formatJson}>
                      Форматировать
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="download"
                    onClick={() => {
                      void getBackend()
                        .downloadFile(projectId, selectedFile.path)
                        .catch((err: any) => notify('error', err?.message || 'Не удалось скачать файл'));
                    }}
                  >
                    Скачать
                  </Button>
                  <IconButton icon="trash" label="Удалить файл" size="sm" onClick={() => setDeleteOpen(true)} />
                </>
              }
            >
              {selectedIsImage ? (
                <>
                  <div className="image-preview">
                    <img src={imageUrl(projectId, selectedFile.path) || ''} alt={basename(selectedFile.path)} />
                  </div>
                  <div className="inline-actions" style={{ marginTop: 12 }}>
                    <Button
                      variant="secondary"
                      icon="upload"
                      loading={uploading}
                      onClick={() => uploadInput.current?.click()}
                    >
                      Заменить изображение
                    </Button>
                    <span className="help-text">
                      Файл будет перезаписан с тем же именем — ссылки в моде останутся рабочими.
                    </span>
                  </div>
                </>
              ) : null}

              {selectedIsText ? (
                loadingFile ? (
                  <span className="help-text">Загрузка файла…</span>
                ) : mode === 'preview' && selectedIsMarkdown ? (
                  <div className="markdown-preview">{content}</div>
                ) : (
                  <div className="form-stack">
                    <textarea
                      className="editor"
                      value={content}
                      spellCheck={false}
                      onChange={(e) => onChangeContent(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                          e.preventDefault();
                          void saveContent();
                        }
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          const target = e.currentTarget;
                          const start = target.selectionStart;
                          const value = `${target.value.slice(0, start)}  ${target.value.slice(target.selectionEnd)}`;
                          onChangeContent(value);
                          requestAnimationFrame(() => {
                            target.selectionStart = target.selectionEnd = start + 2;
                          });
                        }
                      }}
                    />
                    <div className="inline-actions" style={{ justifyContent: 'space-between' }}>
                      <div className="inline-actions">
                        <Button
                          variant="primary"
                          size="sm"
                          icon="save"
                          loading={saving}
                          onClick={() => void saveContent()}
                        >
                          Сохранить файл
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="refresh"
                          onClick={() => void loadFile(selectedFile.path)}
                        >
                          Перечитать
                        </Button>
                        {saving ? <span className="help-text">Автосохранение…</span> : null}
                      </div>
                      <span className="help-text">Ctrl+S — сохранить</span>
                    </div>
                    {jsonError ? (
                      <div className="dash-footnote" style={{ borderColor: 'rgba(255,95,126,.4)', color: '#ff9aae' }}>
                        <Icon name="alert" size={15} />
                        <span>JSON невалиден: {jsonError}</span>
                      </div>
                    ) : null}
                    {fileError ? (
                      <div className="dash-footnote" style={{ borderColor: 'rgba(255,95,126,.4)', color: '#ff9aae' }}>
                        <Icon name="alert" size={15} />
                        <span>{fileError}</span>
                      </div>
                    ) : null}
                  </div>
                )
              ) : null}
            </Panel>
          ) : (
            <Panel>
              <EmptyState
                icon="folder"
                title="Выберите файл"
                description="Слева — дерево файлов проекта. Логотипы и портреты можно посмотреть и заменить, JSON — отредактировать."
              />
            </Panel>
          )}

          <Panel title="О файлах проекта" subtitle="Структура и правила" icon="info">
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-key">Корневая папка</span>
                <span className="kv-value mono">{meta.root || '/'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Составы</span>
                <span className="kv-value mono">{paths?.roster || '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Календарь</span>
                <span className="kv-value mono">{paths?.schedule || '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">Формы</span>
                <span className="kv-value mono">{paths?.uniforms || '—'}</span>
              </div>
            </div>
            <p className="help-text" style={{ marginTop: 12 }}>
              Файлы, отмеченные бейджем, синхронизированы с визуальными редакторами: изменения сохраняются в
              проект и сразу доступны в «Командах», «Игроках» и других разделах.
            </p>
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Удалить файл?"
        danger
        confirmLabel="Удалить"
        message={
          <>
            Файл <span className="mono">{selectedFile?.path}</span> будет удалён из проекта. Если на него
            ссылаются данные мода, игра может не найти ресурс.
          </>
        }
        onConfirm={removeFile}
      />

      <Modal
        open={newFileOpen}
        onClose={() => setNewFileOpen(false)}
        title="Новый файл"
        subtitle="Путь указывается относительно папки мода"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewFileOpen(false)}>
              Отмена
            </Button>
            <Button
              variant="primary"
              icon="plus"
              disabled={!newFile.path.trim()}
              onClick={createFile}
            >
              Создать
            </Button>
          </>
        }
      >
        <div className="form-stack">
          <Field label="Путь и имя файла" hint="Например: portraits/players/player.png или notes.md">
            <TextInput
              value={newFile.path}
              onValueChange={(v) => setNewFile((f) => ({ ...f, path: v }))}
              placeholder="docs/notes.md"
              mono
            />
          </Field>
          <Field label="Содержимое (для текстовых файлов)">
            <textarea
              className="editor"
              style={{ minHeight: 200 }}
              value={newFile.content}
              onChange={(e) => setNewFile((f) => ({ ...f, content: e.target.value }))}
              spellCheck={false}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
