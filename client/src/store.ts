import { create } from 'zustand';
import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer';
import { getBackend } from './backend';
import type { Bundle, DocKey, FileEntry, Paths, ProjectMeta, SaveState } from './types';

enablePatches();

const DOC_KEYS: DocKey[] = ['mod', 'roster', 'schedule', 'uniforms'];

interface HistoryEntry {
  docKey: DocKey;
  patches: Patch[];
  inverse: Patch[];
  time: number;
  coalesceKey?: string;
}

interface Toast {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
}

interface EditorState {
  projectId: string | null;
  meta: ProjectMeta | null;
  docs: Record<DocKey, any>;
  paths: Paths | null;
  files: FileEntry[];
  parseErrors: string[];
  loading: boolean;
  loadError: string | null;
  dirty: Record<DocKey, boolean>;
  deleteUniforms: boolean;
  hadUniformsInitially: boolean;
  history: HistoryEntry[];
  future: HistoryEntry[];
  saveState: SaveState;
  saveError: string | null;
  lastSavedAt: number | null;
  revision: number;
  toasts: Toast[];

  load: (id: string) => Promise<void>;
  reload: () => Promise<void>;
  edit: (docKey: DocKey, recipe: (draft: any) => void, opts?: { coalesceKey?: string }) => void;
  setDoc: (docKey: DocKey, value: any) => void;
  createUniforms: (initial?: any) => void;
  removeUniforms: () => void;
  undo: () => void;
  redo: () => void;
  saveNow: () => Promise<void>;
  refreshFiles: () => Promise<void>;
  syncDocFromDisk: (docKey: DocKey, value: any) => void;
  resetHistory: () => void;
  notify: (kind: Toast['kind'], message: string) => void;
  dismissToast: (id: string) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;

function scheduleSave(delay = 1400) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void useEditor.getState().saveNow();
  }, delay);
}

function rootPatchValue(patches: Patch[]): { isRoot: boolean; value: any } {
  if (patches.length === 1 && patches[0].path.length === 0) {
    return { isRoot: true, value: (patches[0] as any).value };
  }
  return { isRoot: false, value: undefined };
}

function applyHistoryPatches(doc: any, patches: Patch[]): any {
  const { isRoot, value } = rootPatchValue(patches);
  if (isRoot) return value ?? null;
  if (doc === null || doc === undefined) return doc;
  return applyPatches(doc, patches);
}

