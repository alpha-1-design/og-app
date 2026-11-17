import { describe, expect, it } from 'vitest';
import { analyzeSticky } from '../stickyNotes';

describe('analyzeSticky', () => {
  it('files checkbox notes as tasks with a task tag', () => {
    const result = analyzeSticky('- [ ] Pay invoice #work');
    expect(result.kind).toBe('task');
    expect(result.tasks).toBe(1);
    expect(result.tags).toEqual(expect.arrayContaining(['sticky', 'task', 'work']));
  });

  it('files time-based notes as reminders', () => {
    expect(analyzeSticky('Call Sam tomorrow at 9').kind).toBe('reminder');
  });

  it('files questions and idea language as ideas', () => {
    expect(analyzeSticky('What if onboarding felt like a game?').kind).toBe('idea');
  });

  it('keeps a plain thought as a note and strips tags from the title', () => {
    const result = analyzeSticky('The attic smells like cedar #home');
    expect(result.kind).toBe('note');
    expect(result.title).toBe('The attic smells like cedar');
  });
});
