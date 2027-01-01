// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client/core';
import { ToastProvider } from '@darun/ui';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VisualSaveButton } from '../features/saves/VisualSaveButton';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const auth = vi.hoisted(() => ({
  observers: new Set<(user: { id: string } | null) => void>(),
}));
const navigate = vi.hoisted(() => vi.fn<(href: string) => void>());
vi.mock('@darun/provider-auth/client', () => ({
  useAuthService: () => authService,
  useAuthState: () => ({ isLoading: false, isError: false }),
}));
vi.mock('@apollo/client/react', () => ({ useApolloClient: () => client }));
vi.mock('@darun/utils-router', () => ({ useNavigate: () => navigate }));
const authService = {
  onIdTokenChanged: (observer: (user: { id: string } | null) => void) => {
    auth.observers.add(observer);
    return () => auth.observers.delete(observer);
  },
};
type Request = {
  operation: string;
  variables: Record<string, unknown>;
  respond: (saved: boolean | null) => void;
  fail: () => void;
  reject: (code: string, message: string) => void;
};
let client: ApolloClient;
let root: Root;
let host: HTMLDivElement;
let requests: Request[];
let props: { kind: 'screenshot' | 'flow'; id: string; enabled: boolean };
const button = () => host.querySelector<HTMLButtonElement>('button')!;
const openLogin = async () => act(async () => button().click());
const loginDialogText = () => host.querySelector('dialog')?.textContent ?? '';
const render = async () =>
  act(async () => root.render(createElement(ToastProvider, null, createElement(VisualSaveButton, props))));
const signIn = async (id: string | null) =>
  act(async () => auth.observers.forEach(observer => observer(id ? { id } : null)));

beforeEach(() => {
  navigate.mockClear();
  requests = [];
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const name = operation.operationName!;
          const field = name[0].toLowerCase() + name.slice(1);
          requests.push({
            operation: name,
            variables: operation.variables,
            respond: saved => {
              observer.next({
                data: { [field]: saved === null ? null : { saved } },
              });
              observer.complete();
            },
            fail: () => observer.error(new Error('status unavailable')),
            reject: (code, message) => {
              observer.next({ errors: [{ message, extensions: { code } }] });
              observer.complete();
            },
          });
        })
    ),
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  props = { kind: 'screenshot', id: 'screen-A', enabled: true };
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.stop();
  host.remove();
  auth.observers.clear();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

