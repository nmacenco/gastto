// LAYER: Application
import type { InlineKeyboardButton } from './inline-keyboard.port';
import type { SendResult } from './messaging.port';

/** Each settings message must fit Telegram's delivery budget (UTF-16 is conservative). */
export const SETTINGS_ACTION_TEXT_LIMIT = 4096;

/** Delivers one message with bound action controls (settings, onboarding). */
export interface ActionControlsPresenter {
  present(input: {
    externalId: string;
    text: string;
    buttons: InlineKeyboardButton[][];
  }): Promise<SendResult>;
}

/** Settings-specific name kept for existing wiring. */
export type SettingsActionPresenter = ActionControlsPresenter;
