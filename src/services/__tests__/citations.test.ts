import { describe, expect, it } from 'vitest';
import { buildCitation, type CitationSource } from '../citations';

const source: CitationSource = {
  title: 'Design de Interfaces',
  authors: ['Joao Silva', 'Maria Souza'],
  year: 2020,
  publisher: 'Atlas',
  place: 'Sao Paulo',
};

describe('buildCitation', () => {
  it('formats ABNT with surnames first and page reference', () => {
    expect(buildCitation(source, 'abnt', 12)).toBe(
      'SILVA, Joao; SOUZA, Maria. Design de Interfaces. Sao Paulo: Atlas, 2020, p. 12.',
    );
  });

  it('formats APA with initials and parenthetical year', () => {
    expect(buildCitation(source, 'apa')).toBe('SILVA, J., SOUZA, M. (2020). Design de Interfaces. Atlas.');
  });

  it('formats MLA with surname-first author list', () => {
    expect(buildCitation(source, 'mla')).toBe('SILVA, Joao, and Maria Souza. Design de Interfaces. Atlas, 2020.');
  });

  it('degrades gracefully without authors or publisher', () => {
    expect(buildCitation({ title: 'Untitled', authors: [] }, 'abnt')).toBe('Untitled. s.l.: s.n., ' + new Date().getFullYear() + '.');
  });
});