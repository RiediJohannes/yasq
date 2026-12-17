import type { Locator, Page } from '@playwright/test';

import { BaseModal } from './BaseModal';

export enum Preference {
  KEYBOARD_HINTS = 'app-keyboard-hints',
  DEFAULT_READY_STATE = 'app-default-ready-state',
  SHOW_SCORE_DETAILS = 'app-show-score-details',
}

export class UserSettingsModal extends BaseModal {
  readonly themeGroup: Locator;
  readonly keyboardHintsToggle: Locator;
  readonly showScoreDetailsToggle: Locator;
  readonly autoReadyToggle: Locator;

  constructor(page: Page) {
    super(page, '#user-settings-modal');

    this.themeGroup = this.component.locator('#theme-group');
    this.keyboardHintsToggle = this.component.locator('#keyboard-hints');
    this.showScoreDetailsToggle = this.component.locator('#show-score-details');
    this.autoReadyToggle = this.component.locator('#auto-ready');
  }

  async setTheme(theme: 'auto' | 'dark' | 'light') {
    await this.themeGroup.locator(`label[for="theme-${theme}"]`).click();
  }

  async setKeyboardHints(option: boolean) {
    await this.keyboardHintsToggle.setChecked(option, { force: true });
  }

  async setShowScoreDetails(option: boolean) {
    await this.showScoreDetailsToggle.setChecked(option, { force: true });
  }

  async setAutoReady(option: boolean) {
    await this.autoReadyToggle.setChecked(option, { force: true });
  }

  async getPreference(preferenceKey: Preference): Promise<string | null> {
    return await this.page.evaluate((key: string) => localStorage.getItem(key), preferenceKey);
  }
}
