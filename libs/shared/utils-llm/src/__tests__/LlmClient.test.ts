import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LlmClient } from '../libs/LlmClient';
import type { LlmConfigProvider } from '../libs/LlmConfig';
import { LLM_DEFAULT_KEY_REJECTION_MESSAGE, LlmConfigReadFailedError } from '../libs/LlmEndpointKeyPolicy';
import { DEFAULT_LLM_ENDPOINT, DEFAULT_LLM_MODEL } from '../libs/LlmModel';
import { isRetryableError } from '../withRetry';

const mockCreate = vi.fn();

const mockTextCompletion = (content: string, refusal: string | null = null, finishReason: string | null = 'stop') => ({
  choices: [
    {
      finish_reason: finishReason,
      message: { role: 'assistant', content, refusal },
    },
  ],
});

vi.mock('openai', () => {
  return {
    default: class MockOpenAI {
      public chat = {
        completions: {
          create: mockCreate,
        },
      };
    },
  };
});

describe('LlmClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['OPEN_ROUTER_API_KEY'] = 'test-env-key';
  });

  it('should fall back to env and default model when no config provider is given', async () => {
    mockCreate.mockResolvedValueOnce(mockTextCompletion('test response'));

    const client = new LlmClient();
    const config = await client.getConfig();

    expect(config.endpoint).toBe(DEFAULT_LLM_ENDPOINT);
    expect(config.model).toBe(DEFAULT_LLM_MODEL);
    expect(config.apiKey).toBe('test-env-key');

    const result = await client.completion([{ role: 'user', content: 'Hello' }]);

    expect(result.content).toBe('test response');
    expect(mockCreate).toHaveBeenCalledWith({
      model: 'nvidia/nemotron-3-super-120b-a12b:free',
      messages: [{ role: 'user', content: 'Hello' }],
    });
  });

  it('should use dynamic config from provider when provided', async () => {
    mockCreate.mockReset();
    mockCreate.mockResolvedValueOnce(mockTextCompletion('custom response'));

    const customProvider: LlmConfigProvider = {
      getConfig: vi.fn().mockResolvedValue({
        endpoint: 'https://custom-llm.com/v1',
        apiKey: 'custom-db-key',
        model: 'custom-model-x',
      }),
    };

    const client = new LlmClient(customProvider);
    const config = await client.getConfig();

    expect(config.endpoint).toBe('https://custom-llm.com/v1');
    expect(config.apiKey).toBe('custom-db-key');
    expect(config.model).toBe('custom-model-x');

    const result = await client.completion([{ role: 'user', content: 'Hi' }]);

    expect(result.content).toBe('custom response');
    expect(mockCreate).toHaveBeenCalledWith({
      model: 'custom-model-x',
      messages: [{ role: 'user', content: 'Hi' }],
    });
  });

  it('should respect explicitly passed model while using config endpoint and apiKey', async () => {
    mockCreate.mockReset();
    mockCreate.mockResolvedValueOnce(mockTextCompletion('specific model response'));

    const client = new LlmClient();
    await client.completion('x-ai/grok-4-fast', [{ role: 'user', content: 'Translate this' }]);

    expect(mockCreate).toHaveBeenCalledWith({
      model: 'x-ai/grok-4-fast',
      messages: [{ role: 'user', content: 'Translate this' }],
    });
  });

  it('should pass reasoning / reasoning_effort when thinkingLevel is configured', async () => {
    mockCreate.mockReset();
    mockCreate.mockResolvedValueOnce(mockTextCompletion('thinking response'));

    const customProvider: LlmConfigProvider = {
      getConfig: vi.fn().mockResolvedValue({
        endpoint: 'https://openrouter.ai/api/v1',
        apiKey: 'custom-db-key',
        model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        thinkingLevel: 'high',
      }),
    };

    const client = new LlmClient(customProvider);
    await client.completion([{ role: 'user', content: 'Think about this' }]);

    expect(mockCreate).toHaveBeenCalledWith({
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      messages: [{ role: 'user', content: 'Think about this' }],
      reasoning_effort: 'high',
      reasoning: {
        effort: 'high',
      },
    });
  });

  it('propagates provider config failures instead of falling back to defaults', async () => {
    mockCreate.mockReset();

    const customProvider: LlmConfigProvider = {
      getConfig: vi.fn().mockRejectedValue(new Error('db unreachable')),
    };

    const client = new LlmClient(customProvider);

    await expect(client.getConfig()).rejects.toBeInstanceOf(LlmConfigReadFailedError);
    await expect(client.completion([{ role: 'user', content: 'Hi' }])).rejects.toMatchObject({
      code: 'LLM_CONFIG_READ_FAILED',
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('refuses the default environment key on a custom endpoint from the provider', async () => {
    mockCreate.mockReset();
    process.env['OPEN_ROUTER_API_KEY'] = 'test-env-key';

    const customProvider: LlmConfigProvider = {
      getConfig: vi.fn().mockResolvedValue({
        endpoint: 'https://custom-llm.com/v1',
        apiKey: 'test-env-key',
        model: 'custom-model-x',
      }),
    };

    const client = new LlmClient(customProvider);

    await expect(client.getConfig()).rejects.toThrow(LLM_DEFAULT_KEY_REJECTION_MESSAGE);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not send environment credentials to an environment-configured custom endpoint', async () => {
    vi.stubEnv('OPEN_ROUTER_ENDPOINT', 'https://custom.example.com/v1');
    try {
      const client = new LlmClient();
      expect((await client.getConfig()).apiKey).toBe('');
      await expect(client.completion([{ role: 'user', content: 'No credential' }])).rejects.toThrow(
        'API key is not provided'
      );
      expect(mockCreate).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('does not send completion without a custom provider key', async () => {
    const client = new LlmClient({
      getConfig: vi.fn().mockResolvedValue({
        endpoint: 'https://custom.example.com/v1',
        apiKey: '',
        model: 'custom-model',
      }),
    });
    await expect(client.completion([{ role: 'user', content: 'No credential' }])).rejects.toThrow(
      'API key is not provided'
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not resolve configuration until claimed work consumes it', async () => {
    const getConfig = vi.fn().mockRejectedValue(new Error('synthetic settings outage'));
    const client = new LlmClient({ getConfig });
    await client.withConfigSnapshot(async () => {});
    expect(getConfig).not.toHaveBeenCalled();
    let claimed = false;
    await client.withConfigSnapshot(async () => {
      claimed = true;
      await expect(client.getConfig()).rejects.toMatchObject({
        code: 'LLM_CONFIG_READ_FAILED',
      });
      await expect(client.getConfig()).rejects.toMatchObject({
        code: 'LLM_CONFIG_READ_FAILED',
      });
    });
    expect(claimed).toBe(true);
    expect(getConfig).toHaveBeenCalledTimes(1);
  });

  it('pins concurrent reads and completions to one snapshot, then refreshes the next attempt', async () => {
    let model = 'first-model';
    const getConfig = vi.fn(async () => ({
      endpoint: DEFAULT_LLM_ENDPOINT,
      apiKey: 'synthetic',
      model,
    }));
    const client = new LlmClient({ getConfig });
    mockCreate.mockResolvedValue(mockTextCompletion('Synthetic result'));
    await client.withConfigSnapshot(async () => {
      const configs = await Promise.all([client.getConfig(), client.getConfig()]);
      configs[0]!.model = 'caller-mutation';
      model = 'next-model';
      await client.completion([{ role: 'user', content: 'Synthetic input' }]);
      expect((await client.getConfig()).model).toBe('first-model');
    });
    expect(getConfig).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenLastCalledWith(expect.objectContaining({ model: 'first-model' }));
    await client.withConfigSnapshot(async () => {
      expect((await client.getConfig()).model).toBe('next-model');
    });
    expect(getConfig).toHaveBeenCalledTimes(2);
  });
});

const responseFormat = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'test',
    strict: true,
    schema: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
};

describe('structured completions', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    process.env['OPEN_ROUTER_API_KEY'] = 'test-key';
  });

  it.each(['https://openrouter.ai/api/v1', 'https://custom-llm.com/v1'])(
    'passes a strict schema and requires supported routing only for OpenRouter: %s',
    async endpoint => {
      mockCreate.mockResolvedValueOnce({
        choices: [{ finish_reason: 'stop', message: { content: '{}', refusal: null } }],
      });
      const client = new LlmClient({
        getConfig: vi.fn().mockResolvedValue({
          endpoint,
          apiKey: endpoint.includes('openrouter.ai') ? 'test-key' : 'custom-provider-key',
          model: 'test-model',
        }),
      });
      await client.completion('test-model', [{ role: 'user', content: 'Generate' }], { responseFormat });
      expect(mockCreate).toHaveBeenCalledWith({
        model: 'test-model',
        messages: [{ role: 'user', content: 'Generate' }],
        response_format: responseFormat,
        ...(endpoint.includes('openrouter.ai') ? { provider: { require_parameters: true } } : {}),
      });
    }
  );

  it.each(['length', 'content_filter', 'tool_calls'])(
    'rejects incomplete structured output: %s',
    async finishReason => {
      mockCreate.mockResolvedValueOnce({
        choices: [
          {
            finish_reason: finishReason,
            message: { content: '{"partial":', refusal: null },
          },
        ],
      });
      await expect(new LlmClient().completion('test-model', [], { responseFormat })).rejects.toMatchObject({
        code: 'LLM_RESPONSE_INCOMPLETE',
      });
    }
  );

  it('rejects a refusal even when it includes content', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [
        {
          finish_reason: 'stop',
          message: { content: '{}', refusal: 'refused' },
        },
      ],
    });
    await expect(new LlmClient().completion('test-model', [], { responseFormat })).rejects.toMatchObject({
      code: 'LLM_RESPONSE_REFUSED',
    });
  });
});

