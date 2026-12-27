import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SearchSuggestionsStatus } from '../lib/useSearchSuggestions';
import { SearchSuggestionList } from './SearchSuggestionList';

afterEach(cleanup);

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