describe.each(['screenshot', 'flow'] as const)('%s save readiness', kind => {
  it.each([false, true])('waits for known saved=%s before choosing the opposite target', async initialSaved => {
    props.kind = kind;
    await render();
    expect(button().disabled).toBe(true);
    expect(button().hasAttribute('aria-pressed')).toBe(false);
    await signIn('account-A');
    expect(button().textContent).toBe('저장');
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(button().disabled).toBe(true);
    await act(async () => button().click());
    expect(requests).toHaveLength(1);
    await act(async () => requests[0].respond(initialSaved));
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-pressed')).toBe(String(initialSaved));
    await act(async () => button().click());
    expect(requests[1].variables).toEqual({
      input: { id: props.id, saved: !initialSaved },
    });
    await act(async () => requests[1].respond(!initialSaved));
    expect(button().getAttribute('aria-pressed')).toBe(String(!initialSaved));
  });

  it('recovers a failed status query without writing, then saves from the recovered state', async () => {
    props.kind = kind;
    await render();
    await signIn('account-A');
    await act(async () => requests[0].fail());
    expect(host.querySelector('[role=alert]')?.textContent).toContain('저장 상태를 확인하지 못했어요');
    expect(button().disabled).toBe(true);
    expect(button().hasAttribute('aria-pressed')).toBe(false);
    const retry = [...host.querySelectorAll('button')].find(item => item.textContent === '다시 확인')!;
    await act(async () => retry.click());
    expect(requests.map(request => request.operation)).toEqual([
      kind === 'screenshot' ? 'VisualScreenshotSaveStatus' : 'VisualFlowSaveStatus',
      kind === 'screenshot' ? 'VisualScreenshotSaveStatus' : 'VisualFlowSaveStatus',
    ]);
    expect(button().disabled).toBe(true);
    await act(async () => requests[1].respond(true));
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(button().getAttribute('aria-pressed')).toBe('true');
    await act(async () => button().click());
    expect(requests[2].variables).toEqual({
      input: { id: props.id, saved: false },
    });
    await act(async () => requests[2].respond(false));
    expect(button().getAttribute('aria-pressed')).toBe('false');
  });

  it('waits again when an unavailable target becomes enabled', async () => {
    props = { ...props, kind, enabled: false };
    await render();
    await signIn('account-A');
    expect(requests).toHaveLength(0);
    expect(button().disabled).toBe(true);
    props = { ...props, enabled: true };
    await render();
    expect(button().disabled).toBe(true);
    await act(async () => requests[0].respond(false));
    expect(button().disabled).toBe(false);
  });

  it('does not treat an absent status as a confirmed unsaved item', async () => {
    props.kind = kind;
    await render();
    await signIn('account-A');
    await act(async () => requests[0].respond(null));
    expect(host.querySelector('[role=alert]')).not.toBeNull();
    expect(button().disabled).toBe(true);
    expect(button().hasAttribute('aria-pressed')).toBe(false);
  });

  it('ignores stale status responses when the account or target changes', async () => {
    props.kind = kind;
    await render();
    await signIn('account-A');
    await signIn('account-B');
    expect(button().disabled).toBe(true);
    await act(async () => requests[1].respond(true));
    await act(async () => button().click());
    await act(async () => requests[2].respond(false));
    await act(async () => requests[0].respond(true));
    expect(button().getAttribute('aria-pressed')).toBe('false');
    props = { ...props, id: 'target-B' };
    await render();
    expect(button().disabled).toBe(true);
    expect(button().hasAttribute('aria-pressed')).toBe(false);
    await act(async () => requests[3].respond(false));
    await act(async () => button().click());
    expect(requests[4].variables).toEqual({
      input: { id: 'target-B', saved: true },
    });
    await act(async () => requests[4].respond(true));
    await signIn(null);
    await openLogin();
    expect(loginDialogText()).toContain('Google로 로그인');
  });
});

