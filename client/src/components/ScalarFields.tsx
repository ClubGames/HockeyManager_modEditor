import { Field, NumberInput, TextInput, Textarea, Toggle } from './ui';

interface ScalarFieldsProps {
  data: Record<string, any>;
  onChange: (key: string, value: any) => void;
  order?: string[];
  exclude?: string[];
  suffixFor?: Record<string, string>;
  labelFor?: Record<string, string>;
  columns?: number;
}

function humanize(key: string) {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Generic editor for a flat object of scalar values. Keeps unknown mod fields editable
 * instead of dropping them, which makes the editor usable with any mod layout.
 */
export function ScalarFields({
  data,
  onChange,
  order = [],
  exclude = [],
  suffixFor = {},
  labelFor = {},
  columns,
}: ScalarFieldsProps) {
  if (!data || typeof data !== 'object') return null;
  const scalarKeys = Object.keys(data).filter((key) => {
    if (exclude.includes(key)) return false;
    const value = data[key];
    return value === null || ['string', 'number', 'boolean'].includes(typeof value);
  });
  const ordered = [...order.filter((k) => scalarKeys.includes(k)), ...scalarKeys.filter((k) => !order.includes(k))];

  return (
    <div className="form-grid" style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
      {ordered.map((key) => {
        const value = data[key];
        const label = labelFor[key] || humanize(key);
        if (typeof value === 'boolean') {
          return (
            <Field key={key} label={label}>
              <Toggle checked={value} onChange={(next) => onChange(key, next)} />
            </Field>
          );
        }
        if (typeof value === 'number') {
          return (
            <Field key={key} label={label} hint={key}>
              <NumberInput
                value={value}
                suffix={suffixFor[key]}
                onValueChange={(next) => onChange(key, next ?? 0)}
              />
            </Field>
          );
        }
        if (typeof value === 'string' && value.length > 90) {
          return (
            <Field key={key} label={label} hint={key} className="span-2">
              <Textarea value={value} rows={4} onValueChange={(next) => onChange(key, next)} />
            </Field>
          );
        }
        return (
          <Field key={key} label={label} hint={key}>
            <TextInput value={value ?? ''} onValueChange={(next) => onChange(key, next)} />
          </Field>
        );
      })}
    </div>
  );
}
