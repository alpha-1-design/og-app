import { describe, expect, it } from 'vitest';
import { parseQuery } from '../search/queryParser';

describe('parseQuery', () => {
  it('splits bare terms, quoted phrases and negations', () => {
    const parsed = parseQuery('chopin "nocturne op.9" -live');
    expect(parsed.terms).toEqual(['chopin']);
    expect(parsed.phrases).toEqual(['nocturne op.9']);
    expect(parsed.excluded).toEqual(['live']);
  });

  it('parses known facets only, unknown keys stay terms', () => {
    const parsed = parseQuery('kind:music artist:"the beatles" colour:red');
    expect(parsed.facets).toEqual([
      { key: 'kind', value: 'music', negated: false },
      { key: 'artist', value: 'the beatles', negated: false },
    ]);
    expect(parsed.terms).toContain('colour:red');
  });

  it('marks negated facets', () => {
    const parsed = parseQuery('-vault:true');
    expect(parsed.facets[0]).toEqual({ key: 'vault', value: 'true', negated: true });
  });

  it('returns empty query for blank input', () => {
    expect(parseQuery('   ')).toEqual({ terms: [], phrases: [], excluded: [], facets: [] });
  });
});
