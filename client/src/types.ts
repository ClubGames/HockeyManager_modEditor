export type DocKey = 'mod' | 'roster' | 'schedule' | 'uniforms';

export interface Paths {
  mod: string | null;
  roster: string | null;
  schedule: string | null;
  uniforms: string | null;
}

export interface FileEntry {
  path: string;
  size: number;
  mtime?: string;
}

export interface ProjectMeta {
  id: string;
  name: string;
  root: string;
  sourceName: string | null;
  createdAt: string;
  updatedAt: string;
  teams: number;
  players: number;
  cover: string | null;
  accent: string;
  paths: Paths;
  files: number;
  bytes: number;
  original: boolean;
  /** True when the user renamed the project manually. */
  customName?: boolean;
}

export interface Bundle {
  meta: ProjectMeta;
  mod: any;
  roster: any;
  schedule: any;
  uniforms: any;
  files: FileEntry[];
  paths: Paths;
  parseErrors: string[];
}

export interface SkillDef {
  key: string;
  label: string;
}

export interface CheckItem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  page?: string;
  teamId?: string;
  count?: number;
  items?: string[];
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
