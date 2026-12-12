import { describe, expect, it } from 'vitest';
import { onboardingCallbackData, parseOnboardingCallback } from './onboarding-callback';

const ref = 'abcdefghijklmnopqrstuv';

describe('parseOnboardingCallback', () => {
  it.each([
    [`ob1:o:${ref}:1`, { verb: 'o', reference: ref, position: 1 }],
    [`ob1:o:${ref}:20`, { verb: 'o', reference: ref, position: 20 }],
    [`ob1:n:${ref}`, { verb: 'n', reference: ref }],
    [`ob1:c:${ref}`, { verb: 'c', reference: ref }],
    [`ob1:l:${ref}`, { verb: 'l', reference: ref }],
    [`ob1:s:${ref}`, { verb: 's', reference: ref }],
    [`ob1:x:${ref}`, { verb: 'x', reference: ref }],
  ])('accepts %s', (raw, expected) => {
    expect(parseOnboardingCallback(raw)).toEqual(expected);
  });

  it.each([
    `ob1:o:${ref}`,
    `ob1:o:${ref}:0`,
    `ob1:o:${ref}:21`,
    `ob1:c:${ref}:1`,
    `ob1:z:${ref}`,
    `ob1:o:short:1`,
    `ob2:o:${ref}:1`,
    `st1:o:${ref}:1`,
    `ob1:o:${ref}:1:extra`,
  ])('rejects %s', (raw) => {
    expect(parseOnboardingCallback(raw)).toBeNull();
  });

  it('round-trips generated callback data within the Telegram 64-byte limit', () => {
    const data = onboardingCallbackData('o', ref, 20);
    expect(data.length).toBeLessThanOrEqual(64);
    expect(parseOnboardingCallback(data)).toEqual({ verb: 'o', reference: ref, position: 20 });
    expect(parseOnboardingCallback(onboardingCallbackData('c', ref))).toEqual({
      verb: 'c',
      reference: ref,
    });
  });
});
