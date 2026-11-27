export interface ValidationResult<T> {
  success: boolean;
  data?: T;
  errors?: Array<{ path?: string; message: string }>;
}

export type StandardSchemaV1<Input = unknown, Output = Input> = {
  '~standard': {
    version: 1;
    vendor: string;
    validate: (
      value: unknown
    ) =>
      | { value: Output; issues?: never }
      | { issues: ReadonlyArray<{ message: string; path?: ReadonlyArray<PropertyKey | { key: PropertyKey }> }>; value?: never }
      | Promise<
          | { value: Output; issues?: never }
          | { issues: ReadonlyArray<{ message: string; path?: ReadonlyArray<PropertyKey | { key: PropertyKey }> }>; value?: never }
        >;
  };
};

export type CustomValidatorFn<T> = (raw: unknown) => ValidationResult<T> | T;

export type SchemaValidator<T> =
  | StandardSchemaV1<unknown, T>
  | { parse: (raw: unknown) => T }
  | { safeParse: (raw: unknown) => { success: true; data: T } | { success: false; error: { issues?: Array<{ message: string; path?: Array<string | number> }> } } }
  | CustomValidatorFn<T>;

export function resolveValidator<T>(validator?: SchemaValidator<T>): (raw: unknown) => T {
  if (!validator) {
    return (raw: unknown) => raw as T;
  }

  if (typeof validator === 'object' && validator !== null && '~standard' in validator) {
    const std = (validator as StandardSchemaV1<unknown, T>)['~standard'];
    return (raw: unknown) => {
      const result = std.validate(raw);
      if (result instanceof Promise) {
        throw new Error('Async Standard Schema validation is not supported in synchronous document parsing.');
      }
      if (result.issues && result.issues.length > 0) {
        const msg = result.issues.map((i) => i.message).join('; ');
        throw new Error('Standard Schema validation failed: ' + msg);
      }
      return result.value as T;
    };
  }

  if (typeof validator === 'object' && validator !== null && 'parse' in validator && typeof validator.parse === 'function') {
    return (raw: unknown) => validator.parse(raw);
  }

  if (typeof validator === 'object' && validator !== null && 'safeParse' in validator && typeof validator.safeParse === 'function') {
    return (raw: unknown) => {
      const result = validator.safeParse(raw);
      if (!result.success) {
        const issues = result.error?.issues;
        const msg = issues ? issues.map((i) => (i.path ? i.path.join('.') + ': ' : '') + i.message).join('; ') : 'Validation failed';
        throw new Error(msg);
      }
      return result.data;
    };
  }

  if (typeof validator === 'function') {
    return (raw: unknown) => {
      const res = (validator as CustomValidatorFn<T>)(raw);
      if (typeof res === 'object' && res !== null && 'success' in res) {
        const vResult = res as ValidationResult<T>;
        if (!vResult.success) {
          const msg = vResult.errors ? vResult.errors.map((e) => (e.path ? e.path + ': ' : '') + e.message).join('; ') : 'Validation failed';
          throw new Error(msg);
        }
        return vResult.data as T;
      }
      return res as T;
    };
  }

  throw new Error('Invalid schema validator provided. Expected Standard Schema, Zod-like parse/safeParse, or validator function.');
}

export function defaultArticleValidator(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Article metadata must be an object.');
  }

  const obj = { ...(raw as Record<string, unknown>) };
  const errors: string[] = [];

  if (typeof obj.title !== 'string' || obj.title.trim().length === 0) {
    errors.push('title must be a non-empty string');
  }

  if (!obj.publishDate) {
    errors.push('publishDate is required');
  } else {
    const d = new Date(String(obj.publishDate));
    if (isNaN(d.getTime())) {
      errors.push('publishDate must be a valid date or date string');
    }
  }

  if (obj.status && !['draft', 'review', 'published', 'archived'].includes(String(obj.status))) {
    errors.push("status must be one of 'draft' | 'review' | 'published' | 'archived'");
  }

  if (errors.length > 0) {
    throw new Error('Article validation failed: ' + errors.join(', '));
  }

  return {
    ...obj,
    status: obj.status || 'draft',
    workId: obj.workId || (typeof obj.title === 'string' ? obj.title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') : 'untitled'),
  };
}