export const useEditor = create<EditorState>((set, get) => ({
  projectId: null,
  meta: null,
  docs: { mod: null, roster: null, schedule: null, uniforms: null },
  paths: null,
  files: [],
  parseErrors: [],
  loading: false,
  loadError: null,
  dirty: { mod: false, roster: false, schedule: false, uniforms: false },
  deleteUniforms: false,
  hadUniformsInitially: false,
  history: [],
  future: [],
  saveState: 'idle',
  saveError: null,
  lastSavedAt: null,
  revision: 0,
  toasts: [],

  load: async (id: string) => {
    if (get().projectId === id && get().meta) return;
    set({ loading: true, loadError: null });
    try {
      const bundle: Bundle = await getBackend().getProject(id);
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      set({
        projectId: id,
        meta: bundle.meta,
        docs: {
          mod: bundle.mod,
          roster: bundle.roster,
          schedule: bundle.schedule,
          uniforms: bundle.uniforms,
        },
        paths: bundle.paths,
        files: bundle.files,
        parseErrors: bundle.parseErrors,
        dirty: { mod: false, roster: false, schedule: false, uniforms: false },
        deleteUniforms: false,
        hadUniformsInitially: bundle.uniforms !== null,
        history: [],
        future: [],
        loading: false,
        saveState: 'saved',
        saveError: null,
        lastSavedAt: Date.now(),
        revision: 0,
      });
    } catch (err: any) {
      set({ loading: false, loadError: err?.message || 'Не удалось загрузить проект' });
    }
  },

  reload: async () => {
    const id = get().projectId;
    if (!id) return;
    const bundle = await getBackend().getProject(id);
    set({
      meta: bundle.meta,
      docs: {
        mod: bundle.mod,
        roster: bundle.roster,
        schedule: bundle.schedule,
        uniforms: bundle.uniforms,
      },
      paths: bundle.paths,
      files: bundle.files,
      parseErrors: bundle.parseErrors,
      dirty: { mod: false, roster: false, schedule: false, uniforms: false },
      deleteUniforms: false,
      hadUniformsInitially: bundle.uniforms !== null,
      history: [],
      future: [],
      saveState: 'saved',
      revision: 0,
      lastSavedAt: Date.now(),
    });
  },

  edit: (docKey, recipe, opts) => {
    const state = get();
    const current = state.docs[docKey];
    if (current === null || current === undefined) return;
    const [next, patches, inverse] = produceWithPatches(current, recipe as any) as unknown as [any, Patch[], Patch[]];
    if (!patches.length) return;
    const now = Date.now();
    set((s) => {
      const history = [...s.history];
      const last = history[history.length - 1];
      if (
        opts?.coalesceKey &&
        last &&
        last.docKey === docKey &&
        last.coalesceKey === opts.coalesceKey &&
        now - last.time < 800
      ) {
        history[history.length - 1] = {
          ...last,
          patches: [...last.patches, ...patches],
          inverse: [...inverse, ...last.inverse],
          time: now,
        };
      } else {
        history.push({ docKey, patches, inverse, time: now, coalesceKey: opts?.coalesceKey });
        if (history.length > 80) history.shift();
      }
      return {
        docs: { ...s.docs, [docKey]: next },
        history,
        future: [],
        dirty: { ...s.dirty, [docKey]: true },
        saveState: 'idle',
        revision: s.revision + 1,
      };
    });
    scheduleSave();
  },

  setDoc: (docKey, value) => {
    const state = get();
    const previous = state.docs[docKey];
    if (JSON.stringify(value) === JSON.stringify(previous)) return;
    const now = Date.now();
    set((s) => ({
      docs: { ...s.docs, [docKey]: value },
      history: [
        ...s.history,
        {
          docKey,
          patches: [{ op: 'replace', path: [], value } as Patch],
          inverse: [{ op: 'replace', path: [], value: previous } as Patch],
          time: now,
        },
      ].slice(-80),
      future: [],
      dirty: { ...s.dirty, [docKey]: value === null ? false : true },
      deleteUniforms: docKey === 'uniforms' && value === null ? true : s.deleteUniforms,
      saveState: 'idle',
      revision: s.revision + 1,
    }));
    scheduleSave();
  },

  createUniforms: (initial) => {
    const uniforms = initial ?? {
      teams: Object.fromEntries(
        (get().docs.roster?.teams || []).map((team: any) => [
          team.id,
          {
            home: {
              jersey: team.primaryColor || '#1a2432',
              trim: team.secondaryColor || '#ffffff',
              helmet: team.primaryColor || '#1a2432',
            },
            away: {
              jersey: '#FFFFFF',
              trim: team.primaryColor || '#1a2432',
              helmet: '#FFFFFF',
            },
            alternates: [],
          },
        ]),
      ),
    };
    get().setDoc('uniforms', uniforms);
  },

  removeUniforms: () => {
    get().setDoc('uniforms', null);
  },

  undo: () => {
    const state = get();
    const entry = state.history[state.history.length - 1];
    if (!entry) return;
    const doc = state.docs[entry.docKey];
    let restored: any;
    try {
      restored = applyHistoryPatches(doc, entry.inverse);
    } catch {
      return;
    }
    set({
      docs: { ...state.docs, [entry.docKey]: restored },
      history: state.history.slice(0, -1),
      future: [...state.future, entry],
      dirty: { ...state.dirty, [entry.docKey]: true },
      deleteUniforms: entry.docKey === 'uniforms' && restored === null ? true : state.deleteUniforms,
      saveState: 'idle',
      revision: state.revision + 1,
    });
    scheduleSave();
  },

  redo: () => {
    const state = get();
    const entry = state.future[state.future.length - 1];
    if (!entry) return;
    const doc = state.docs[entry.docKey];
    let restored: any;
    try {
      restored = applyHistoryPatches(doc, entry.patches);
    } catch {
      return;
    }
    set({
      docs: { ...state.docs, [entry.docKey]: restored },
      history: [...state.history, entry],
      future: state.future.slice(0, -1),
      dirty: { ...state.dirty, [entry.docKey]: true },
      deleteUniforms: entry.docKey === 'uniforms' && restored === null ? true : state.deleteUniforms,
      saveState: 'idle',
      revision: state.revision + 1,
    });
    scheduleSave();
  },

  saveNow: async () => {
    const state = get();
    const id = state.projectId;
    if (!id) return;
    const keys = DOC_KEYS.filter((key) => state.dirty[key]);
    const deleting = state.deleteUniforms;
    if (!keys.length && !deleting) {
      if (state.saveState !== 'saving') set({ saveState: 'saved' });
      return;
    }
    if (state.saveState === 'saving') {
      while (get().saveState === 'saving') {
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      const after = get();
      if (DOC_KEYS.some((key) => after.dirty[key]) || after.deleteUniforms) {
        await get().saveNow();
      }
      return;
    }
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const payload: any = {};
    for (const key of keys) payload[key] = state.docs[key];
    if (deleting) payload.deleteUniforms = true;
    const startedRevision = state.revision;
    set({ saveState: 'saving', saveError: null });
    try {
      const res = await getBackend().saveDocs(id, payload);
      set((s) => {
        const clean = s.revision === startedRevision;
        const modFromServer =
          payload.mod === undefined && res.mod && typeof res.mod === 'object'
            ? { docs: { ...s.docs, mod: res.mod } }
            : {};
        return {
          ...modFromServer,
          meta: { ...s.meta, ...res.meta },
          paths: res.paths,
          files: res.files,
          lastSavedAt: Date.now(),
          saveState: clean ? 'saved' : 'idle',
          saveError: null,
          dirty: clean ? { mod: false, roster: false, schedule: false, uniforms: false } : s.dirty,
          deleteUniforms: clean ? false : s.deleteUniforms,
        };
      });
      if (get().revision !== startedRevision) scheduleSave(250);
    } catch (err: any) {
      set({ saveState: 'error', saveError: err?.message || 'Не удалось сохранить изменения' });
      get().notify('error', err?.message || 'Не удалось сохранить изменения');
    }
  },

  refreshFiles: async () => {
    const id = get().projectId;
    if (!id) return;
    try {
      const res = await getBackend().getFiles(id);
      set((s) => ({ files: res.files, meta: { ...s.meta, ...res.meta }, paths: res.paths }));
    } catch {
      /* silent */
    }
  },

  syncDocFromDisk: (docKey, value) => {
    set((s) => ({
      docs: { ...s.docs, [docKey]: value },
      dirty: { ...s.dirty, [docKey]: false },
      saveState: 'saved',
      lastSavedAt: Date.now(),
    }));
  },

  resetHistory: () => set({ history: [], future: [] }),

  notify: (kind, message) => {
    const id = `toast-${++toastSeq}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 6500 : 3800);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (event) => {
    const { saveState, dirty } = useEditor.getState();
    const hasDirty = DOC_KEYS.some((key) => dirty[key]) || saveState === 'saving';
    if (hasDirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}
