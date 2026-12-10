import { describe, expect, it, vi } from 'vitest';
import {
  buildHelpConversation,
  buildHelpConfig,
} from '../../../__tests__/factories/contextual-help';
import { GetContextualHelp } from './GetContextualHelp';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { contextualHelpCopies } from '../../copies/contextual-help.copies';
import type { IConversationStateRepository } from '../../../domain/ports/repositories';
import type { ContextualHelpTopic } from '../../../domain/value-objects/contextual-help';

function harness(review = false) {
  const state = buildHelpConversation(review);
  const config = buildHelpConfig();
  const repository = { findByUserId: vi.fn().mockResolvedValue(state) };
  const configs = { findByUserId: vi.fn().mockResolvedValue(config) };
  const users = { findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: state.userId }) };
  const settings = {
    execute: vi.fn().mockResolvedValue({
      credentialStatus: 'available',
      provider: 'google',
      fileName: 'Gastos',
      sheetName: 'Noviembre',
    }),
  };
  const capabilities = {
    googleSettings: true,
    catalogs: true,
    emailReplacement: true,
    accountDeletion: false,
    accessApproval: true,
  };
  let leaseValid = true;
  const deps = {
    repository,
    configs,
    users,
    settings,
    capabilities,
    logger: { error: vi.fn() },
    snapshotValidator: new ValidateConversationSnapshot(
      repository as unknown as IConversationStateRepository,
      () => leaseValid,
    ),
  };
  return {
    ...deps,
    state,
    config,
    invalidate: () => {
      leaseValid = false;
    },
    operation: new GetContextualHelp(deps),
    input: {
      userId: state.userId,
      externalId: 'help-chat',
      channel: 'telegram' as const,
      expected: {
        currentState: state.currentState,
        revision: state.revision,
        expiry: 'unexpired' as const,
      },
      topic: 'change_sheet' as ContextualHelpTopic,
    },
  };
}