export type SupportedContentFormat = 'markdown' | 'mdx' | 'text' | 'json' | 'html';

export interface ParseOptions<T = Record<string, unknown>> {
  hintFormat?: SupportedContentFormat;
  validator?: SchemaValidator<T>;
}

export interface ParsedEditorialDocument<T = Record<string, unknown>> {
  frontmatter: T;
  body: string;
  format: SupportedContentFormat;
}

/**
 * Pure hexagonal document parser with zero external runtime dependencies.
 * Validates with any Standard Schema v1 (~standard), Valibot, ArkType, Zod,
 * or defaults to defaultArticleValidator (pure vanilla TypeScript).
 */
export function parseEditorialDocument<T = Record<string, unknown>>(
  rawContent: string,
  options?: ParseOptions<T> | SupportedContentFormat
): ParsedEditorialDocument<T> {
  const opts: ParseOptions<T> = typeof options === 'string' ? { hintFormat: options } : options || {};
  const { hintFormat, validator } = opts;
  const validate = resolveValidator<T>(validator || (defaultArticleValidator as unknown as SchemaValidator<T>));

  const trimmed = rawContent.trim();

  // 1. JSON format detection
  if (hintFormat === 'json' || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    try {
      const parsed = JSON.parse(trimmed);
      const { body = '', content = '', text = '', ...meta } = parsed;
      const frontmatter = validate(meta);
      return {
        frontmatter,
        body: body || content || text,
        format: 'json',
      };
    } catch (err) {
      if (hintFormat === 'json') throw err;
    }
  }

  // 2. YAML frontmatter in Markdown, MDX, or HTML
  if (trimmed.startsWith('---')) {
    const secondDelim = trimmed.indexOf('---', 3);
    if (secondDelim !== -1) {
      const yamlBlock = trimmed.slice(3, secondDelim).trim();
      const body = trimmed.slice(secondDelim + 3).trim();

      const meta: Record<string, any> = {};
      let currentSection: string | null = null;

      for (const rawLine of yamlBlock.split(/\r?\n/)) {
        if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;

        const isIndented = rawLine.startsWith('  ') || rawLine.startsWith('\t');
        const line = rawLine.trim();

        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim();

        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
          continue;
        }

        let val = line.slice(colonIdx + 1).trim();

        if (!isIndented && val === '') {
          currentSection = key;
          meta[key] = {};
          continue;
        }

        if (!isIndented) {
          currentSection = null;
        }

        let parsedVal: any;
        if (val.startsWith('[') && val.endsWith(']')) {
          parsedVal = val.slice(1, -1).split(',').map((s: string) => s.trim().replace(/^['"]|['"]$/g, ''));
        } else if (val === 'true') {
          parsedVal = true;
        } else if (val === 'false') {
          parsedVal = false;
        } else if (!isNaN(Number(val)) && val !== '') {
          parsedVal = Number(val);
        } else {
          parsedVal = val.replace(/^['"]|['"]$/g, '');
        }

        if (isIndented && currentSection && typeof meta[currentSection] === 'object') {
          meta[currentSection][key] = parsedVal;
        } else {
          meta[key] = parsedVal;
        }
      }

      const frontmatter = validate(meta);
      const format = hintFormat || 'markdown';
      return { frontmatter, body, format };
    }
  }

  // 3. Plain Text (.txt) / Raw Body fallback
  const lines = trimmed.split(/\r?\n/);
  const firstLine = lines[0]?.trim() || 'Untitled Document';
  const body = lines.slice(1).join('\n').trim() || firstLine;
  const slug = firstLine.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';

  const defaultMeta = {
    title: firstLine,
    workId: slug,
    publishDate: new Date(),
    draft: true,
  };

  return {
    frontmatter: validate(defaultMeta),
    body,
    format: 'text',
  };
}
