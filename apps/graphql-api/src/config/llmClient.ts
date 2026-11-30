import { LlmSettingService } from '@darun/translation-service';
import { LlmClient } from '@darun/utils-llm';
import { Container, type ContainerInstance } from 'typedi';

export function registerLlmClient(): void {
  Container.set({
    id: LlmClient,
    factory: (container: ContainerInstance) =>
      new LlmClient({
        getConfig: () => container.get(LlmSettingService).getConfig(),
      }),
  });
}
