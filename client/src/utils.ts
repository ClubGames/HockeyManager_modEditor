import { getBackend } from './backend';

export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export const isRemoteUrl = (value: unknown): boolean =>
  typeof value === 'string' && /^(https?:|data:|blob:)/i.test(value);

/** Resolve an image reference from a mod to a browser URL. */
export function imageUrl(projectId: string | null | undefined, ref: unknown): string | null {
  if (typeof ref !== 'string' || !ref.trim()) return null;
  if (/^(https?:|data:|blob:)/i.test(ref)) return ref;
  const clean = ref.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!projectId) return null;
  return getBackend().assetUrl(projectId, clean);
}

/** Normalise a mod-relative file reference. */
export const normalizeRef = (ref: unknown): string | null => {
  if (typeof ref !== 'string' || !ref.trim() || /^(https?:|data:|blob:)/i.test(ref)) return null;
  return ref.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
};

export const fmtNumber = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value)
    : '—';

export function fmtMoney(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    const n = value / 1_000_000_000;
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(n)} млрд ₽`;
  }
  if (abs >= 1_000_000) {
    const n = value / 1_000_000;
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(n)} млн ₽`;
  }
  if (abs >= 1_000) {
    const n = value / 1_000;
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(n)} тыс. ₽`;
  }
  return `${fmtNumber(value)} ₽`;
}

export const fmtBytes = (bytes: number | null | undefined) => {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: unit === 0 ? 0 : 1 }).format(value)} ${units[unit]}`;
};

export function fmtDate(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

export function fmtDateTime(value: string | number | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function relativeTime(value: string | number | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '—';
  if (diff < 45_000) return 'только что';
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} дн назад`;
  return fmtDate(date);
}

export const POSITION_LABELS: Record<string, string> = {
  В: 'Вратарь',
  З: 'Защитник',
  Ц: 'Центральный',
  ЛК: 'Левый край',
  ПК: 'Правый край',
  G: 'Вратарь',
  D: 'Защитник',
  C: 'Центральный',
  LW: 'Левый край',
  RW: 'Правый край',
};

export const positionLabel = (pos: unknown) =>
  typeof pos === 'string' ? POSITION_LABELS[pos] || pos : '—';

export const isGoalie = (pos: unknown) => pos === 'В' || pos === 'G';

export const SKATER_SKILLS = [
  { key: 'skating', label: 'Катание' },
  { key: 'shooting', label: 'Бросок' },
  { key: 'passing', label: 'Пас' },
  { key: 'puckControl', label: 'Владение' },
  { key: 'checking', label: 'Силовой' },
  { key: 'defense', label: 'Оборона' },
];

export const GOALIE_SKILLS = [
  { key: 'reflexes', label: 'Реакция' },
  { key: 'positioning', label: 'Позиция' },
  { key: 'reboundControl', label: 'Отскоки' },
  { key: 'puckHandling', label: 'Игра клюшкой' },
  { key: 'endurance', label: 'Выносливость' },
];

export const SKILL_LABELS: Record<string, string> = {
  skating: 'Катание',
  shooting: 'Бросок',
  passing: 'Пас',
  puckControl: 'Владение',
  checking: 'Силовой',
  defense: 'Оборона',
  reflexes: 'Реакция',
  positioning: 'Позиция',
  reboundControl: 'Отскоки',
  puckHandling: 'Игра клюшкой',
  endurance: 'Выносливость',
  faceoffs: 'Вбрасывания',
  discipline: 'Дисциплина',
  leadership: 'Лидерство',
  speed: 'Скорость',
  strength: 'Сила',
};

export const skillLabel = (key: string) => SKILL_LABELS[key] || key;

export function skillsFor(position: unknown, skills: Record<string, any> | undefined) {
  const keys = Object.keys(skills || {});
  if (isGoalie(position)) {
    return GOALIE_SKILLS.filter((s) => keys.includes(s.key)).concat(
      keys.filter((k) => !GOALIE_SKILLS.some((s) => s.key === k)).map((k) => ({ key: k, label: skillLabel(k) })),
    );
  }
  return SKATER_SKILLS.filter((s) => keys.includes(s.key)).concat(
    keys.filter((k) => !SKATER_SKILLS.some((s) => s.key === k)).map((k) => ({ key: k, label: skillLabel(k) })),
  );
}

export const payrollOf = (team: any): number => {
  const players = Array.isArray(team?.players) ? team.players : [];
  return players.reduce((sum: number, p: any) => {
    const salary = Number(p?.contract?.salary);
    return sum + (Number.isFinite(salary) ? salary : 0);
  }, 0);
};

export const contractSum = (team: any) => payrollOf(team);

export function overallFromSkills(player: any): number | null {
  const skills = player?.skills;
  if (!skills || typeof skills !== 'object') return null;
  const goalie = isGoalie(player?.position);
  const relevant = goalie
    ? GOALIE_SKILLS.map((s) => skills[s.key])
    : SKATER_SKILLS.slice(0, 4).map((s) => skills[s.key]);
  const values = relevant.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!values.length) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  if (typeof hex !== 'string') return null;
  let value = hex.trim().replace('#', '');
  if (value.length === 3) value = value.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(value)) return null;
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

export function colorWithAlpha(hex: unknown, alpha: number): string {
  const rgb = hexToRgb(String(hex || ''));
  if (!rgb) return `rgba(92, 200, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function contrastText(hex: unknown): string {
  const rgb = hexToRgb(String(hex || ''));
  if (!rgb) return '#ffffff';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.62 ? '#0b1220' : '#ffffff';
}

export const isValidHex = (value: unknown) =>
  typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());

export const uid = (prefix = 'id') =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const plural = (n: number, one: string, few: string, many: string) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
};

export const withCount = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`;

/**
 * On narrow screens list and detail columns stack vertically: after picking an
 * item deep in a list, bring its editor panel into view instead of asking the
 * user to scroll back up manually.
 */
export function revealIfNeeded(element: HTMLElement | null | undefined, offset = 84): void {
  if (!element || typeof window === 'undefined') return;
  const rect = element.getBoundingClientRect();
  const viewport = window.innerHeight || document.documentElement.clientHeight || 0;
  if (rect.top >= offset && rect.bottom <= viewport) return;
  if (rect.top < offset && rect.bottom > 0 && rect.height > viewport * 0.8) return;
  element.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

export const readTextFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });

export const sortBy = <T,>(items: T[], pick: (item: T) => number | string, dir: 1 | -1 = 1) =>
  [...items].sort((a, b) => {
    const av = pick(a);
    const bv = pick(b);
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av).localeCompare(String(bv), 'ru') * dir;
  });

export const safeJson = (value: any, space = 2) => {
  try {
    return JSON.stringify(value, null, space);
  } catch {
    return '';
  }
};

export const isEditableText = (path: string) =>
  /\.(json|md|markdown|txt|csv|tsv|ya?ml|js|ts|css|html|xml|svg)$/i.test(path);

export const isImage = (path: string) => /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i.test(path);

export const basename = (path: string) => path.split('/').pop() || path;

export const dirname = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export const extname = (path: string) => {
  const base = basename(path);
  const idx = base.lastIndexOf('.');
  return idx > 0 ? base.slice(idx + 1).toLowerCase() : '';
};

export const deepClone = <T,>(value: T): T => {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      /* fall through */
    }
  }
  return JSON.parse(JSON.stringify(value));
};

export const groupBy = <T,>(items: T[], key: (item: T) => string) => {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
};
