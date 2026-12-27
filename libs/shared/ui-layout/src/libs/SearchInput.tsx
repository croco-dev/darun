'use client';

import { type ComponentProps, createContext, type ReactNode, type RefObject, useContext } from 'react';

type SearchInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'ref' | 'id'> & {
  value: string;
  onValueChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
};

const SearchInputContext = createContext<(props: SearchInputProps) => ReactNode>(
  ({ onValueChange, inputRef, ...inputProps }) => (
    <input {...inputProps} ref={inputRef} onChange={event => onValueChange(event.target.value)} />
  )
);

/** Lets the app replace the field of both search forms, such as with one that suggests services while typing. */
export const SearchInputProvider = SearchInputContext.Provider;

export function SearchInput(props: SearchInputProps) {
  const renderInput = useContext(SearchInputContext);
  return renderInput(props);
}
