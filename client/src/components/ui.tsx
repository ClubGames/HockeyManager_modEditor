import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { cn, clamp, fmtNumber, isValidHex } from '../utils';
import { Icon } from './Icon';
import { useEditor } from '../store';

/* ------------------------------ buttons ------------------------------ */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: string;
  iconRight?: string;
  loading?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      className={cn('btn', `btn-${variant}`, `btn-${size}`, !children && icon && 'btn-icon-only', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <span className="spinner spinner-sm" /> : icon ? <Icon name={icon} size={size === 'sm' ? 15 : 17} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} size={size === 'sm' ? 15 : 17} /> : null}
    </button>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: string;
  label: string;
  size?: Size;
  variant?: Variant;
  active?: boolean;
}

export function IconButton({ icon, label, size = 'md', variant = 'ghost', active, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cn('btn', `btn-${variant}`, `btn-${size}`, 'btn-icon-only', active && 'is-active', className)}
      {...rest}
    >
      <Icon name={icon} size={size === 'sm' ? 16 : 18} />
    </button>
  );
}

/* ------------------------------ fields ------------------------------ */

interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
  inline?: boolean;
}

export function Field({ label, hint, error, children, className, inline }: FieldProps) {
  return (
    <label className={cn('field', inline && 'field-inline', className)}>
      {label ? <span className="field-label">{label}</span> : null}
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string | number | null | undefined;
  onValueChange: (value: string) => void;
  mono?: boolean;
}

export function TextInput({ value, onValueChange, className, mono, ...rest }: TextInputProps) {
  return (
    <input
      className={cn('input', mono && 'input-mono', className)}
      value={value ?? ''}
      onChange={(e) => onValueChange(e.target.value)}
      spellCheck={false}
      {...rest}
    />
  );
}

interface NumberInputProps {
  value: number | null | undefined;
  onValueChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  onBlur?: () => void;
}

export function NumberInput({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  suffix,
  className,
  placeholder,
  disabled,
  id,
  onBlur,
}: NumberInputProps) {
  const [draft, setDraft] = useState<string>(value === null || value === undefined ? '' : String(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value === null || value === undefined ? '' : String(value));
  }, [value]);

  const commit = (raw: string) => {
    const trimmed = raw.replace(/\s/g, '').replace(',', '.');
    if (trimmed === '') {
      onValueChange(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    let next = parsed;
    if (typeof min === 'number') next = Math.max(min, next);
    if (typeof max === 'number') next = Math.min(max, next);
    onValueChange(next);
  };

  return (
    <div className={cn('number-input', suffix && 'has-suffix', className)}>
      <input
        id={id}
        className="input"
        type="number"
        inputMode="decimal"
        value={draft}
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          commit(e.target.value);
        }}
        onBlur={() => {
          focused.current = false;
          commit(draft);
          onBlur?.();
        }}
      />
      {suffix ? <span className="input-suffix">{suffix}</span> : null}
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  options: { value: string; label: string; disabled?: boolean }[];
  placeholder?: string;
}

export function Select({ options, placeholder, className, ...rest }: SelectProps) {
  return (
    <div className={cn('select-wrap', className)}>
      <select className="input select" {...rest}>
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={15} className="select-chevron" />
    </div>
  );
}

interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> {
  value: string;
  onValueChange: (value: string) => void;
}

export function Textarea({ value, onValueChange, className, ...rest }: TextareaProps) {
  return (
    <textarea className={cn('input textarea', className)} value={value} onChange={(e) => onValueChange(e.target.value)} {...rest} />
  );
}

interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  tone?: 'default' | 'hot';
}

export function Slider({ value, onChange, min = 1, max = 99, step = 1, tone = 'default' }: SliderProps) {
  const pct = ((clamp(value, min, max) - min) / (max - min)) * 100;
  return (
    <div className={cn('slider', tone === 'hot' && 'slider-hot')}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamp(value, min, max)}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--pct': `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}

interface ColorInputProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}

export function ColorInput({ value, onChange, label }: ColorInputProps) {
  const [draft, setDraft] = useState(value || '#000000');
  useEffect(() => setDraft(value || '#000000'), [value]);
  const valid = isValidHex(draft);
  return (
    <div className="color-input">
      <span className="color-swatch" style={{ background: valid ? draft : '#222' }}>
        <input
          aria-label={label || 'Цвет'}
          type="color"
          value={valid ? draft : '#000000'}
          onChange={(e) => {
            setDraft(e.target.value.toUpperCase());
            onChange(e.target.value.toUpperCase());
          }}
        />
      </span>
      <input
        className={cn('input input-mono color-hex', !valid && 'input-invalid')}
        value={draft}
        spellCheck={false}
        onChange={(e) => {
          const next = e.target.value.toUpperCase();
          setDraft(next);
          if (isValidHex(next)) onChange(next);
        }}
        onBlur={() => {
          if (!valid) setDraft(value || '#000000');
        }}
      />
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  hint?: ReactNode;
}

export function Toggle({ checked, onChange, label, hint }: ToggleProps) {
  return (
    <label className="toggle-row">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={cn('toggle', checked && 'is-on')}
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-knob" />
      </button>
      {label ? (
        <span className="toggle-text">
          <span>{label}</span>
          {hint ? <span className="toggle-hint">{hint}</span> : null}
        </span>
      ) : null}
    </label>
  );
}

/* ------------------------------ layout bits ------------------------------ */

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'violet';
  className?: string;
}) {
  return <span className={cn('badge', `badge-${tone}`, className)}>{children}</span>;
}

