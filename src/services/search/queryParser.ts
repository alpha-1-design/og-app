export interface Facet {
  key: string;
  value: string;
  negated: boolean;
}

export interface ParsedQuery {
  terms: string[];
  phrases: string[];
  excluded: string[];
  facets: Facet[];
}

const FACET_KEYS = [
  'kind',
  'tag',
  'path',
  'artist',
  'album',
  'before',
  'after',
  'size',
  'duration',
  'pinned',
  'hidden',
  'vault',
  'duplicate',
] as const;

function parseFacet(token: string): Facet | null {
  const match = /^([a-zA-Z]+):(.*)$/.exec(token);
  if (!match) return null;
  const key = match[1].toLowerCase();
  if (!(FACET_KEYS as readonly string[]).includes(key)) return null;
  return { key, value: match[2].replace(/^"(.*)"$/, '$1'), negated: false };
}

export function parseQuery(raw: string): ParsedQuery {
  const tokens = raw.match(/[a-zA-Z]+:"[^"]*"|"[^"]*"|\S+/g) ?? [];
  const parsed: ParsedQuery = { terms: [], phrases: [], excluded: [], facets: [] };

  for (const token of tokens) {
    const negated = token.startsWith('-');
    const body = negated ? token.slice(1) : token;
    if (!body || body.toLowerCase() === 'or') continue;

    if (body.length > 1 && body.startsWith('"') && body.endsWith('"')) {
      (negated ? parsed.excluded : parsed.phrases).push(body.slice(1, -1).toLowerCase());
      continue;
    }

    const facet = parseFacet(body);
    if (facet) {
      facet.negated = negated;
      parsed.facets.push(facet);
      continue;
    }

    (negated ? parsed.excluded : parsed.terms).push(body.toLowerCase());
  }

  return parsed;
}