describe('GetContextualHelp', () => {
  it.each([false, true])(
    'returns the actual procedure with unchanged state (review=%s)',
    async (review) => {
      const h = harness(review);
      const before = structuredClone(h.state);
      const result = await h.operation.execute(h.input);
      expect(result).toMatchObject({
        code: 'available',
        guidance: {
          topic: 'change_sheet',
          contentVersion: 'contextual-help-v3',
          restriction: review ? 'finish_or_cancel_expense' : 'none',
        },
      });
      const copy = contextualHelpCopies.render(result);
      expect(copy).toContain('configuración');
      expect(copy).toContain('4. Cambiar hoja');
      expect(copy).toContain('Activar esta hoja');
      expect(copy).toContain('/ajustes');
      expect(h.state).toEqual(before);
      expect(copy.includes('Primero confirmá o cancelá')).toBe(review);
      expect(h.users.findByMessagingIdentity).toHaveBeenCalledWith('telegram', 'help-chat');
    },
  );

  it.each(['awaitingZeroConfirmation', 'pendingHighAmountConfirmation'])(
    'preserves the pending %s stage',
    async (flag) => {
      const h = harness(true);
      h.state.statePayload![flag] = true;
      const before = structuredClone(h.state);
      const result = await h.operation.execute(h.input);
      expect(result.code).toBe('available');
      expect(h.state).toEqual(before);
      expect(contextualHelpCopies.render(result)).toContain(
        flag === 'awaitingZeroConfirmation' ? 'importe cero' : 'importe alto',
      );
    },
  );

  it.each(['missing', 'revoked'])(
    'explains %s credentials without initiating OAuth',
    async (credentialStatus) => {
      const h = harness();
      h.settings.execute.mockResolvedValue({
        credentialStatus,
        provider: 'google',
        fileName: null,
        sheetName: null,
      });
      const result = await h.operation.execute(h.input);
      expect(result).toMatchObject({ code: 'setup_required', nextStep: 'continue_oauth' });
      expect(contextualHelpCopies.render(result)).toContain('Escribí continuar');
    },
  );

  it('explains incomplete categories and keeps idle unchanged', async () => {
    const h = harness();
    h.config.categoriesConfirmedAt = null;
    expect(await h.operation.execute(h.input)).toMatchObject({
      code: 'setup_required',
      nextStep: 'start_onboarding',
    });
    expect(h.state.currentState).toBe('IDLE');
  });

  it.each(['missing', 'revoked'])(
    'uses settings reauthorization for %s credentials without access approval',
    async (credentialStatus) => {
      const h = harness();
      h.capabilities.accessApproval = false;
      h.settings.execute.mockResolvedValue({ credentialStatus, provider: 'google' });
      const before = structuredClone(h.state);
      const result = await h.operation.execute(h.input);
      expect(result).toMatchObject({ code: 'setup_required', nextStep: 'reauthorize_google' });
      expect(contextualHelpCopies.render(result)).toContain('elegí 2');
      expect(contextualHelpCopies.render(result)).not.toContain('Escribí empezar');
      expect(h.state).toEqual(before);
    },
  );

  it('does not invent a reconnection path when its handler is unavailable', async () => {
    const h = harness();
    h.capabilities.accessApproval = false;
    h.capabilities.googleSettings = false;
    h.settings.execute.mockResolvedValue({ credentialStatus: 'missing', provider: 'google' });
    expect(await h.operation.execute({ ...h.input, topic: 'settings_overview' })).toEqual({
      code: 'unavailable',
    });
  });

  it('filters capabilities and never claims unavailable deletion is active', async () => {
    const h = harness();
    h.capabilities.googleSettings = false;
    h.capabilities.emailReplacement = false;
    const copy = contextualHelpCopies.render(
      await h.operation.execute({ ...h.input, topic: 'settings_overview' }),
    );
    expect(copy).toContain('no está disponible en este entorno');
    expect(copy).not.toContain('Volver a autorizar');
    expect(copy).not.toContain('7.');
    expect(copy).toContain('Administrar categorías');
    expect(copy).not.toContain('Escribí cancelar');
  });

  it.each(['identity', 'foreign_config', 'unpresented', 'substep', 'screen'])(
    'rejects invalid %s context',
    async (kind) => {
      const h = harness(kind !== 'screen');
      if (kind === 'identity')
        h.users.findByMessagingIdentity.mockResolvedValue({ userId: 'other' });
      if (kind === 'foreign_config') h.config.userId = 'other';
      if (kind === 'unpresented') h.state.statePayload!.reviewBinding = null;
      if (kind === 'substep') h.state.statePayload!.step = 'unknown';
      if (kind === 'screen') h.state.statePayload = { screen: 'account_deletion' };
      expect(await h.operation.execute(h.input)).toEqual({ code: 'invalid_state_context' });
    },
  );

  it.each(['revision', 'expiry', 'lease', 'configuration', 'credential'])(
    'discards results on a concurrent %s change',
    async (kind) => {
      const h = harness(true);
      h.settings.execute.mockImplementation(() => {
        if (kind === 'revision') h.state.revision = '8';
        if (kind === 'expiry') h.state.expiresAt = new Date(0);
        if (kind === 'lease') h.invalidate();
        if (kind === 'configuration')
          h.configs.findByUserId.mockResolvedValue({ ...h.config, id: 'replaced' });
        return Promise.resolve({
          credentialStatus:
            kind === 'credential' && h.settings.execute.mock.calls.length > 1
              ? 'revoked'
              : 'available',
          provider: 'google',
        });
      });
      expect(await h.operation.execute(h.input)).toEqual({ code: 'stale_context' });
    },
  );

  it('returns bounded infrastructure failure with safe structured logging', async () => {
    const h = harness();
    h.configs.findByUserId.mockRejectedValue(new Error('private provider detail'));
    const result = await h.operation.execute(h.input);
    expect(result).toEqual({ code: 'unavailable' });
    expect(JSON.stringify(h.logger.error.mock.calls)).not.toContain('private provider detail');
  });

  it('rejects an unknown topic and unsupported provider procedure', async () => {
    const h = harness();
    expect(
      await h.operation.execute({ ...h.input, topic: 'invented' as ContextualHelpTopic }),
    ).toEqual({ code: 'unsupported_topic' });
    h.config.provider = 'microsoft';
    expect(await h.operation.execute(h.input)).toEqual({ code: 'unavailable' });
  });
});
