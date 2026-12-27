export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hasAsciiControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export function hasBidiOrControlChar(value: string): boolean {
  if (hasAsciiControlChar(value)) return true;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0x200e ||
      code === 0x200f
    ) {
      return true;
    }
  }
  return false;
}

const NAMED_BASIC_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
};

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  ...NAMED_BASIC_ENTITIES,
  ndash: '\u2013',
  mdash: '\u2014',
  minus: '-',
  thinsp: ' ',
  ensp: ' ',
  emsp: ' ',
  hairsp: ' ',
  zwnj: '',
  zwj: '',
  shy: '',
  lrm: '',
  rlm: '',
  hellip: '\u2026',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: '\u2022',
  middot: '\u00B7',
};

const FULL_ENTITY_RE = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi;
const BASIC_ENTITY_RE = /&(?:#(\d{1,5})|#x([0-9a-f]{1,4})|([a-z]+));/gi;

// Single-pass decode avoids double-decoding &amp;lt;.
export function decodeHtmlEntities(
  text: string,
  mode: 'full' | 'basic' = 'full',
): string {
  const pattern = mode === 'basic' ? BASIC_ENTITY_RE : FULL_ENTITY_RE;
  const table = mode === 'basic' ? NAMED_BASIC_ENTITIES : NAMED_HTML_ENTITIES;
  return text.replace(
    pattern,
    (
      match,
      dec: string | undefined,
      hex: string | undefined,
      name: string | undefined,
    ) => {
      if (dec !== undefined || hex !== undefined) {
        const code =
          dec !== undefined ? Number(dec) : Number.parseInt(hex ?? '', 16);
        if (mode === 'basic') {
          return code >= 32 && code <= 126 ? String.fromCodePoint(code) : match;
        }
        if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
        return String.fromCodePoint(code);
      }
      if (name !== undefined) {
        const key = name.toLowerCase();
        if (Object.hasOwn(table, key)) {
          return table[key] ?? match;
        }
      }
      return match;
    },
  );
}

// Linear-time scan avoids ReDoS and handles trailing spaces like </style >.
export function stripHtmlBlock(
  input: string,
  openToken: string,
  closeToken: string,
): string {
  const lower = input.toLowerCase();
  const out: string[] = [];
  let cursor = 0;
  const isTagBlock = openToken.startsWith('<') && openToken !== '<!--';
  const closePrefix =
    isTagBlock && closeToken.endsWith('>')
      ? closeToken.slice(0, -1)
      : closeToken;

  while (cursor < input.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out.push(input.slice(cursor));
      break;
    }
    if (isTagBlock) {
      const boundary = lower[start + openToken.length] ?? '';
      if (
        boundary !== ' ' &&
        boundary !== '\t' &&
        boundary !== '\n' &&
        boundary !== '\r' &&
        boundary !== '>' &&
        boundary !== '/'
      ) {
        out.push(input.slice(cursor, start + openToken.length));
        cursor = start + openToken.length;
        continue;
      }
    }
    out.push(input.slice(cursor, start), ' ');
    if (isTagBlock && closeToken.endsWith('>')) {
      let searchPos = start + openToken.length;
      let foundClose = -1;
      while (searchPos < input.length) {
        const candidate = lower.indexOf(closePrefix, searchPos);
        if (candidate === -1) break;
        let after = candidate + closePrefix.length;
        while (after < input.length && /\s/.test(lower[after] ?? '')) {
          after += 1;
        }
        if (lower[after] === '>') {
          foundClose = after + 1;
          break;
        }
        searchPos = candidate + closePrefix.length;
      }
      if (foundClose === -1) break;
      cursor = foundClose;
    } else {
      const close = lower.indexOf(closeToken, start + openToken.length);
      if (close === -1) break;
      cursor = close + closeToken.length;
    }
  }

  return out.join('');
}

export function stripHtmlNoise(rawHtml: string, maxChars: number): string {
  const bounded = rawHtml.slice(0, maxChars);
  const withoutComments = stripHtmlBlock(bounded, '<!--', '-->');
  const withoutScripts = stripHtmlBlock(
    withoutComments,
    '<script',
    '</script>',
  );
  return stripHtmlBlock(withoutScripts, '<style', '</style>');
}
