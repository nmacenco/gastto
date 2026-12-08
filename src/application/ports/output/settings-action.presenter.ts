// LAYER: Application
import type { InlineKeyboardButton } from './inline-keyboard.port';
import type { SendResult } from './messaging.port';

/** A settings review and its keyboard must fit one Telegram message (UTF-16 is conservative). */
export const SETTINGS_ACTION_TEXT_LIMIT = 4096;

export interface SettingsActionPresenter {
  present(input: {
    externalId: string;
    text: string;
    buttons: InlineKeyboardButton[][];
  }): Promise<SendResult>;
}
