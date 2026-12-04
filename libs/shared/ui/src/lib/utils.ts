import { ClassValue } from 'clsx';
import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Keep in sync with the custom scales in the root tailwind.config.ts; unknown names are not merged.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      borderRadius: ['chip', 'card', 'card-lg', 'card-xl', 'search', 'pill'],
    },
    classGroups: {
      shadow: [
        {
          shadow: [
            '2xs',
            'card',
            'card-hover',
            'button',
            'button-hover',
            'elevated',
            'dropdown',
            'hero',
            'glow-subtle',
          ],
        },
      ],
      'font-size': [{ text: ['2xs'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const focusRingClassName =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2';