describe.each(['screenshot', 'flow'] as const)('%s session recovery', kind => {
  it.each(['status', 'mutation'] as const)('offers login after an Apollo authentication error in %s', async phase => {
    props.kind = kind;
    await render();
    await signIn('account-A');
    if (phase === 'mutation') {
      await act(async () => requests[0].respond(false));
      await act(async () => button().click());
    }
    await act(async () => requests.at(-1)!.reject('UNAUTHENTICATED', '세션을 다시 확인해 주세요.'));
    expect(button().textContent).toBe('저장');
    expect(button().disabled).toBe(false);
    expect(host.querySelector('[role=alert]')).toBeNull();
    // Only a refused save asks for login by itself; a status that was read in the background waits for a click.
    expect(host.querySelector('dialog')?.open ?? false).toBe(phase === 'mutation');
    const requestsBeforeLogin = requests.length;
    if (phase === 'status') await openLogin();
    expect(loginDialogText()).toContain('저장하려면 로그인해 주세요');
    expect(loginDialogText()).toContain('Google로 로그인');
    expect(requests).toHaveLength(requestsBeforeLogin);
    const requestCount = requests.length;
    // Firebase can refresh the token without changing the account ID or route.
    await signIn('account-A');
    expect(requests).toHaveLength(requestCount + 1);
    expect(requests.at(-1)!.operation).toBe(
      kind === 'screenshot' ? 'VisualScreenshotSaveStatus' : 'VisualFlowSaveStatus'
    );
    expect(requests.at(-1)!.variables).toEqual({ id: props.id });
    await act(async () => requests.at(-1)!.respond(true));
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().textContent).toBe('저장됨');
    expect(host.querySelector('dialog')?.open).toBe(false);
  });

  it('saves again after the login that a refused save opened, and does not reopen it on its own', async () => {
    window.history.replaceState(null, '', '/flows?platform=IOS');
    props = { ...props, kind, appearance: 'card' } as typeof props;
    await render();
    await signIn('account-A');
    await act(async () => requests[0].respond(false));
    await act(async () => button().click());
    await act(async () => requests[1].reject('UNAUTHENTICATED', 'Unauthorized'));
    expect(host.querySelector('dialog')?.open).toBe(true);
    expect(host.textContent).not.toContain('저장하지 못했어요');

    await signIn('account-A');
    expect(host.querySelector('dialog')?.open).toBe(false);
    await act(async () => requests[2].respond(false));
    await act(async () => button().click());
    expect(requests[3].variables).toEqual({ input: { id: props.id, saved: true } });
    await act(async () => requests[3].respond(true));
    expect(button().getAttribute('aria-pressed')).toBe('true');

    props = { ...props, id: 'another' };
    await render();
    await act(async () => requests[4].reject('UNAUTHENTICATED', 'Unauthorized'));
    expect(host.querySelector('dialog')?.open).toBe(false);
    window.history.replaceState(null, '', '/');
  });

  it('keeps signed-out token events in the login state without querying', async () => {
    props.kind = kind;
    await render();
    await signIn(null);
    await signIn(null);
    await openLogin();
    expect(loginDialogText()).toContain('Google로 로그인');
    expect(requests).toHaveLength(0);
  });

  it.each(['network', 'graphql'] as const)(
    'offers ordinary status recovery after reauthentication and a %s error',
    async failure => {
      props.kind = kind;
      await render();
      await signIn('account-A');
      await act(async () => requests[0].reject('UNAUTHENTICATED', 'Session expired'));
      await signIn('account-A');
      await act(async () => {
        if (failure === 'network') requests[1].fail();
        else requests[1].reject('INTERNAL_SERVER_ERROR', 'Status unavailable');
      });
      expect(loginDialogText()).not.toContain('Google로 로그인');
      expect(host.querySelector('[role=alert]')?.textContent).toContain('저장 상태를 확인하지 못했어요');
      const retry = [...host.querySelectorAll('button')].find(item => item.textContent === '다시 확인')!;
      await act(async () => retry.click());
      expect(requests).toHaveLength(3);
      expect(requests[2].variables).toEqual({ id: props.id });
      await act(async () => requests[2].respond(false));
      expect(button().getAttribute('aria-pressed')).toBe('false');
    }
  );

  it.each(['status', 'mutation'] as const)(
    'keeps non-authentication GraphQL errors in the %s retry path',
    async phase => {
      props.kind = kind;
      await render();
      await signIn('account-A');
      if (phase === 'mutation') {
        await act(async () => requests[0].respond(false));
        await act(async () => button().click());
      }
      await act(async () => requests.at(-1)!.reject('INTERNAL_SERVER_ERROR', 'UNAUTHENTICATED'));
      expect(loginDialogText()).not.toContain('Google로 로그인');
      expect(host.querySelector('[role=alert]')?.textContent).toContain(
        phase === 'status' ? '저장 상태를 확인하지 못했어요' : '저장하지 못했어요'
      );
      const retry = [...host.querySelectorAll('button')].find(
        item => item.textContent === (phase === 'status' ? '다시 확인' : '다시 시도')
      )!;
      await act(async () => retry.click());
      expect(requests.at(-1)!.variables).toEqual(
        phase === 'status' ? { id: props.id } : { input: { id: props.id, saved: true } }
      );
      await act(async () => requests.at(-1)!.respond(true));
      expect(button().getAttribute('aria-pressed')).toBe('true');
    }
  );
});

