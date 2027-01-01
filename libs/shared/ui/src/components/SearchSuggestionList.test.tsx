import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SearchSuggestionsStatus } from '../lib/useSearchSuggestions';
import { SearchSuggestionList } from './SearchSuggestionList';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onSelect = vi.fn();
const onReopen = vi.fn();
const trello = { id: 'trello' };

function Search({ status, suggestions }: { status: SearchSuggestionsStatus; suggestions: { id: string }[] }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <form>
      <input ref={inputRef} aria-label="search" />
      <SearchSuggestionList
        inputId="search"
        inputRef={inputRef}
        inputValue="github"
        suggestions={suggestions}
        status={status}
        label="suggestions"
        searchingText="searching"
        failedText="failed"
        countText={count => `${count} found`}
        renderSuggestion={suggestion => suggestion.id}
        onSelect={onSelect}
        onClose={vi.fn()}
        onReopen={onReopen}
      />
    </form>
  );
}

const press = (key: string) => fireEvent.keyDown(screen.getByLabelText('search'), { key });

it('never opens a suggestion of the previous query with the keyboard', () => {
  const { rerender } = render(<Search status="done" suggestions={[trello]} />);
  press('ArrowDown');
  expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'true');

  rerender(<Search status="searching" suggestions={[trello]} />);
  press('ArrowDown');
  press('Enter');
  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'false');
});

it('새 제안을 기다리는 동안 마우스가 옛 제안 위에서 움직여도 Enter는 입력한 말로 검색한다', () => {
  const { rerender } = render(<Search status="done" suggestions={[trello]} />);
  rerender(<Search status="searching" suggestions={[trello]} />);
  fireEvent.mouseMove(screen.getByRole('option'));
  expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'false');
  // The form submits the typed text only when nothing cancels the Enter key.
  expect(press('Enter')).toBe(true);
  expect(onSelect).not.toHaveBeenCalled();
});

it('답이 온 뒤에는 마우스가 놓인 제안을 Enter로 연다', () => {
  render(<Search status="done" suggestions={[trello]} />);
  fireEvent.mouseMove(screen.getByRole('option'));
  expect(press('Enter')).toBe(false);
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(trello);
});

it('새 제안을 기다리는 동안에도 직접 누른 옛 제안은 연다', () => {
  render(<Search status="searching" suggestions={[trello]} />);
  fireEvent.mouseDown(screen.getByRole('option'));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(trello);
});

it('announces how the lookup ended', () => {
  const { rerender } = render(<Search status="done" suggestions={[trello]} />);
  expect(screen.getByRole('status')).toHaveTextContent('1 found');
  rerender(<Search status="done" suggestions={[]} />);
  expect(screen.getByRole('status')).toHaveTextContent('0 found');
  rerender(<Search status="failed" suggestions={[]} />);
  expect(screen.getByRole('status')).toHaveTextContent('failed');
});

it('asks again when the down arrow is pressed on a closed list', () => {
  render(<Search status="idle" suggestions={[]} />);
  press('ArrowDown');
  expect(onReopen).toHaveBeenCalledOnce();
});