describe('provider failures answered with HTTP 200', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    process.env['OPEN_ROUTER_API_KEY'] = 'test-key';
  });

  const failure = async (body: unknown) => {
    mockCreate.mockResolvedValueOnce(body);
    return new LlmClient().completion('test-model', []).catch((error: unknown) => error);
  };

  it.each([
    ['rate limit', { error: { code: 429, message: 'private upstream detail' } }],
    ['bad gateway', { error: { code: 502, message: 'private upstream detail' } }],
    ['no choices', { choices: [] }],
    ['interrupted answer', mockTextCompletion('Only the beginning', null, 'error')],
  ])('can be retried: %s', async (_name, body) => {
    const error = await failure(body);

    expect(isRetryableError(error)).toBe(true);
    expect(String(error)).not.toContain('private upstream detail');
  });

  it('is permanent when the provider rejected the request itself', async () => {
    const error = await failure({ error: { code: 400, message: 'invalid request' } });

    expect(error).toBeInstanceOf(Error);
    expect(isRetryableError(error)).toBe(false);
  });
});

describe('plain text completions', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    process.env['OPEN_ROUTER_API_KEY'] = 'test-key';
  });

  it('returns normal text only after a stop finish reason', async () => {
    mockCreate.mockResolvedValueOnce(mockTextCompletion('Complete translation'));

    await expect(new LlmClient().completion('test-model', [])).resolves.toMatchObject({
      content: 'Complete translation',
    });
  });

  it.each(['length', 'content_filter', 'tool_calls', null])(
    'rejects non-stop plain text output even when content is nonempty: %s',
    async finishReason => {
      mockCreate.mockResolvedValueOnce(mockTextCompletion('Only the beginning', null, finishReason));

      await expect(new LlmClient().completion('test-model', [])).rejects.toThrow('did not finish');
    }
  );

  it('rejects a refusal even when it includes plain text', async () => {
    mockCreate.mockResolvedValueOnce(mockTextCompletion('Partial text', 'refused'));

    await expect(new LlmClient().completion('test-model', [])).rejects.toThrow('was refused');
  });
});
