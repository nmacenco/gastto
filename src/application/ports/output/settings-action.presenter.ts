// LAYER: Application
import type { InlineKeyboardButton } from './inline-keyboard.port';
import type { SendResult } from './messaging.port';

export interface SettingsActionPresenter {
  present(input: {
    externalId: string;
    text: string;
    buttons: InlineKeyboardButton[][];
  }): Promise<SendResult>;
}
