import AxeBuilder from '@axe-core/playwright';

import { Joker, JokerUsageLimitation, JokerUsageScheme, RoundTimings } from '@yasq/shared';

import sessionData from '../../mock_data/fixtures/playing.json';
import { formatViolations, highlightAccessibilityViolations } from '../utils/accessibility.js';
import { expect, test } from './testSetup';

test.describe('Host UI', () => {
  test.use({
    sessionConfig: {
      playerCount: 3,
      userIndex: 0,
      sessionData,
    },
  });

  test.beforeEach(async ({ session, playingPage }) => {
    const startTime = Date.now();
    const endTime = startTime + 300_000;

    await session.api.startPlayback(startTime, endTime);

    // Wait until the countdown disappears
    await expect(playingPage.countdownOverlay).toBeHidden({ timeout: 15_000 });
  });

  test('should display information about current track', async ({ playingPage }) => {
    await expect(playingPage.hostUi).toBeVisible();

    // Verify track info
    await expect(playingPage.summary.getByText('Now playing')).toBeVisible();
    await expect(playingPage.summary.getByText('Game A')).toBeVisible();
    await expect(playingPage.summary.getByText('Track A')).toBeVisible();

    // Verify tags
    await expect(playingPage.tagBadges).toHaveCount(2);
    await expect(playingPage.getTagBadge('Platform A')).toBeVisible();
    await expect(playingPage.getTagBadge('2026')).toBeVisible();

    // Check for wait message
    await expect(playingPage.hostUi.getByText(/wait/i)).toBeVisible();
  });

  test('should not have any automatically detectable accessibility issues', async ({ playingPage, page }, testInfo) => {
    await playingPage.waitForLoaded();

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
      playerCount: 5,
      userIndex: 1,
      sessionData,
    },
  });

  test.describe('Before Round Start', () => {
    test('should show "Ready?" overlay before round has started', async ({ playingPage }) => {
      await expect(playingPage.countdownOverlay).toBeVisible();
      await expect(playingPage.countdownText).toBeVisible();
      await expect(playingPage.countdownText).toContainText('Ready?');
      await expect(playingPage.countdownNumber).not.toBeVisible();
    });

    test('should count down 3-2-1 and then hide the countdown before the round starts', async ({
      playingPage,
      session,
    }) => {
      await playingPage.startRecordingCountdown();
      await expect(playingPage.countdownOverlay).toBeVisible();

      const startTime = Date.now() + 5000 + RoundTimings.COUNTDOWN_DURATION;
      await session.api.startPlayback(startTime, startTime + 300_000);

      await expect(playingPage.countdownText).toBeVisible();
      await expect(playingPage.countdownText).not.toBeVisible({ timeout: 20_000 });

      await expect.poll(() => playingPage.getRecordedCountdown(), { timeout: 20_000 }).toStrictEqual(['3', '2', '1']);

      await expect(playingPage.countdownOverlay).toBeHidden();
      await expect(playingPage.guessInput).toBeVisible();
      await expect(playingPage.guessInput).toBeFocused();

      await playingPage.stopRecordingCountdown();
    });
  });

  test.describe('During Round', () => {
    test.beforeEach(async ({ session, playingPage }) => {
      const startTime = Date.now();
      const endTime = startTime + 300_000;

      await session.api.startPlayback(startTime, endTime);

      // Wait until the countdown disappears
      await expect(playingPage.countdownOverlay).toBeHidden({ timeout: 15_000 });
    });

    test('should show wait message after submitting a guess', async ({ playingPage, sidebar, session }) => {
      // Playing UI visible as expected
      await expect(playingPage.guessInput).toBeVisible();
      await expect(playingPage.waitMessage).toBeHidden();

      // Submit a guess
      await playingPage.guessInput.fill('Game XY');
      await playingPage.submitBtn.click();

      // Verify UI state change
      await expect(playingPage.guessInput).toBeHidden();
      await expect(playingPage.waitMessage).toBeVisible();
      await expect(playingPage.waitMessage).toHaveText(/wait/i);
      await expect(playingPage.guessText).toHaveText('Game XY');

      // Check for the GUESSED badge
      await expect(sidebar.getBadge(session.players[1].username, 'guessed')).toBeVisible();
      await expect(sidebar.getBadge(session.players[1].username, 'guessed')).toHaveText('GUESSED');
    });

    test('should switch to next state once all players have submitted a guess', async ({ playingPage, session }) => {
      // Other players submit guesses
      for (const index of [2, 4, 3]) {
        await session.api.submitGuessAs(session.players[index].id, 'Some Game');
      }

      // Submit own guess
      await playingPage.guessInput.fill('Game XY');
      await playingPage.submitBtn.click();

      // Verify UI state change
      await expect(playingPage.resultsUI).toBeVisible();
      await expect(playingPage.gameArena).toBeHidden();
    });

    test('should display obfuscated hint when using obfuscation joker', async ({ playingPage }) => {
      // Activate joker
      await playingPage.jokerObfuscationBtn.click();

      // Verify UI change
      await expect(playingPage.jokerObfuscationBtn).toBeDisabled();
      await expect(playingPage.hintContainer).toBeVisible();
      const validChars = /^[a-zA-Z0-9_\s\-!:'?]+$/;
      const text = await playingPage.hintContainer.textContent();
      expect(text).toMatch(validChars);
    });

    test('should display trivia hint when using trivia joker', async ({ playingPage }) => {
      // Activate joker
      await playingPage.jokerTriviaBtn.click();

      // Verify UI change
      await expect(playingPage.tagsContainer).toBeVisible();
      await expect(playingPage.tagBadges).toHaveCount(2);

      // Verify platform tag
      await expect(playingPage.getTagBadge('platform')).toContainText('Platform A');

      // Verify release tag
      await expect(playingPage.getTagBadge('release')).toContainText('2026');
    });

    test('should display 4 multiple choice buttons when using mc joker', async ({ playingPage }) => {
      // Activate joker
      await playingPage.jokerMcBtn.click();

      // Verify UI state
      await expect(playingPage.jokerMcBtn).toBeDisabled();
      await expect(playingPage.choiceButtons).toHaveCount(4);

      // Verify uniqueness (none of the buttons should have the same text)
      const texts = await playingPage.choiceButtons.allInnerTexts();
      const uniqueTexts = new Set(texts);
      expect(uniqueTexts.size).toBe(4);

      // Test Interaction: Click the first choice
      await playingPage.choiceButtons.first().click();

      // Verify guess successfully submitted
      await expect(playingPage.guessInput).toBeHidden();
      await expect(playingPage.waitMessage).toBeVisible();
      await expect(playingPage.waitMessage).toHaveText(/wait/i);
    });

    test('should display player answer hint when using spy joker', async ({ playingPage, session }) => {
      await playingPage.jokerSpyBtn.click();
      await expect(playingPage.spyOverlay).toBeVisible();

      await expect(playingPage.spyEmptyMsg).toBeVisible();
      await expect(playingPage.spyEmptyMsg).toHaveText(/no player has submitted/i);

      // Other players submit guesses
      for (const index of [2, 4, 3]) {
        await session.api.submitGuessAs(session.players[index].id, 'Game A');
      }

      // Verify order of MockPlayers in list
      await expect(playingPage.spyActionButtons).toHaveText([
        session.players[2].username,
        session.players[4].username,
        session.players[3].username,
      ]);

      // Select target
      await playingPage.getSpyPlayerButton(session.players[2].username).click();

      // Verify and use result
      await expect(playingPage.stolenResultBtn).toBeVisible();
      await expect(playingPage.stolenResultBtn).toHaveText('Game A');
      await playingPage.stolenResultBtn.click();

      // Verify UI change
      await expect(playingPage.waitMessage).toBeVisible();
      await expect(playingPage.waitMessage).toHaveText(/wait/i);
    });

    test('should display activation note when using shield joker', async ({ playingPage }) => {
      // Activate joker
      await playingPage.jokerShieldBtn.click();

      // Verify UI change
      await expect(playingPage.hintContainer).toBeVisible();
      await expect(playingPage.hintContainer).toContainText(/shield activated/i);
    });

    test('should be able to activate shield joker after submitting a guess', async ({ playingPage }) => {
      // Submit a guess
      await playingPage.guessInput.fill('Game XY');
      await playingPage.submitBtn.click();

      // Verify all joker buttons except shield joker being disabled
      await expect(playingPage.jokerObfuscationBtn).toBeDisabled();
      await expect(playingPage.jokerTriviaBtn).toBeDisabled();
      await expect(playingPage.jokerMcBtn).toBeDisabled();
      await expect(playingPage.jokerSpyBtn).toBeDisabled();
      await expect(playingPage.jokerShieldBtn).toBeEnabled();

      // Activate joker
      await playingPage.jokerShieldBtn.click();

      // Verify UI change
      await expect(playingPage.hintContainer).toBeVisible();
      await expect(playingPage.hintContainer).toContainText(/shield activated/i);
    });

    test('should be able to use multiple jokers per round if activated', async ({ playingPage, session, page }) => {
      await session.api.patchSettings({
        jokerRule: {
          scheme: JokerUsageScheme.CLASSIC,
          usesPerRound: JokerUsageLimitation.MULTIPLE,
        },
      });
      await page.reload();
      await playingPage.waitForLoaded();

      await playingPage.jokerTriviaBtn.click();
      await expect(playingPage.jokerMcBtn).toBeEnabled();

      await playingPage.jokerMcBtn.click();
      await expect(playingPage.jokerMcBtn).toBeDisabled();
      await expect(playingPage.choiceButtons).toHaveCount(4);
    });

    test('should correctly use budget points if using budget joker scheme', async ({ playingPage, session, page }) => {
      await session.api.patchSettings({
        jokerRule: {
          scheme: JokerUsageScheme.BUDGET,
          usesPerRound: JokerUsageLimitation.MULTIPLE,
          budget: 6,
        },
      });
      await page.reload();
      await playingPage.waitForLoaded();

      const triviaCostBadge = playingPage.getJokerCostBadge(Joker.TRIVIA);

      await expect(playingPage.jokerBudgetText).toContainText('6');
      await expect(triviaCostBadge).toHaveText('1');
      await playingPage.jokerTriviaBtn.click();
      await expect(triviaCostBadge).toHaveText('2');
      await expect(playingPage.jokerTriviaBtn).toBeDisabled();
      await expect(playingPage.jokerBudgetText).toContainText('5');
    });

    test('should not have any automatically detectable accessibility issues', async ({
      playingPage,
      page,
    }, testInfo) => {
      await playingPage.waitForLoaded();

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
});
