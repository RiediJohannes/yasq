import AxeBuilder from '@axe-core/playwright';

import { GamePhase } from '@yasq/shared';

import { formatViolations, highlightAccessibilityViolations } from '../utils/accessibility.js';
import { expect, test } from './testSetup';

test.describe('Host UI', () => {
  test.use({
    sessionConfig: {
      playerCount: 3,
      userIndex: 0,
      sessionData: {
        state: { phase: GamePhase.LOBBY },
      },
    },
  });

  test('should be able to see the settings and edit button', async ({ lobbyPage }) => {
    await lobbyPage.waitForLoaded();

    await expect(lobbyPage.settingsSummary).toBeVisible();
    await expect(lobbyPage.roundsDisplay).toBeVisible();
    await expect(lobbyPage.guessTimeDisplay).toBeVisible();
    await expect(lobbyPage.jokersContainer).toBeVisible();
    await expect(lobbyPage.timeBonusDisplay).toBeVisible();
    await expect(lobbyPage.firstBonusDisplay).toBeVisible();
    await expect(lobbyPage.streakBonusDisplay).toBeVisible();
    await expect(lobbyPage.achievementModeDisplay).toBeVisible();

    await expect(lobbyPage.editBtn).toBeVisible();
    await expect(lobbyPage.editBtn).toBeEnabled();
  });

  test('should toggle start button based on participant ready-state updates', async ({ lobbyPage, session }) => {
    const { api, players } = session;

    // Check for the Start Game button
    await expect(lobbyPage.startBtn).toBeVisible();
    await expect(lobbyPage.startBtn).toBeDisabled();

    // MockPlayer1 is ready
    await api.setReady(players[1], true);

    // Not all players ready yet
    await expect(lobbyPage.startBtn).toBeDisabled();

    // MockPlayer2 is ready
    await api.setReady(players[2], true);

    // Button enabled when all players are ready
    await expect(lobbyPage.startBtn).toBeEnabled();

    // MockPlayer2 is no longer ready
    await api.setReady(players[2], false);

    // Button disabled again
    await expect(lobbyPage.startBtn).toBeDisabled();
  });

  test('should display correct badges for host and ready status', async ({ sidebar, session }) => {
    const { api, players } = session;
    const host = players[0];
    const player = players[1];

    // Check for the HOST badge
    await expect(sidebar.getBadge(host.username, 'host')).toBeVisible();
    await expect(sidebar.getBadge(host.username, 'host')).toHaveText('HOST');

    // Set ready and check for the READY badge
    await api.setReady(player, true);
    await expect(sidebar.getBadge(player.username, 'ready')).toBeVisible();
    await expect(sidebar.getBadge(player.username, 'ready')).toHaveText('READY');

    // Unset ready and check badge gone
    await api.setReady(player, false);
    await expect(sidebar.getBadge(player.username, 'ready')).toBeHidden();
  });

  test('should not have any automatically detectable accessibility issues', async ({ lobbyPage, page }, testInfo) => {
    await lobbyPage.waitForLoaded();

    const accessibilityScanResults = await new AxeBuilder({ page })
      .disableRules(['color-contrast', 'page-has-heading-one'])
      .analyze();

    await highlightAccessibilityViolations(page, accessibilityScanResults.violations);

    await testInfo.attach('violations', {
      body: JSON.stringify(accessibilityScanResults.violations, null, 2),
      contentType: 'application/json',
    });

    expect(
      accessibilityScanResults.violations.length,
      `Accessibility violations found:${formatViolations(accessibilityScanResults.violations)}\n\nSee attached violations file for more details.`
    ).toStrictEqual(0);
  });
});

test.describe('Player UI', () => {
  test.use({
    sessionConfig: {
      playerCount: 3,
      userIndex: 1,
      sessionData: {
        state: { phase: GamePhase.LOBBY },
      },
    },
  });

  test('should only be able to see the settings, not the edit button', async ({ lobbyPage }) => {
    await lobbyPage.waitForLoaded();

    await expect(lobbyPage.settingsSummary).toBeVisible();
    await expect(lobbyPage.roundsDisplay).toBeVisible();
    await expect(lobbyPage.guessTimeDisplay).toBeVisible();
    await expect(lobbyPage.jokersContainer).toBeVisible();
    await expect(lobbyPage.timeBonusDisplay).toBeVisible();
    await expect(lobbyPage.firstBonusDisplay).toBeVisible();
    await expect(lobbyPage.streakBonusDisplay).toBeVisible();
    await expect(lobbyPage.achievementModeDisplay).toBeVisible();

    await expect(lobbyPage.editBtn).not.toBeVisible();
  });

  test('should display ready button and toggle status', async ({ lobbyPage, sidebar, session }) => {
    const player = session.players[1];

    // Verify Ready Button Visible
    await expect(lobbyPage.readyBtn).toBeVisible();
    await expect(lobbyPage.readyBtn).toHaveText('Ready Up');

    // Click the Ready button
    await lobbyPage.readyBtn.click();

    // Verify the button text changes
    await expect(lobbyPage.readyBtn).toHaveText("I'm Ready! ✅");

    // Verify the Badge appears in the player list
    await expect(sidebar.getBadge(player.username, 'ready')).toBeVisible();

    // Click the Ready button again
    await lobbyPage.readyBtn.click();

    // Verify the button text changes
    await expect(lobbyPage.readyBtn).toHaveText('Ready Up');

    // Verify the Badge disappears in the player list
    await expect(sidebar.getBadge(player.username, 'ready')).toBeHidden();
  });

  test('should not have any automatically detectable accessibility issues', async ({ lobbyPage, page }, testInfo) => {
    await lobbyPage.waitForLoaded();

    const accessibilityScanResults = await new AxeBuilder({ page })
      .disableRules(['color-contrast', 'page-has-heading-one'])
      .analyze();

    await highlightAccessibilityViolations(page, accessibilityScanResults.violations);

    await testInfo.attach('violations', {
      body: JSON.stringify(accessibilityScanResults.violations, null, 2),
      contentType: 'application/json',
    });

    expect(
      accessibilityScanResults.violations.length,
      `Accessibility violations found:${formatViolations(accessibilityScanResults.violations)}\n\nSee attached violations file for more details.`
    ).toStrictEqual(0);
  });
});
