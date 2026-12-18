import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as PreactCompat from 'preact/compat';
import { renderToString } from 'preact-render-to-string';

import type { Participant } from '@yasq/shared';

import type { AchievementBonusManager } from '../models/achievementBonus.js';
import type { GameStats } from '../models/gameStats.js';
import type { Leaderboard } from '../models/leaderboard.js';
import { enrichParticipantsWithGuildNicknames } from '../utils/discord.js';
import { LogCategory, logger } from '../utils/logger.js';

globalThis.React = PreactCompat;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function isPlaywrightExecutableInstalled(): boolean {
  try {
    const executablePath = chromium.executablePath();
    return fs.existsSync(executablePath);
  } catch {
    return false;
  }
}

export async function generateResultsImage(
  instanceId: string,
  tempDir: string,
  leaderboardData: Leaderboard,
  userData: Map<string, Participant>,
  gameStats: GameStats,
  achievementBonusManager: AchievementBonusManager
): Promise<void> {
  const leaderboardModulePath: string = '../../../client/src/frontend/views/nested/Leaderboard.js';
  const gameStatsModulePath: string = '../../../client/src/frontend/views/nested/GameStatsSummary.js';
  const { Leaderboard } = await import(leaderboardModulePath);
  const { GameStatsSummary } = await import(gameStatsModulePath);

  if (!isPlaywrightExecutableInstalled()) {
    logger.warn(
      `Playwright Chromium executable not found. Skipping results image generation. Please run 'npx playwright install chromium'.`,
      LogCategory.GAME,
      instanceId
    );
    return;
  }

  const outputPath = path.join(tempDir, 'results.png');
  const cssFilePath = path.join(__dirname, '../../../client/src/style.css');
  const logoFilePath = path.join(__dirname, '../../../client/src/assets/logo.svg');
  let cssContent = '';
  try {
    cssContent = fs.readFileSync(cssFilePath, 'utf8');
  } catch (err: unknown) {
    logger.error('Could not load client-side stylesheet', LogCategory.GAME, instanceId, err as Error);
  }
  const logoData = fs.readFileSync(logoFilePath).toString('base64');
  cssContent = cssContent.replaceAll("url('/logo.svg')", `url('data:image/svg+xml;base64,${logoData}')`);

  const currentDateFormatted = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date());

  const entries = leaderboardData.getAll();
  const achievementsObj = achievementBonusManager?.achievements
    ? Object.fromEntries(achievementBonusManager.achievements)
    : {};

  const participantsList = Array.from(userData.values());
  try {
    await enrichParticipantsWithGuildNicknames(participantsList, instanceId);
  } catch (error: unknown) {
    logger.warn(
      'Failed to fetch guild user data. Make sure bot has required permissions. Continuing with global user names.',
      LogCategory.DISCORD,
      instanceId,
      error as Error
    );
  }

  // Render Preact components straight to HTML strings on the backend
  const leaderboardHtml = renderToString(
    <Leaderboard
      leaderboard={entries}
      achievements={achievementsObj}
      participants={participantsList}
    />
  );

  const gameStatsHtml = renderToString(
    <GameStatsSummary
      stats={gameStats}
      achievements={achievementsObj}
      participants={participantsList}
    />
  );

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <style>
          /* 1. Inject client stylesheet */
          ${cssContent}

          /* 2. Overwrite and flatten variables and animation nodes */
          :root {
            --card-width: 500px;
          }

          body {
            margin: 0;
            padding: 20px;
            display: flex;
            justify-content: center;
            align-items: center;
          }

          .final-leaderboard > .logo {
            width: 7em;
            height: 4.5em;
            -webkit-mask-size: 5.5em 3em;
            mask-size: 5.5em 3em;
          }

          /* Force CSS Grid properties out of transitioning state */
          .player-wrapper {
            grid-template-rows: unset !important;
            display: block !important;
            overflow: visible !important;
            margin-bottom: 12px !important;
            animation: none !important;
          }

          /* Force opacity transitions and hide the continuous moving winner shimmer line */
          .player-card {
            opacity: 1 !important;
            animation: none !important;
          }

          .player-card.winner::after {
            display: none !important;
            animation: none !important;
          }

          .round-bubble {
            transform: none !important;
            transition: none !important;
          }

          .shimmer-layer,
          .shimmer-layer::after {
            animation: none !important;
            display: none !important;
          }

          .stats-and-controls, .badge {
            opacity: 1 !important;
            animation: none !important;
          }
        </style>
      </head>
      <body>
        <div class="final-leaderboard centered">
          <h1 class="results-title">🏆 Final Results</h1>

          ${leaderboardHtml}

          <div class="stats-and-controls">
            ${gameStatsHtml}
          </div>

          <div
            class="logo"
            role="img"
            aria-label="YASQ logo"
          ></div>

          <p>${currentDateFormatted}</p>
        </div>
      </body>
    </html>
  `;

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 650, height: 400 },
      deviceScaleFactor: 2,
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    await page.setContent(htmlContent, { waitUntil: 'domcontentloaded' });

    const elementLocator = page.locator('.final-leaderboard');
    const imageBuffer = await elementLocator.screenshot({ type: 'png' });

    fs.writeFileSync(outputPath, imageBuffer);
    logger.debug(`Successfully stored image file to: ${outputPath}`, LogCategory.GAME, instanceId);
  } finally {
    await browser.close();
  }
}
