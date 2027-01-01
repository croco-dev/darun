// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuthCodeError from './auth-code-error/page';
import { ForgotPasswordForm } from './forgot-password/ForgotPasswordForm';
import ForgotPasswordPage from './forgot-password/page';
import { SignInForm } from './signin/SignInForm';
import SignUpPage from './signup/page';

const { login, signup, requestPasswordReset } = vi.hoisted(() => ({
  login: vi.fn(),
  signup: vi.fn(),
  requestPasswordReset: vi.fn(),
}));
vi.mock('@/app/login/actions', () => ({ login, signup, requestPasswordReset }));

function SignInPage() {
  return <SignInForm next="/admin?filter=all" />;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function input(name: string) {
  return container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
}

async function fill(name: string, value: string) {
  await act(async () => {
    const field = input(name);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit() {
  await act(async () => container.querySelector('form')!.requestSubmit());
}

describe.each([
  { name: '로그인', Page: SignInPage, action: login },
  { name: '회원가입', Page: SignUpPage, action: signup },
])('$name 이메일 보존', ({ Page, action }) => {
  it('실제 폼의 실패·초기화 뒤 이메일과 오류를 유지하고 같은 이메일로 재시도한다', async () => {
    action.mockResolvedValue({ error: '인증 요청 실패' });
    await act(async () => root.render(<Page />));
    await fill('email', 'reader@example.invalid');
    await fill('password', 'fixture-password');
    await submit();

    expect(container.querySelector('[role="alert"]')?.textContent).toBe('인증 요청 실패');
    expect(input('email').value).toBe('reader@example.invalid');
    expect(input('password').value).toBe('');
    expect(container.querySelector('button')!.disabled).toBe(false);

    await fill('password', 'corrected-password');
    await submit();
    expect(action).toHaveBeenCalledTimes(2);
    expect(action.mock.calls[1][1].get('email')).toBe('reader@example.invalid');
    expect(action.mock.calls[1][1].get('password')).toBe('corrected-password');
  });

  it('대기 중 편집한 이메일을 이전 실패 응답이 지우거나 되돌리지 않는다', async () => {
    let finish!: (_result: { error: string }) => void;
    action.mockReturnValue(new Promise(resolve => (finish = resolve)));
    await act(async () => root.render(<Page />));
    await fill('email', 'submitted@example.invalid');
    await fill('password', 'fixture-password');
    await submit();
    expect(container.querySelector('button')!.disabled).toBe(true);
    expect(action.mock.calls[0][1].get('email')).toBe('submitted@example.invalid');
    await fill('email', 'edited@example.invalid');
    await act(async () => finish({ error: '지연된 인증 실패' }));
    expect(input('email').value).toBe('edited@example.invalid');
    expect(input('password').value).toBe('');
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('지연된 인증 실패');
  });
});

it('가입 성공·기존 가입자 중립 안내와 비밀번호 초기화를 유지한다', async () => {
  const message = '가입 요청을 접수했습니다. 인증 이메일을 확인해 주세요. 이미 가입했다면 로그인해 주세요.';
  signup.mockResolvedValue({ message });
  await act(async () => root.render(<SignUpPage />));
  await fill('email', 'registered@example.invalid');
  await fill('password', 'fixture-password');
  await submit();
  expect(container.querySelector('[role="status"]')?.textContent).toBe(message);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(input('password').value).toBe('');
});

it('로그인은 돌아갈 경로를 함께 보내고, 회원가입 대신 비밀번호 재설정으로 안내한다', async () => {
  login.mockResolvedValue({ error: '인증 요청 실패' });
  await act(async () => root.render(<SignInPage />));
  await fill('email', 'reader@example.invalid');
  await fill('password', 'fixture-password');
  await submit();
  expect(login.mock.calls[0][1].get('next')).toBe('/admin?filter=all');
  const links = [...container.querySelectorAll('a')].map(link => link.getAttribute('href'));
  expect(links).toEqual(['/auth/forgot-password?next=%2Fadmin%3Ffilter%3Dall']);
});

describe('비밀번호 찾기에서 로그인으로 돌아가기', () => {
  const signInHref = async (next?: string | string[]) => {
    const page = await ForgotPasswordPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ next }) });
    await act(async () => root.render(page));
    return container.querySelector('a')?.getAttribute('href');
  };

  it('처음 열려던 주소를 그대로 들고 간다', async () => {
    expect(await signInHref('/admin?filter=all')).toBe('/auth/signin?next=%2Fadmin%3Ffilter%3Dall');
  });

  it.each([undefined, 'https://evil.test/admin', '//evil.test'])(
    '열려던 주소가 없거나 다른 사이트면 잇지 않는다: %s',
    async next => {
      expect(await signInHref(next)).toBe('/auth/signin');
    }
  );
});

it('비밀번호 재설정 요청은 계정 존재를 드러내지 않는 안내를 보이고 이메일을 유지한다', async () => {
  const message = '가입한 이메일이면 비밀번호 재설정 링크를 보냈습니다.';
  requestPasswordReset.mockResolvedValue({ message });
  await act(async () => root.render(<ForgotPasswordForm next="/" />));
  await fill('email', 'reader@example.invalid');
  await submit();
  expect(requestPasswordReset.mock.calls[0][1].get('email')).toBe('reader@example.invalid');
  expect(container.querySelector('[role="status"]')?.textContent).toBe(message);
  expect(input('email').value).toBe('reader@example.invalid');
});

describe('메일의 링크를 열지 못한 화면', () => {
  const open = async (link?: string, reason?: string) => {
    const page = await AuthCodeError({ params: Promise.resolve({}), searchParams: Promise.resolve({ link, reason }) });
    await act(async () => root.render(page));
    return [...container.querySelectorAll('a')].map(anchor => anchor.getAttribute('href'));
  };

  it('가입 인증 링크면 먼저 로그인해 보라고 안내하고 재설정은 말하지 않는다', async () => {
    expect(await open('signup')).toEqual(['/auth/signin']);
    expect(container.textContent).toContain('먼저 로그인해');
    expect(container.textContent).not.toContain('재설정');
  });

  it('재설정 링크면 다시 받는 길을 함께 보여 준다', async () => {
    expect(await open()).toEqual(['/auth/signin', '/auth/forgot-password']);
    expect(container.textContent).toContain('비밀번호 재설정 링크는 요청한 브라우저에서 열어야 합니다.');
    expect(container.textContent).toContain('재설정 링크 다시 받기');
  });

  it('로그인 서버가 응답하지 않았으면 만료라고 하지 않고 잠시 후 할 일을 알린다', async () => {
    expect(await open(undefined, 'unavailable')).toEqual(['/auth/signin', '/auth/forgot-password']);
    expect(container.textContent).toContain('로그인 서버가 응답하지 않습니다');
    expect(container.textContent).toContain('잠시 후 재설정 링크를 다시 받아');
    expect(container.textContent).not.toContain('만료');

    expect(await open('signup', 'unavailable')).toEqual(['/auth/signin']);
    expect(container.textContent).toContain('로그인 서버가 응답하지 않습니다');
    expect(container.textContent).toContain('잠시 후 가입한 이메일과 비밀번호로 로그인');
    expect(container.textContent).not.toContain('재설정');
  });
});
