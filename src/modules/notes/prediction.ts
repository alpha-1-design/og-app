const DEFAULT_WORDS: Record<string, number> = Object.fromEntries(
  (
    'the be to of and a in that have i it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us is are was were been has had did says said each many more much very where through during before under while never always sometimes today tomorrow note idea list task home phone water money friend family school work book page read write learn study paper music video movie photo file data system'
  ).split(' ').map((word, index) => [word, Math.max(60 - index, 5)]),
);

interface Candidate {
  word: string;
  score: number;
}

/**
 * Zero-AI word predictions: counts from a small built-in vocabulary plus
 * everything the user has typed in their own notes. Nothing leaves the device.
 */
export class WordPredictor {
  private unigram = new Map<string, number>(Object.entries(DEFAULT_WORDS));
  private bigram = new Map<string, Map<string, number>>();

  train(text: string): void {
    const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
    for (let index = 0; index < words.length; index += 1) {
      this.unigram.set(words[index], (this.unigram.get(words[index]) ?? 0) + 1);
      if (index === 0) continue;
      const previous = words[index - 1];
      const following = this.bigram.get(previous) ?? new Map<string, number>();
      following.set(words[index], (following.get(words[index]) ?? 0) + 1);
      this.bigram.set(previous, following);
    }
  }

  learn(words: string[]): void {
    this.train(words.join(' '));
  }

  suggest(prefix: string, previousWord = '', count = 3): string[] {
    const needle = prefix.toLowerCase();
    if (!needle) return [];

    const boosted = new Map<string, number>();
    if (previousWord) {
      for (const [word, weight] of this.bigram.get(previousWord.toLowerCase()) ?? []) {
        boosted.set(word, weight * 4);
      }
    }

    return [...this.unigram.entries()]
      .filter(([word]) => word.startsWith(needle) && word !== needle)
      .map(([word, score]): Candidate => ({ word, score: score + (boosted.get(word) ?? 0) }))
      .sort((a, b) => b.score - a.score || a.word.localeCompare(b.word))
      .slice(0, count)
      .map((candidate) => candidate.word);
  }
}

/** Split the text before the caret into the partial word and its predecessor. */
export function contextAt(text: string, caret: number): { prefix: string; previousWord: string } {
  const before = text.slice(0, caret);
  const tokens = before.match(/[A-Za-z']+/g) ?? [];
  if (tokens.length === 0) return { prefix: '', previousWord: '' };

  const last = tokens[tokens.length - 1];
  const typing = /[A-Za-z']$/.test(before);
  return {
    prefix: typing ? last : '',
    previousWord: typing ? (tokens[tokens.length - 2] ?? '') : last,
  };
}
