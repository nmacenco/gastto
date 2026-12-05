import { describe, expect, it } from 'vitest';
import { Sha256SemanticRoutingPolicy, type SemanticRoutingConfig } from './runtime-policy';

const config: SemanticRoutingConfig = {
  stateModes: { IDLE: 'shadow', EXPENSE_RECEIVING: 'enabled' },
  cohortPercent: 100,
  shadowSamplePercent: 100,
  cohortSeed: 'test-seed',
};

describe('Sha256SemanticRoutingPolicy', () => {
  it.each([
    ['enabled', 100, 100, true],
    ['off', 100, 100, false],
    ['shadow', 100, 100, false],
    ['enabled', 0, 100, false],
    ['enabled', 100, 0, false],
    ['enabled', 100, 50, false],
  ] as const)(
    'offers free-text instructions only with unconditional admission (%s, cohort=%s, sample=%s)',
    (mode, cohortPercent, shadowSamplePercent, expected) => {
      const policy = new Sha256SemanticRoutingPolicy({
        ...config,
        stateModes: { EXPENSE_CORRECTING: mode },
        cohortPercent,
        shadowSamplePercent,
      });
      expect(
        policy.canOfferFreeText({
          userId: 'owner',
          state: 'EXPENSE_CORRECTING',
          substep: 'category-choice',
        }),
      ).toBe(expected);
    },
  );

  it('enables both migrated choice substeps while keeping ordinary correction unavailable', () => {
    const policy = new Sha256SemanticRoutingPolicy({
      ...config,
      stateModes: { EXPENSE_CORRECTING: 'enabled' },
    });
    const input = {
      userId: 'owner',
      externalMessageId: 'choice',
      state: 'EXPENSE_CORRECTING' as const,
      messageKind: 'free_text' as const,
      providerAvailable: true,
    };
    expect(policy.resolve({ ...input, substep: 'category-choice' })).toMatchObject({
      mode: 'enabled',
    });
    expect(policy.resolve({ ...input, substep: 'subcategory-choice' })).toMatchObject({
      mode: 'enabled',
    });
    expect(
      policy.canOfferFreeText({
        userId: 'owner',
        state: 'EXPENSE_CORRECTING',
        substep: 'subcategory-choice',
      }),
    ).toBe(true);
    expect(policy.resolve({ ...input, substep: null })).toMatchObject({
      mode: 'unavailable',
      code: 'ENABLED_CAPABILITY_UNAVAILABLE',
    });
    expect(policy.resolve({ ...input, substep: 'legacy-choice' })).toMatchObject({
      mode: 'unavailable',
      code: 'UNSUPPORTED_CONFIGURATION',
    });
  });

  it('selects stable SHA-256 buckets for an admitted shadow message', () => {
    const policy = new Sha256SemanticRoutingPolicy(config);
    const input = {
      userId: 'user-1',
      externalMessageId: 'message-1',
      state: 'IDLE' as const,
      substep: null,
      messageKind: 'free_text' as const,
      providerAvailable: true,
    };

    expect(policy.admitsForObservation(input.userId)).toBe(true);
    expect(policy.resolve(input)).toEqual(policy.resolve(input));
    expect(policy.resolve(input)).toMatchObject({ mode: 'shadow' });
  });

  it('defaults unconfigured states to off and bypasses typed or sensitive input', () => {
    const policy = new Sha256SemanticRoutingPolicy(config);
    expect(
      policy.resolve({
        userId: 'user-1',
        externalMessageId: 'message-1',
        state: 'EXPENSE_REVIEW',
        substep: null,
        messageKind: 'free_text',
        providerAvailable: true,
      }),
    ).toEqual({ mode: 'off', reason: 'state_off' });
    for (const messageKind of ['typed_callback', 'sensitive_command'] as const) {
      expect(
        policy.resolve({
          userId: 'user-1',
          externalMessageId: 'message-1',
          state: 'IDLE',
          substep: null,
          messageKind,
          providerAvailable: true,
        }),
      ).toEqual({ mode: 'off', reason: 'deterministic_bypass' });
    }
  });

  it('fails closed for unavailable providers and unsupported substeps, and enables recognition', () => {
    const policy = new Sha256SemanticRoutingPolicy(config);
    const base = {
      userId: 'user-1',
      externalMessageId: 'message-1',
      substep: null,
      messageKind: 'free_text' as const,
      providerAvailable: true,
    };
    expect(policy.resolve({ ...base, state: 'IDLE', providerAvailable: false })).toEqual({
      mode: 'unavailable',
      requestedMode: 'shadow',
      code: 'PROVIDER_UNAVAILABLE',
    });
    const enabled = policy.resolve({ ...base, state: 'EXPENSE_RECEIVING' });
    expect(enabled.mode).toBe('enabled');
    if (enabled.mode !== 'enabled') throw new Error('Expected enabled semantic routing');
    expect(enabled.cohortBucket).toBeTypeOf('number');
    expect(enabled.sampleBucket).toBeTypeOf('number');
    expect(policy.resolve({ ...base, state: 'IDLE', substep: 'unknown' })).toEqual({
      mode: 'unavailable',
      requestedMode: 'shadow',
      code: 'UNSUPPORTED_CONFIGURATION',
    });
  });

  it('does not admit users when all states or capacity are off', () => {
    expect(
      new Sha256SemanticRoutingPolicy({ ...config, stateModes: {} }).admitsForObservation('u'),
    ).toBe(false);
    expect(
      new Sha256SemanticRoutingPolicy({ ...config, cohortPercent: 0 }).admitsForObservation('u'),
    ).toBe(false);
  });

  it.each(['EXPENSE_CLARIFYING', 'EXPENSE_REVIEW'] as const)(
    'enables the delivered stateful expense capability in %s',
    (state) => {
      const policy = new Sha256SemanticRoutingPolicy({
        ...config,
        stateModes: { [state]: 'enabled' },
      });
      expect(
        policy.resolve({
          userId: 'user-1',
          externalMessageId: 'message-1',
          state,
          substep: null,
          messageKind: 'free_text',
          providerAvailable: true,
        }).mode,
      ).toBe('enabled');
    },
  );

  it('enables delivered file and sheet option capabilities', () => {
    const policy = new Sha256SemanticRoutingPolicy({
      ...config,
      stateModes: { ONBOARDING_FILE: 'enabled', ONBOARDING_SHEET: 'enabled' },
    });
    const base = {
      userId: 'user-1',
      externalMessageId: 'message-1',
      substep: null,
      messageKind: 'free_text' as const,
      providerAvailable: true,
    };
    expect(policy.resolve({ ...base, state: 'ONBOARDING_FILE' }).mode).toBe('enabled');
    expect(policy.resolve({ ...base, state: 'ONBOARDING_SHEET' }).mode).toBe('enabled');
    expect(policy.resolve({ ...base, state: 'ONBOARDING_SHEET', substep: 'idk' }).mode).toBe(
      'enabled',
    );
  });
});
