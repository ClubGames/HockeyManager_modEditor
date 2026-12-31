import type { Bundle, FileEntry, Paths, ProjectMeta } from '../types';

export type BackendMode = 'remote' | 'local';

export interface ExampleInfo {
  name: string;
  size: number;
}

export interface SaveDocsPayload {
  mod?: any;
  roster?: any;
  schedule?: any;
  uniforms?: any;
  deleteUniforms?: boolean;
}

export interface SaveDocsResult {
  meta: ProjectMeta;
  paths: Paths;
  files: FileEntry[];
  mod?: any;
  updatedAt: string;
}

export interface Backend {
  mode: BackendMode;
  listProjects(): Promise<{ projects: ProjectMeta[] }>;
  examples(): Promise<{ examples: ExampleInfo[] }>;
  importProject(file: File): Promise<{ meta: ProjectMeta }>;
  importExample(name: string): Promise<{ meta: ProjectMeta }>;
  getProject(id: string): Promise<Bundle>;
  getFiles(id: string): Promise<{ files: FileEntry[]; meta: ProjectMeta; paths: Paths }>;
  saveDocs(id: string, body: SaveDocsPayload): Promise<SaveDocsResult>;
  rename(id: string, name: string): Promise<{ meta: ProjectMeta }>;
  remove(id: string): Promise<{ ok: boolean }>;
  duplicate(id: string): Promise<{ meta: ProjectMeta }>;
  reset(id: string): Promise<{ meta: ProjectMeta }>;
  getFile(id: string, path: string): Promise<{ path: string; content: string; size: number }>;
  putFile(id: string, path: string, content: string): Promise<{ ok: boolean }>;
  deleteFile(id: string, path: string): Promise<{ ok: boolean }>;
  upload(id: string, file: File | Blob, path: string): Promise<{ ok: boolean; path: string; size: number }>;
  /** Browser URL for a project asset (remote endpoint or object URL in local mode). */
  assetUrl(id: string, path: string): string | null;
  downloadExport(id: string): Promise<void>;
  downloadFile(id: string, path: string): Promise<void>;
}
