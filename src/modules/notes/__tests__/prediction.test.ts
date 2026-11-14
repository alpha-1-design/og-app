import { describe, expect, it } from 'vitest';
import { WordPredictor, contextAt } from '../prediction';

describe('WordPredictor', () => {
  it('suggests completions from the built-in vocabulary', () => {
    const predictor = new WordPredictor();
    expect(predictor.suggest('th').slice(0, 3)).toContain('the');
    expect(predictor.suggest('xyzzy')).toEqual([]);
  });

  it('learns words from the user’s own text', () => {
    const predictor = new WordPredictor();
    predictor.learn(['capivaras nadam no rio capivaras']);
    expect(predictor.suggest('capi')[0]).toBe('capivaras');
  });

  it('boosts the word that usually follows the previous word', () => {
    const predictor = new WordPredictor();
    predictor.learn(['good morning', 'good morning', 'good night']);
    expect(predictor.suggest('mo', 'good')[0]).toBe('morning');
  });
});

describe('contextAt', () => {
  it('finds the partial word and its predecessor', () => {
    expect(contextAt('Hello there cap', 15)).toEqual({ prefix: 'cap', previousWord: 'there' });
    expect(contextAt('Done with it ', 13)).toEqual({ prefix: '', previousWord: 'it' });
    expect(contextAt('', 0)).toEqual({ prefix: '', previousWord: '' });
  });
});
