import { describe, expect, it, vi } from 'vitest';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import { parseOnboardingCallback } from '../../../domain/value-objects/onboarding-callback';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import {
  currentOnboardingPresentation,
  parseOnboardingPresentation,
  validOnboardingAction,
} from '../../services/onboarding-presentation';
import { PresentOnboardingControls } from './PresentOnboardingControls';

const files = [
  { id: 'f1', name: 'Gastos 2026', mimeType: 'sheet', modifiedAt: '2026-12-01T10:00:00.000Z' },
  { id: 'f2', name: 'Viajes', mimeType: 'sheet', modifiedAt: '2026-12-01T10:00:00.000Z' },
];

function fileState(overrides: Partial<ConversationState> = {}): ConversationState {
  return {
    userId: 'user-1',
    revision: '3',
    currentState: 'ONBOARDING_FILE',
    statePayload: { provider: 'google', fileList: files },
    enteredAt: new Date('2026-12-12T09:00:00Z'),
    expiresAt: null,
    updatedAt: new Date('2026-12-12T09:00:00Z'),
    ...overrides,
  };
}

function harness(initial: ConversationState | null, presentResult = { status: 'success' }) {
  let current = initial;
  const execute = vi.fn(
    (input: {
      targetState: string;
      payload?: Record<string, unknown> | null;
      expiresAt?: Date | null;
    }) => {
      current = {
        ...current!,
        currentState: input.targetState as ConversationState['currentState'],
        statePayload: input.payload ?? null,
        expiresAt: input.expiresAt ?? null,
        revision: String(Number(current!.revision) + 1),
      };
      return Promise.resolve({ status: 'updated' as const, state: current });
    },
  );
  const transition = {
    currentState: () => current,
    execute,
    assertExecutionIsCurrent: vi.fn().mockResolvedValue(undefined),
  } as unknown as TransitionConversationState;
  const sendMessage = vi.fn().mockResolvedValue({ status: 'success' });
  const present = vi.fn().mockResolvedValue(presentResult);
  const useCase = new PresentOnboardingControls({
    transition,
    messaging: { sendMessage },
    presenter: { present },
  });
  return { useCase, execute, sendMessage, present, state: () => current };
}

const input = {
  userId: 'user-1',
  externalId: 'chat-1',
  channel: 'telegram' as const,
  text: 'Encontré estos archivos recientes:\n1. Gastos 2026\n2. Viajes\n3. Ninguno',
  screen: 'file' as const,
};

describe('PresentOnboardingControls', () => {
  it('persists an unpresented binding, sends one keyboard, then marks it presented', async () => {
    const h = harness(fileState());

    await expect(h.useCase.present(input)).resolves.toBe('presented');

    expect(h.execute).toHaveBeenCalledTimes(2);
    const first = h.execute.mock.calls[0]![0].payload as Record<string, unknown>;
    expect(parseOnboardingPresentation(first)?.presentedAt).toBeNull();
    expect(h.present).toHaveBeenCalledOnce();
    const sent = h.present.mock.calls[0]![0] as {
      text: string;
      buttons: { text: string; callbackData: string }[][];
    };
    expect(sent.text).toContain('Tocá un botón o escribí tu respuesta.');
    expect(sent.buttons.map((row) => row[0]!.text)).toEqual([
      '1. Gastos 2026',
      '2. Viajes',
      '🔍 Buscar por nombre',
      'Cancelar',
    ]);
    const presentation = currentOnboardingPresentation(h.state()!);
    expect(presentation?.presentedAt).not.toBeNull();
    expect(sent.buttons[0]![0]!.callbackData).toBe(`ob1:o:${presentation!.reference}:1`);
    expect(h.state()!.statePayload).toMatchObject({ provider: 'google', fileList: files });
    expect(h.sendMessage).not.toHaveBeenCalled();
  });

  it('sends the plain prompt on WhatsApp without storing a binding', async () => {
    const h = harness(fileState());

    await expect(h.useCase.present({ ...input, channel: 'whatsapp' })).resolves.toBe('text_only');

    expect(h.sendMessage).toHaveBeenCalledWith('chat-1', input.text);
    expect(h.execute).not.toHaveBeenCalled();
    expect(h.present).not.toHaveBeenCalled();
  });

  it('falls back to text when the state no longer shows that screen', async () => {
    const h = harness(fileState({ statePayload: { provider: 'google', step: 'searching' } }));

    await expect(h.useCase.present(input)).resolves.toBe('text_only');
    expect(h.sendMessage).toHaveBeenCalledWith('chat-1', input.text);
    expect(h.execute).not.toHaveBeenCalled();
  });

  it('keeps the binding unpresented and sends the plain prompt when the keyboard fails', async () => {
    const h = harness(fileState(), { status: 'failure', errorCode: 'SEND_FAILED' } as never);

    await expect(h.useCase.present(input)).resolves.toBe('delivery_failed');

    expect(h.execute).toHaveBeenCalledOnce();
    expect(parseOnboardingPresentation(h.state()!.statePayload)?.presentedAt).toBeNull();
    expect(currentOnboardingPresentation(h.state()!)).toBeNull();
    expect(h.sendMessage).toHaveBeenCalledWith('chat-1', input.text);
  });

  it('reports not_delivered when neither the buttons nor the plain prompt arrived', async () => {
    const h = harness(fileState(), { status: 'failure', errorCode: 'SEND_FAILED' } as never);
    h.sendMessage.mockResolvedValueOnce({ status: 'failure', errorCode: 'SEND_FAILED' });

    await expect(h.useCase.present(input)).resolves.toBe('not_delivered');
  });

  it('replaces an older binding so its buttons become stale', async () => {
    const h = harness(fileState());
    await h.useCase.present(input);
    const old = currentOnboardingPresentation(h.state()!)!;

    await h.useCase.present(input);
    const fresh = currentOnboardingPresentation(h.state()!)!;

    expect(fresh.reference).not.toBe(old.reference);
    const oldTap = parseOnboardingCallback(`ob1:o:${old.reference}:1`)!;
    expect(validOnboardingAction(h.state()!, oldTap, new Date().toISOString())).toBeNull();
  });
});

