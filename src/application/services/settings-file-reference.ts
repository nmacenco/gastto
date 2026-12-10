// LAYER: Application. Model references must be literal and single-purpose; never provider IDs.
import { googleSpreadsheetFileId } from '../utils/googleSpreadsheetLink';

export type SettingsFileReference =
  | { kind: 'search-input' }
  | { kind: 'search'; query: string }
  | { kind: 'link'; fileId: string };

export function groundSettingsFileReference(input: {
  kind: 'search' | 'link';
  userReference: string;
  rawMessage: string;
  searching: boolean;
}): SettingsFileReference | null {
  const raw = input.rawMessage.trim();
  const reference = input.userReference.trim();
  if (!reference || reference.length > 2048 || raw.length > 8000 || !raw.includes(reference))
    return null;
  if (input.kind === 'link') {
    const urls = raw.match(/https?:\/\/[^\s<>"']+/giu) ?? [];
    if (urls.length !== 1 || urls[0] !== reference) return null;
    const remainder = raw.replace(reference, '').trim();
    if (
      remainder &&
      !/^(?:usá|usa|usar|elegí|elige|quiero usar|usar la planilla|usá la planilla)\s*:?$/iu.test(
        remainder,
      )
    )
      return null;
    let url: URL;
    try {
      url = new URL(reference);
    } catch {
      return null;
    }
    if (url.username || url.password || url.port) return null;
    const fileId = googleSpreadsheetFileId(reference);
    return fileId ? { kind: 'link', fileId } : null;
  }
  if (/^buscar$/iu.test(raw) && reference === raw) return { kind: 'search-input' };
  // Longest prefix first, so the application's literal term is also the proposed term.
  const query = raw
    .replace(/^(?:buscá la planilla|busca la planilla|buscar|buscá|busca|buscame)\s+/iu, '')
    .trim();
  if (
    (!input.searching && query === raw) ||
    query !== reference ||
    query.length < 2 ||
    query.length > 200 ||
    /https?:\/\//iu.test(query) ||
    /^(?:no|nunca|quizás|si)\b/iu.test(query) ||
    /^(?:sí|si|ok|confirmar|cancelar|volver|activá|activar)$/iu.test(query) ||
    /[¿?]/u.test(query) ||
    /(?:\by\s+(?:confirm|activ|cambi|cancel|guard|busc|sí|si|ok|eleg|selecc)|[;\n])/iu.test(query)
  )
    return null;
  return { kind: 'search', query };
}

/** A proposal cannot select another displayed option absent from the actual message. */
export function isGroundedSettingsOption(rawMessage: string, userReference: string): boolean {
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('es')
      .trim();
  const raw = normalize(rawMessage);
  const reference = normalize(userReference);
  if (!reference || !raw.includes(reference)) return false;
  const [before, ...after] = raw.split(reference);
  if (after.length !== 1) return false;
  return (
    /^(?:(?:elegi|elige|usa|usar|quiero|seleccionar|la|el|opcion|archivo|planilla|hoja|numero)\s+)*$/u.test(
      before ?? '',
    ) && /^[.!\s]*$/u.test(after[0] ?? '')
  );
}
