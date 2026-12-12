// LAYER: Domain. Opaque onboarding control references carry no identity, file or state authority.

/**
 * `o` option, `n` none of these / "no sé", `c` confirm, `l` list columns,
 * `s` choose another sheet, `x` cancel.
 */
export type OnboardingCallbackVerb = 'o' | 'n' | 'c' | 'l' | 's' | 'x';

export type OnboardingCallback =
  | { readonly verb: 'o'; readonly reference: string; readonly position: number }
  | { readonly verb: Exclude<OnboardingCallbackVerb, 'o'>; readonly reference: string };

export const ONBOARDING_CALLBACK_PREFIX = 'ob1:';
export const ONBOARDING_MAX_OPTIONS = 20;

export function parseOnboardingCallback(value: string): OnboardingCallback | null {
  const match = /^ob1:([onclsx]):([A-Za-z0-9_-]{22})(?::([1-9]\d?))?$/.exec(value);
  if (!match) return null;
  const verb = match[1];
  const reference = match[2]!;
  if (verb === 'o') {
    const position = match[3] ? Number(match[3]) : NaN;
    return position >= 1 && position <= ONBOARDING_MAX_OPTIONS
      ? { verb, reference, position }
      : null;
  }
  if (match[3]) return null;
  return verb === 'n' || verb === 'c' || verb === 'l' || verb === 's' || verb === 'x'
    ? { verb, reference }
    : null;
}

export function onboardingCallbackData(
  verb: OnboardingCallbackVerb,
  reference: string,
  position?: number,
): string {
  return `${ONBOARDING_CALLBACK_PREFIX}${verb}:${reference}${verb === 'o' ? `:${position}` : ''}`;
}
