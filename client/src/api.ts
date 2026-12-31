import type { Bundle, FileEntry, Paths, ProjectMeta } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error('Нет соединения с сервером. Проверьте, что приложение запущено.');
  }
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Ошибка ${res.status}`;
    if (contentType.includes('application/json')) {
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch {
        /* ignore */
      }
    } else {
      const text = await res.text().catch(() => '');
      if (text && text.length < 300) message = text;
    }
    throw new Error(message);
  }
  if (contentType.includes('application/json')) return (await res.json()) as T;
  return (await res.text()) as unknown as T;
}

const enc = encodeURIComponent;

export const api = {
  listProjects: () => request<{ projects: ProjectMeta[] }>('/api/projects'),

  examples: () => request<{ examples: { name: string; size: number }[] }>('/api/examples'),

  importProject: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ meta: ProjectMeta }>('/api/projects', { method: 'POST', body: form });
  },

  importExample: (name: string) =>
    request<{ meta: ProjectMeta }>(`/api/projects/examples/${enc(name)}`, { method: 'POST' }),

  getProject: (id: string) => request<Bundle>(`/api/projects/${enc(id)}`),

  getFiles: (id: string) =>
    request<{ files: FileEntry[]; meta: ProjectMeta; paths: Paths }>(`/api/projects/${enc(id)}/files`),

  saveDocs: (
    id: string,
    body: { mod?: any; roster?: any; schedule?: any; uniforms?: any; deleteUniforms?: boolean },
  ) =>
    request<{ meta: ProjectMeta; paths: Paths; files: FileEntry[]; mod?: any; updatedAt: string }>(
      `/api/projects/${enc(id)}/docs`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    ),

  rename: (id: string, name: string) =>
    request<{ meta: ProjectMeta }>(`/api/projects/${enc(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),

  remove: (id: string) => request<{ ok: boolean }>(`/api/projects/${enc(id)}`, { method: 'DELETE' }),

  duplicate: (id: string) =>
    request<{ meta: ProjectMeta }>(`/api/projects/${enc(id)}/duplicate`, { method: 'POST' }),

  reset: (id: string) => request<{ meta: ProjectMeta }>(`/api/projects/${enc(id)}/reset`, { method: 'POST' }),

  getFile: (id: string, path: string) =>
    request<{ path: string; content: string; size: number }>(
      `/api/projects/${enc(id)}/file?path=${enc(path)}`,
    ),

  putFile: (id: string, path: string, content: string) =>
    request<{ ok: boolean }>(`/api/projects/${enc(id)}/file`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, content }),
    }),

  deleteFile: (id: string, path: string) =>
    request<{ ok: boolean }>(`/api/projects/${enc(id)}/file?path=${enc(path)}`, { method: 'DELETE' }),

  upload: (id: string, file: File | Blob, path: string) => {
    const form = new FormData();
    form.append('file', file, path.split('/').pop() || 'file.bin');
    form.append('path', path);
    return request<{ ok: boolean; path: string; size: number }>(`/api/projects/${enc(id)}/upload`, {
      method: 'POST',
      body: form,
    });
  },

  assetUrl: (id: string, path: string) => `/api/projects/${enc(id)}/asset?path=${enc(path)}`,

  exportUrl: (id: string) => `/api/projects/${enc(id)}/export`,
};
