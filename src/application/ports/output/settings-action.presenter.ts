// LAYER: Application
import type { InlineKeyboardButton } from './inline-keyboard.port';
import type { SendResult } from './messaging.port';

/** Each settings message must fit Telegram's delivery budget (UTF-16 is conservative). */
export const SETTINGS_ACTION_TEXT_LIMIT = 4096;

export interface SettingsActionPresenter {
  present(input: {
    externalId: string;
    text: string;
    buttons: InlineKeyboardButton[][];
  }): Promise<SendResult>;
}
