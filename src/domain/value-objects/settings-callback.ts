// LAYER: Domain. Opaque references carry no configuration or identity authority.
export type SettingsCallback =
  | { readonly verb: 'o'; readonly reference: string; readonly position: number }
  | { readonly verb: 'e' | 'c' | 'a' | 'b' | 'x'; readonly reference: string };

export function parseSettingsCallback(value: string): SettingsCallback | null {
  const match = /^st1:([eocabx]):([A-Za-z0-9_-]{22})(?::([1-9]\d?))?$/.exec(value);
  if (!match) return null;
  const reference = match[2]!;
  const verb = match[1];
  if (verb === 'o')
    return match[3] && Number(match[3]) <= 20
      ? { verb, reference, position: Number(match[3]) }
      : null;
  if (match[3]) return null;
  return verb === 'e' || verb === 'c' || verb === 'a' || verb === 'b' || verb === 'x'
    ? { verb, reference }
    : null;
}
