import type { Locator, Page } from '@playwright/test';

import { BasePage } from './BasePage';

export class FinalResultsPage extends BasePage {
  readonly playerCards: Locator;
  readonly readyBtn: Locator;
  readonly restartBtn: Locator;
  readonly gameStats: Locator;
  readonly statItems: Locator;
  readonly imageDownloadBtn: Locator;

  constructor(page: Page) {
    super(page);

    this.playerCards = this.content.locator('.player-card');
    this.readyBtn = this.content.locator('#btn-ready');
    this.restartBtn = this.content.locator('#btn-restart');
    this.gameStats = this.content.locator('.game-stats');
    this.statItems = this.gameStats.locator('.game-stat-item');
    this.imageDownloadBtn = this.content.locator('#btn-download-image');
  }

  getPlayerCard(index: number) {
    const card = this.playerCards.nth(index);
    const badges = card.locator('.player-achievements .badge');

    return {
      card,
      rank: card.locator('.rank'),
      name: card.locator('.name'),
      score: card.locator('.total-score'),
      bubbles: card.locator('.round-bubble'),
      badges,
      // Helper to get achievement bonus badge
      getBadge: (badgeIndex: number) => {
        const badge = badges.nth(badgeIndex);
        const tooltip = badge.locator('.tooltip-content');

        return {
          badge,
          tooltip,
        };
      },
      // Helper to filter bubbles by status class
      getBubbles: (status: 'correct' | 'incorrect') => card.locator(`.round-bubble.${status}`),
    };
  }

  getStatItem(index: number) {
    const item = this.statItems.nth(index);
    const tooltip = item.locator('.tooltip-content');

    return {
      item,
      label: item.locator('.game-stat-label'),
      value: item.locator('.game-stat-value'),
      subValue: item.locator('.game-stat-subvalue'),
      avatar: item.locator('img'),
      tooltip,
      tooltipText: tooltip.locator('.game-stat-tooltip-text'),
      trackGame: tooltip.locator('.game-stat-track-details strong'),
      trackTitle: tooltip.locator('.game-stat-track-details i'),
    };
  }
}
