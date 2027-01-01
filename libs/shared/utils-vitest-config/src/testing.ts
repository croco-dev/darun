import type { Mock } from 'vitest';

// Function members become property-typed mocks, so expect() and vi.mocked() can take them without unbinding a method.
export type MockedMethods<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R ? Mock<(...args: A) => R> : T[K];
};

// Types an object whose methods are vi.fn() or vi.spyOn() mocks. It returns the same object.
export function mockedMethods<T extends object>(value: T): MockedMethods<T> {
  return value as MockedMethods<T>;
}

/**
 * Pass to afterAll in test files that mount the TipTap editor. It destroys an unmounted editor in a 1ms timer, which
 * throws "window is not defined" when the jsdom environment is gone by then.
 */
export function waitForEditorTeardown(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 10));
}
