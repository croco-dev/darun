import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSearchSuggestions } from './useSearchSuggestions';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type State = ReturnType<typeof useSearchSuggestions<string>>;
let root: Root;
let state: State;
const answers = new Map<string, (found: string[]) => void>();
const search = vi.fn((query: string) => new Promise<string[]>(resolve => void answers.set(query, resolve)));

function Probe({ keepPrevious }: { keepPrevious: boolean }) {
  const current = useSearchSuggestions(search, { keepPrevious });
  React.useEffect(() => {
    state = current;
  });
  return null;
}

const mount = (keepPrevious = false) => act(() => root.render(<Probe keepPrevious={keepPrevious} />));
const type = async (query: string) => {
  act(() => state.suggest(query));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
};
const answer = (query: string, found: string[]) => act(async () => answers.get(query)?.(found));

beforeEach(() => {
  vi.useFakeTimers();
  search.mockClear();
  answers.clear();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

it('searches once typing pauses', async () => {
  mount();
  act(() => state.suggest('no'));
  await type(' notion ');
  expect(search.mock.calls).toEqual([['notion']]);
});

it('ignores an answer that arrives after a newer query', async () => {
  mount();
  await type('no');
  await type('notion');
  await answer('notion', ['Notion']);
  await answer('no', ['Nooc']);
  expect(state.suggestions).toEqual(['Notion']);
});

it('keeps the last list until the next answer only when asked to', async () => {
  mount(true);
  await type('no');
  await answer('no', ['Nooc']);
  await type('not');
  expect([state.suggestions, state.status]).toEqual([['Nooc'], 'searching']);

  mount(false);
  await type('noti');
  expect(state.suggestions).toEqual([]);
});

it('drops the last list as soon as a different query is typed', async () => {
  mount(true);
  await type('google');
  await answer('google', ['Google Calendar']);
  act(() => state.suggest('trello'));
  expect([state.suggestions, state.status]).toEqual([[], 'searching']);
});

it('closes at once when the field is emptied, even with an answer on the way', async () => {
  mount(true);
  await type('no');
  act(() => state.suggest(''));
  await answer('no', ['Nooc']);
  expect([state.suggestions, state.status]).toEqual([[], 'idle']);
});

it('tells a failed lookup apart from one that found nothing', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  mount();
  await type('zz');
  await answer('zz', []);
  expect([state.suggestions, state.status]).toEqual([[], 'done']);

  search.mockRejectedValueOnce(new Error('offline'));
  await type('notion');
  expect([state.suggestions, state.status]).toEqual([[], 'failed']);
  log.mockRestore();
});