export function Panel({
  title,
  subtitle,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  flush,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
}) {
  return (
    <section className={cn('panel', className)}>
      {title || actions ? (
        <header className="panel-head">
          <div className="panel-head-text">
            {icon ? (
              <span className="panel-icon">
                <Icon name={icon} size={17} />
              </span>
            ) : null}
            <div>
              {title ? <h2 className="panel-title">{title}</h2> : null}
              {subtitle ? <p className="panel-subtitle">{subtitle}</p> : null}
            </div>
          </div>
          {actions ? <div className="panel-actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn('panel-body', flush && 'panel-body-flush', bodyClassName)}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: string;
  tone?: 'accent' | 'success' | 'warning' | 'danger';
}) {
  return (
    <div className={cn('stat', tone && `stat-${tone}`)}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon ? <Icon name={icon} size={15} className="stat-icon" /> : null}
      </div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon = 'sparkles',
  title,
  description,
  action,
  compact,
}: {
  icon?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cn('empty', compact && 'empty-compact')}>
      <span className="empty-icon">
        <Icon name={icon} size={compact ? 20 : 26} />
      </span>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="loading-state">
      <span className="spinner" />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function ProgressBar({
  value,
  max,
  tone = 'accent',
  height = 8,
  label,
}: {
  value: number;
  max: number;
  tone?: 'accent' | 'success' | 'warning' | 'danger';
  height?: number;
  label?: string;
}) {
  const pct = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
  const over = max > 0 && value > max;
  return (
    <div className={cn('progress', `progress-${over ? 'danger' : tone}`)} title={label}>
      <span className="progress-fill" style={{ width: `${pct}%`, height }} />
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Поиск…',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('search-input', className)}>
      <Icon name="search" size={16} />
      <input
        className="input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
      {value ? (
        <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Очистить">
          <Icon name="close" size={14} />
        </button>
      ) : null}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
}: {
  value: T;
  options: { value: T; label: ReactNode; icon?: string }[];
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div className={cn('segmented', size === 'sm' && 'segmented-sm')}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={cn('segmented-item', value === opt.value && 'is-active')}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon ? <Icon name={opt.icon} size={14} /> : null}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ value, label = 'Скопировать' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      icon={copied ? 'check' : 'copy'}
      label={copied ? 'Скопировано' : label}
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* ignore */
        }
      }}
    />
  );
}

export function Money({ value }: { value: number | null | undefined }) {
  return <span className="tnum">{fmtNumber(value)}</span>;
}

/* ------------------------------ overlays ------------------------------ */

const ModalCtx = createContext<{ close: () => void }>({ close: () => {} });
export const useModal = () => useContext(ModalCtx);

function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active, onEscape]);
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEscape(open, onClose);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <ModalCtx.Provider value={{ close: onClose }}>
      <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className={cn('modal', `modal-${size}`)} role="dialog" aria-modal="true">
          <header className="modal-head">
            <div>
              {title ? <h2>{title}</h2> : null}
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
            <IconButton icon="close" label="Закрыть" onClick={onClose} />
          </header>
          <div className="modal-body">{children}</div>
          {footer ? <footer className="modal-foot">{footer}</footer> : null}
        </div>
      </div>
    </ModalCtx.Provider>,
    document.body,
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEscape(open, onClose);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="overlay overlay-right" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className={cn('drawer', wide && 'drawer-wide')} role="dialog" aria-modal="true">
        <header className="drawer-head">
          <div>
            {title ? <h2>{title}</h2> : null}
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <IconButton icon="close" label="Закрыть" onClick={onClose} />
        </header>
        <div className="drawer-body">{children}</div>
        {footer ? <footer className="drawer-foot">{footer}</footer> : null}
      </aside>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Удалить',
  cancelLabel = 'Отмена',
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="confirm-message">{message}</p>
    </Modal>
  );
}

export function Toasts() {
  const toasts = useEditor((s) => s.toasts);
  const dismiss = useEditor((s) => s.dismissToast);
  if (!toasts.length) return null;
  return createPortal(
    <div className="toasts">
      {toasts.map((toast) => (
        <div key={toast.id} className={cn('toast', `toast-${toast.kind}`)}>
          <Icon
            name={toast.kind === 'success' ? 'checkCircle' : toast.kind === 'error' ? 'alert' : 'info'}
            size={18}
          />
          <span>{toast.message}</span>
          <button type="button" onClick={() => dismiss(toast.id)} aria-label="Закрыть">
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

/* ------------------------------ misc ------------------------------ */

export function FileDrop({
  onFiles,
  accept = '.zip',
  multiple = false,
  title = 'Перетащите ZIP-архив сюда',
  hint = 'или нажмите, чтобы выбрать файл',
  disabled,
}: {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const id = useId();
  return (
    <div
      className={cn('dropzone', dragging && 'is-dragging', disabled && 'is-disabled')}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (disabled) return;
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
      onClick={() => !disabled && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
      }}
    >
      <input
        id={id}
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length) onFiles(multiple ? files : files.slice(0, 1));
          e.target.value = '';
        }}
      />
      <span className="dropzone-icon">
        <Icon name="upload" size={22} />
      </span>
      <div className="dropzone-text">
        <strong>{title}</strong>
        <span>{hint}</span>
      </div>
    </div>
  );
}

export function InlineEdit({
  value,
  onCommit,
  className,
  placeholder,
  type = 'text',
}: {
  value: string;
  onCommit: (value: string) => void;
  className?: string;
  placeholder?: string;
  type?: 'text' | 'number';
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  if (!editing) {
    return (
      <button
        type="button"
        className={cn('inline-edit', className)}
        onClick={() => setEditing(true)}
        title="Нажмите, чтобы изменить"
      >
        {value || <span className="inline-edit-empty">{placeholder || '—'}</span>}
      </button>
    );
  }
  return (
    <input
      className={cn('input input-sm', className)}
      autoFocus
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setEditing(false);
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(value);
          setEditing(false);
        }
      }}
    />
  );
}
