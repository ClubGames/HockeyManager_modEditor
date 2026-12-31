import { getBackend } from './backend';
import { useEditor } from './store';
import { extname } from './utils';

/** Convert a mod-relative path to a project-source path (adds the mod root folder). */
export function toProjectPath(rel: string): string {
  const meta = useEditor.getState().meta;
  const clean = rel.replace(/^\/+/, '');
  return meta?.root ? `${meta.root}/${clean}` : clean;
}

export async function uploadModFile(relPath: string, file: File | Blob): Promise<string> {
  const { projectId, refreshFiles } = useEditor.getState();
  if (!projectId) throw new Error('Проект не открыт');
  await getBackend().upload(projectId, file, toProjectPath(relPath));
  await refreshFiles();
  return relPath;
}

export function extensionOf(file: File | Blob, fallback = 'png'): string {
  const name = (file as File).name || '';
  const ext = extname(name);
  if (ext) return ext;
  return fallback;
}

export function slugify(value: string, fallback = 'file'): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}
