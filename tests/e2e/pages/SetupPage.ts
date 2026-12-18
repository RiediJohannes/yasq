import type { Locator, Page } from '@playwright/test';

import type {
  AchievementBonusMode,
  FirstBonusMultiplier,
  Joker,
  JokerUsageLimitation,
  JokerUsageScheme,
  StreakBonusMultiplier,
  TimeBonus,
} from '@yasq/shared';

import { BasePage } from './BasePage';

export class SetupPage extends BasePage {
  readonly hostSettings: Locator;
  readonly advancedSettings: Locator;

  readonly roundsInput: Locator;
  readonly maxGuessTimeInput: Locator;
  readonly firstJoker: Locator;

  readonly advancedSettingsToggle: Locator;
  readonly jokerUsageSchemeSelect: Locator;
  readonly jokerBudgetInput: Locator;
  readonly jokerUsesPerRoundSelect: Locator;
  readonly timeBonusSelect: Locator;
  readonly timeBonusPlot: Locator;
  readonly firstBonusGroup: Locator;
  readonly streakBonusGroup: Locator;
  readonly achievementModeRadioGroup: Locator;
  readonly achievementChecklist: Locator;
  readonly achievementRandomInput: Locator;

  readonly hostTransferDropdownBtn: Locator;
  readonly hostTransferList: Locator;
  readonly hostTransferConfirmBtn: Locator;

  readonly startBtn: Locator;
  readonly waitingMsg: Locator;

  constructor(page: Page) {
    super(page);

    this.hostSettings = this.content.locator('#host-settings');
    this.advancedSettings = this.content.locator('#advanced-settings');

    this.roundsInput = this.content.locator('#rounds-input');
    this.maxGuessTimeInput = this.content.locator('#guess-time-input');
    this.firstJoker = this.content.locator('.joker-config-btn').first();

    this.advancedSettingsToggle = this.content.locator('#advanced-settings-btn');
    this.jokerUsageSchemeSelect = this.content.locator('#joker-usage-game-select');
    this.jokerBudgetInput = this.content.locator('#joker-budget-input');
    this.jokerUsesPerRoundSelect = this.content.locator('#joker-usage-round-select');
    this.timeBonusSelect = this.content.locator('#time-bonus-select');
    this.timeBonusPlot = this.content.locator('.time-bonus-plot');
    this.firstBonusGroup = this.content.locator('#first-bonus-group');
    this.streakBonusGroup = this.content.locator('#streak-bonus-group');
    this.achievementModeRadioGroup = this.content.locator('#achievement-mode-group');
    this.achievementChecklist = this.content.locator('.achievement-checklist');
    this.achievementRandomInput = this.content.locator('.achievement-settings input[type="number"]');

    this.hostTransferDropdownBtn = this.content.locator('#host-transfer-dropdown .dropdown-header');
    this.hostTransferList = this.content.locator('#dropdown-list');
    this.hostTransferConfirmBtn = this.content.locator('#btn-confirm-transfer');

    this.startBtn = this.content.locator('#btn-start');
    this.waitingMsg = this.content.locator('#waiting-setup-msg');
  }

  async tabUntilFocused(locator: Locator) {
    while (!(await locator.evaluate(el => el === document.activeElement))) {
      await this.page.keyboard.press('Tab');
    }
  }

  getPlayerItem(id: string): Locator {
    return this.hostTransferList.locator(`.dropdown-item[data-id="${id}"]`);
  }

  async getActiveTimeBonus(): Promise<string> {
    return this.timeBonusSelect.inputValue();
  }

  async setTimeBonus(bonus: TimeBonus | '❌ No time bonus') {
    await this.timeBonusSelect.selectOption(bonus.toString());
  }

  async setJokerUsageScheme(scheme: JokerUsageScheme): Promise<void> {
    await this.jokerUsageSchemeSelect.selectOption(scheme);
    await this.jokerUsageSchemeSelect.focus();
  }

  async setJokerUsesPerRound(limitation: JokerUsageLimitation): Promise<void> {
    await this.jokerUsesPerRoundSelect.selectOption(limitation);
    await this.jokerUsesPerRoundSelect.focus();
  }

  getActiveFirstBonus(): Promise<string> {
    return this.content.locator('input[name="first-bonus"]:checked').first().inputValue();
  }

  getFirstBonusOptionAt(index: number): Locator {
    return this.firstBonusGroup.locator('label').nth(index);
  }

  async setFirstBonus(bonus: FirstBonusMultiplier): Promise<void> {
    await this.firstBonusGroup.locator(`label[for="first-bonus-${bonus}"]`).click();
  }

  getActiveStreakBonus(): Promise<string> {
    return this.content.locator('input[name="streak-bonus"]:checked').first().inputValue();
  }

  getStreakBonusOptionAt(index: number): Locator {
    return this.streakBonusGroup.locator('label').nth(index);
  }

  async setStreakBonus(bonus: StreakBonusMultiplier): Promise<void> {
    await this.streakBonusGroup.locator(`label[for="streak-bonus-${bonus}"]`).click();
  }

  getActiveAchievementMode(): Promise<string> {
    return this.content.locator('input[name="achievement-mode"]:checked').inputValue();
  }

  async setAchievementMode(mode: AchievementBonusMode | 'off'): Promise<void> {
    await this.achievementModeRadioGroup.locator(`label[for="achievement-mode-${mode}"]`).click();
  }

  getFirstAchievementCheckbox(): Locator {
    return this.achievementChecklist.locator('input[type="checkbox"]').first();
  }

  async toggleAchievementType(type: string): Promise<void> {
    await this.achievementChecklist.locator(`label:has-text("${type}") input`).click();
  }

  async getAllJokerButtons(): Promise<Locator[]> {
    return this.content.locator('.joker-config-btn').all();
  }

  async getEnabledJokerButtons(): Promise<Locator[]> {
    return this.content.locator('.joker-config-btn.active').all();
  }

  async getEnabledJokerTypes(): Promise<string[]> {
    const jokerButtons = await this.getEnabledJokerButtons();
    return Promise.all(
      jokerButtons.map(locator =>
        locator.evaluate(button => button.id.replace('config-', '').replace(/-/g, '_').toUpperCase())
      )
    );
  }

  async setEnabledJokers(targetJokers: Set<Joker> | Joker[]): Promise<void> {
    const targetSet = new Set(targetJokers);
    const jokerButtons = await this.getAllJokerButtons();

    for (const locator of jokerButtons) {
      const id = await locator.getAttribute('id');

      const jokerType = id!.replace('config-', '').replace(/-/g, '_').toUpperCase() as Joker;

      const isActive = await locator.evaluate(el => el.classList.contains('active'));
      const shouldBeActive = targetSet.has(jokerType);

      if (isActive !== shouldBeActive) {
        await locator.click();
      }
    }
  }
}
