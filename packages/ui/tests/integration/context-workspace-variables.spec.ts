import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { ref } from 'vue'
import { setActivePinia } from 'pinia'
import { PromptService } from '@prompt-optimizer/core'

import ContextSystemWorkspace from '../../src/components/context-mode/ContextSystemWorkspace.vue'
import ContextUserWorkspace from '../../src/components/context-mode/ContextUserWorkspace.vue'
import { resetFunctionModelManagerSingleton } from '../../src/composables/model/useFunctionModelManager'
import { useProMultiMessageSession } from '../../src/stores/session/useProMultiMessageSession'
import { useProVariableSession } from '../../src/stores/session/useProVariableSession'
import { useSessionManager } from '../../src/stores/session/useSessionManager'
import { createPreferenceServiceStub, createTestPinia } from '../utils/pinia-test-helpers'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}))

vi.mock('../../src/composables/ui/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}))

describe('context workspace variables', () => {
  afterEach(() => resetFunctionModelManagerSingleton())

  it.each([
    { mode: 'pro-variable', component: ContextUserWorkspace, useSession: useProVariableSession },
    { mode: 'pro-multi', component: ContextSystemWorkspace, useSession: useProMultiMessageSession },
  ])('$mode sends a value that names another variable as written', async ({ mode, component, useSession }) => {
    const prompt = 'Improve: {{prompt}}'
    const session = {
      prompt,
      temporaryVariables: { prompt: 'Hi {{who}}', who: 'Bob' },
      conversationMessagesSnapshot: [{ id: 'message-1', role: 'user', content: prompt }],
      selectedMessageId: 'message-1',
      testVariants: [{ id: 'a', version: 0, modelKey: 'test-model' }],
    }
    const modelManager = {
      ensureInitialized: vi.fn(),
      getAllModels: vi.fn().mockResolvedValue([]),
      getEnabledModels: vi.fn().mockResolvedValue([]),
      getModel: vi.fn().mockResolvedValue({}),
    }
    const sendMessageStream = vi.fn()
    const { pinia, services } = createTestPinia({
      preferenceService: createPreferenceServiceStub({
        get: async (key: string, fallback: unknown) => (key === `session/v1/${mode}` ? session : fallback) as any,
      }),
      modelManager: modelManager as any,
      promptService: new PromptService(modelManager as any, { sendMessageStream } as any, {} as any, {} as any),
    })
    setActivePinia(pinia)
    useSessionManager().injectSubModeReaders({
      getFunctionMode: () => 'pro',
      getBasicSubMode: () => 'user',
      getProSubMode: () => (mode === 'pro-multi' ? 'multi' : 'variable'),
      getImageSubMode: () => 'text2image',
    })
    await useSession(pinia).restoreSession()
    const wrapper = shallowMount(component as typeof ContextUserWorkspace, {
      props: { isCompareMode: true, globalVariables: {}, predefinedVariables: {} },
      global: { plugins: [pinia], provide: { services: ref(services) } },
    })
    await flushPromises()

    await (wrapper.vm as any).runVariant('a')

    expect(sendMessageStream.mock.calls[0]?.[0]).toEqual([
      { role: 'user', content: 'Improve: Hi {{who}}' },
    ])
  })
})