describe('save feedback', () => {
  it.each(['saved', 'failed'] as const)('reports a retry from a card toast that %s', async outcome => {
    await act(async () =>
      root.render(
        createElement(ToastProvider, null, createElement(VisualSaveButton, { ...props, appearance: 'card' as const }))
      )
    );
    await signIn('account-A');
    await act(async () => requests[0].respond(false));
    await act(async () => button().click());
    await act(async () => requests[1].fail());
    const retry = [...host.querySelectorAll('button')].find(item => item.textContent === '다시 시도')!;
    await act(async () => retry.click());
    expect(requests).toHaveLength(3);
    await vi.waitFor(() => expect(host.textContent).not.toContain('저장하지 못했어요'));
    await act(async () => (outcome === 'saved' ? requests[2].respond(true) : requests[2].fail()));
    expect(host.textContent).toContain(outcome === 'saved' ? '저장함에 저장했어요' : '저장하지 못했어요');
  });

  it.each([
    ['screenshot', 'card', '화면 저장을 해제하지 못했어요.'],
    ['flow', 'card', '플로우 저장을 해제하지 못했어요.'],
    ['screenshot', 'detail', '저장을 해제하지 못했어요.'],
    ['flow', 'detail', '저장을 해제하지 못했어요.'],
  ] as const)('says a saved %s stays saved when removing it from the %s fails', async (kind, appearance, message) => {
    props = { ...props, kind, appearance } as typeof props;
    await render();
    await signIn('account-A');
    await act(async () => requests[0].respond(true));
    await act(async () => button().click());
    await act(async () => requests[1].fail());
    expect(host.textContent).toContain(message);
    expect(host.textContent).not.toContain('저장하지 못했어요');
    expect(button().getAttribute('aria-pressed')).toBe('true');

    const retry = [...host.querySelectorAll('button')].find(item => item.textContent === '다시 시도')!;
    await act(async () => retry.click());
    expect(requests[2].variables).toEqual({ input: { id: props.id, saved: false } });
    await act(async () => requests[2].respond(false));
    expect(host.textContent).toContain('저장을 해제했어요');
    expect(button().getAttribute('aria-pressed')).toBe('false');
  });

  it.each([
    ['screenshot', '화면을 저장함에 저장했어요.', '/saves'],
    ['flow', '플로우를 저장함에 저장했어요.', '/saves?tab=flows'],
  ] as const)(
    'confirms a %s save only after the server answers and opens it in the saves page',
    async (kind, message, href) => {
      props.kind = kind;
      await render();
      await signIn('account-A');
      await act(async () => requests[0].respond(false));
      await act(async () => button().click());
      expect(host.textContent).not.toContain('저장함에 저장했어요');
      await act(async () => requests[1].respond(true));
      const toast = host.querySelector('[role=status]');
      expect(toast?.textContent).toContain(message);
      const openSaves = toast!.querySelector('button')!;
      expect(openSaves.textContent).toBe('저장함 보기');
      await act(async () => openSaves.click());
      expect(navigate.mock.calls).toEqual([[href]]);
    }
  );

  it('tells a visitor in the KakaoTalk browser how to reach a browser that can log in', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Mobile/22A3354 KAKAOTALK 11.0.0');
    await render();
    await signIn(null);
    await openLogin();
    expect(host.querySelector('dialog')?.open).toBe(true);
    expect(loginDialogText()).toContain('Google 로그인이 막혀 있어요');
    expect(loginDialogText()).toContain('링크 복사');
    expect(loginDialogText()).not.toContain('Google로 로그인');
  });

  it('asks a signed-out visitor to log in and return to the page they were on', async () => {
    window.history.replaceState(null, '', '/flows?platform=IOS');
    props = { ...props, appearance: 'card' } as typeof props;
    await render();
    await signIn(null);
    expect(button().getAttribute('aria-label')).toBe('화면 저장');
    expect(button().getAttribute('aria-busy')).toBe('false');
    await openLogin();
    expect(host.querySelector('dialog')?.open).toBe(true);
    expect(loginDialogText()).toContain('저장하려면 로그인해 주세요');
    window.history.replaceState(null, '', '/');
  });
});