describe('validOnboardingAction', () => {
  async function presented() {
    const h = harness(fileState());
    await h.useCase.present(input);
    return { state: h.state()!, presentation: currentOnboardingPresentation(h.state()!)! };
  }

  it('accepts the delivered reference, verb and option', async () => {
    const { state, presentation } = await presented();
    const tap = parseOnboardingCallback(`ob1:o:${presentation.reference}:2`)!;
    expect(validOnboardingAction(state, tap, new Date().toISOString())).toEqual(presentation);
  });

  it.each([
    ['an option that was not shown', (ref: string) => `ob1:o:${ref}:3`],
    ['a verb that was not offered', (ref: string) => `ob1:c:${ref}`],
    ['another reference', () => 'ob1:o:zzzzzzzzzzzzzzzzzzzzzz:1'],
  ])('rejects %s', async (_name, data) => {
    const { state, presentation } = await presented();
    const tap = parseOnboardingCallback(data(presentation.reference))!;
    expect(validOnboardingAction(state, tap, new Date().toISOString())).toBeNull();
  });

  it('rejects a tap after the list changed under the same screen', async () => {
    const { state, presentation } = await presented();
    const changed: ConversationState = {
      ...state,
      statePayload: { ...state.statePayload, fileList: [files[1]] },
    };
    const tap = parseOnboardingCallback(`ob1:o:${presentation.reference}:1`)!;
    expect(validOnboardingAction(changed, tap, new Date().toISOString())).toBeNull();
  });

  it('rejects a tap after the state moved to another step', async () => {
    const { state, presentation } = await presented();
    const moved: ConversationState = { ...state, currentState: 'ONBOARDING_SHEET' };
    const tap = parseOnboardingCallback(`ob1:o:${presentation.reference}:1`)!;
    expect(validOnboardingAction(moved, tap, new Date().toISOString())).toBeNull();
  });

  it('rejects an expired or pre-delivery receipt time', async () => {
    const { state, presentation } = await presented();
    const tap = parseOnboardingCallback(`ob1:o:${presentation.reference}:1`)!;
    const afterExpiry = new Date(Date.parse(presentation.expiresAt) + 1).toISOString();
    const beforeDelivery = new Date(Date.parse(presentation.presentedAt!) - 1).toISOString();
    expect(validOnboardingAction(state, tap, afterExpiry)).toBeNull();
    expect(validOnboardingAction(state, tap, beforeDelivery)).toBeNull();
    expect(validOnboardingAction(state, tap, 'not-a-date')).toBeNull();
  });
});
