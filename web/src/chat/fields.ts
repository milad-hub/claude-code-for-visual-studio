import type { CliEvent } from '../host.ts';

export type FieldValue = string | number | boolean | string[];
export interface Field {
  name: string;
  title: string;
  hint: string;
  kind: 'text' | 'number' | 'flag' | 'one' | 'many';
  required: boolean;
  start?: FieldValue;
  options: [string, string][];
  format: string;
  whole: boolean;
  min?: number;
  max?: number;
}

const formats: Record<string, string> = { email: 'email', uri: 'url', date: 'date', 'date-time': 'datetime-local' };
const isObject = (value: unknown): value is CliEvent => !!value && typeof value === 'object' && !Array.isArray(value);
const number = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined);

function optionsOf(schema: CliEvent): [string, string][] | null | undefined {
  const titled = schema.oneOf ?? schema.anyOf;
  const listed = titled ?? schema.enum;
  if (listed === undefined) return undefined;
  if (!Array.isArray(listed) || !listed.length) return null;
  const named = (item: CliEvent): [unknown, unknown] => [item?.const, item?.title ?? item?.const];
  const plain = (item: unknown, i: number): [unknown, unknown] => [item, schema.enumNames?.[i] ?? item];
  const options = listed.map(titled ? named : plain);
  return options.every((pair): pair is [string, string] => pair.every((part) => typeof part === 'string')) ? options : null;
}

function kindOf(schema: CliEvent): Pick<Field, 'kind'> & Partial<Field> | null {
  if (schema.type === 'array') {
    const options = isObject(schema.items) && optionsOf(schema.items);
    return options ? { kind: 'many', options, min: number(schema.minItems), max: number(schema.maxItems) } : null;
  }
  const options = optionsOf(schema);
  if (options === null || (options && schema.type !== 'string')) return null;
  if (options) return { kind: 'one', options };
  if (schema.type === 'string') return { kind: 'text', min: number(schema.minLength), max: number(schema.maxLength) };
  if (schema.type === 'number' || schema.type === 'integer') return { kind: 'number', min: number(schema.minimum), max: number(schema.maximum) };
  return schema.type === 'boolean' ? { kind: 'flag' } : null;
}

function fieldOf(name: string, schema: unknown, required: boolean): Field | null {
  if (!isObject(schema)) return null;
  const kind = kindOf(schema);
  return kind && {
    name,
    title: String(schema.title ?? name),
    hint: String(schema.description ?? ''),
    required,
    start: schema.default ?? undefined,
    options: [],
    format: formats[schema.format] ?? 'text',
    whole: schema.type === 'integer',
    ...kind,
  };
}

export function fieldsOf(request: CliEvent): Field[] | null {
  const schema = request.requested_schema;
  if (!isObject(schema) || schema.type !== 'object') return null;
  const properties = isObject(schema.properties) ? schema.properties : {};
  const required: unknown[] = Array.isArray(schema.required) ? schema.required : [];
  const names = Object.keys(properties);
  const wanted: string[] = Array.isArray(request.property_order) ? request.property_order : [];
  const order = wanted.filter((name) => names.includes(name));
  if (!required.every((name) => names.includes(name as string))) return null;
  const fields = [...new Set([...order, ...names])].map((name) => fieldOf(name, properties[name], required.includes(name)));
  return fields.includes(null) ? null : (fields as Field[]);
}

export function safeLink(address: unknown): URL | null {
  const url = typeof address === 'string' && URL.canParse(address) ? new URL(address) : null;
  return url?.protocol === 'https:' && !url.username && !url.password ? url : null;
}
