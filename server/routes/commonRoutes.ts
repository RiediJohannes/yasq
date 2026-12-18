import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import type { JokerHintDto, Participant, RoundResultDto, TimeBonusSummary, Track } from '@yasq/shared';
import {
  APP_SOUNDS_DIR,
  deserializeError,
  GamePhase,
  INSTANCE_PATH,
  Joker,
  LogLevel,
  MAX_GUESS_LENGTH,
  STATIC_FILES_DIR,
  TEMP_FILES_DIR,
  TimeBonus,
} from '@yasq/shared';

import { getAppSettings } from '../src/config/settings.js';
import type { GameInstance } from '../src/models/gameInstance.js';
import { generateResultsImage, isPlaywrightExecutableInstalled } from '../src/ssr/exportResults.js';
import { exchangeCodeForToken } from '../src/utils/discord.js';
import { userDataCache } from '../src/utils/helper.js';
import type { LogContext } from '../src/utils/logger.js';
import { LogCategory, logger } from '../src/utils/logger.js';
import { generateSampleTimeBonusSummary, SAMPLE_PARTICIPANTS } from '../src/utils/samples.js';
import { ApiError } from './errors.js';
import { authenticateUser, createFetchGameMiddleware, defineSchema, validateRequest } from './middleware.js';
import type { RouteBuilder } from './routeBuilder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const attachCommonRoutes = (
  routeBuilder: RouteBuilder,
  instances: Record<string, GameInstance>,
  getTracks: () => Track[]
): RouteBuilder => {
  const fetchGame = createFetchGameMiddleware(instances);

  // Endpoints scoped to a specific instance, where the targeted {@link GameInstance} is auto-fetched and stored in {@link GameLocals}.
  const instanceRoutes = routeBuilder.scope(`/${INSTANCE_PATH}`).extract(fetchGame);
  // Endpoints to a specific instance that automatically authenticate the user and store the result in {@link AuthLocals}.
  const postAuthInstanceRoutes = instanceRoutes.extract(authenticateUser);

  const requestAuthTokenBodySchema = defineSchema({
    code: z.string().trim().nonempty(),
  });

  routeBuilder.post('/auth/token', async (req, res) => {
    const { code } = validateRequest(req, requestAuthTokenBodySchema);

    try {
      const accessToken = await exchangeCodeForToken(code);
      res.send({ accessToken });
    } catch (err: unknown) {
      logger.error('OAuth2 token exchange failed', LogCategory.AUTH, null, err as Error);
      throw new ApiError(500, 'Authentication failed', req);
    }
  });

  const serializedErrorSchema = z.object({
    name: z.string().trim().nonempty(),
    message: z.string().trim().nonempty(),
    stack: z.string().optional(),
  });

  const logSchema = defineSchema({
    level: z.enum(LogLevel, {
      error: issue => `Unknown log level ${issue.input}`,
    }),
    message: z.string().trim().nonempty(),
    instanceId: z.string().nonempty().optional(),
    userId: z.string().nonempty().optional(),
    error: z.union([z.string(), serializedErrorSchema]).optional(),
  });

  routeBuilder.post('/log', (req, res) => {
    const { level, message, instanceId, userId, error } = validateRequest(req, logSchema);

    const logContext: LogContext = {
      instanceId,
      clientUserId: userId,
      error: deserializeError(error),
    };

    logger.log(level, message, LogCategory.CLIENT, logContext);

    res.sendStatus(200);
  });

  const setReadyBodySchema = defineSchema({
    ready: z.boolean(),
  });

  postAuthInstanceRoutes.patch('/ready', async (req, res) => {
    const { ready: isReady } = validateRequest(req, setReadyBodySchema);
    const { userId, game } = res.locals;

    if (isReady) {
      game.readyPlayers.add(userId);
    } else {
      game.readyPlayers.delete(userId);
    }

    game.notifyUpdate();

    res.send({
      readyPlayers: [...game.readyPlayers],
    });
  });

  const setRoundReadyParamsSchema = defineSchema({
    roundNumber: z.coerce.number().int().positive(),
  });

  const setRoundReadyBodySchema = defineSchema({
    ready: z.boolean(),
    setupDuration: z.number(),
  });

  postAuthInstanceRoutes.patch('/round/:roundNumber/ready', async (req, res) => {
    const {
      roundNumber,
      ready: isReady,
      setupDuration,
    } = validateRequest(req, {
      params: setRoundReadyParamsSchema,
      body: setRoundReadyBodySchema,
    });

    const { userId, game } = res.locals;

    // Check if current game state conflicts with the request
    if (roundNumber !== game.state.round) {
      throw new ApiError(409, `Round ${roundNumber} is not active. Current round: ${game.state.round}`, req);
    }
    if (game.state.phase !== GamePhase.PLAYING || !game.trackInfo) {
      throw new ApiError(409, 'Game does not accept ready-to-play signals yet. No track selected', req);
    }

    const { pendingClientsNumber } = game.updateClientReadyStatus(userId, isReady, setupDuration);

    // Status 202 => Request accepted but not yet acted upon
    const status = pendingClientsNumber > 0 ? 202 : 200;
    res.sendStatus(status);
  });

  postAuthInstanceRoutes.get('/current-track', async (_req, res) => {
    const { userId, game } = res.locals;

    if (game?.state.phase === GamePhase.PLAYING) {
      const trackInfo = game.trackInfo;

      const response: any = {
        url: trackInfo?.url,
      };

      // Host exclusive information
      if (game.isHost(userId)) {
        response.correctAnswer = trackInfo?.track.game;
        response.trackTitle = trackInfo?.track.title;
        response.tags = trackInfo?.track.tags || [];
        response.gameCover = trackInfo?.gameCoverUrl;
      }

      return res.send(response);
    }

    res.send({ url: null });
  });

  postAuthInstanceRoutes.get('/available-jokers', async (_req, res) => {
    const { userId, game } = res.locals;

    // Filter out the ones the user has already used
    const available = [...game.settings.enabledJokers].filter(joker => game.canUseJoker(userId, joker));

    res.send({
      available,
      used: Object.keys(game.usedJokers[userId] || []) as Joker[],
      budget: game.getJokerBudgetStatus(userId),
    });
  });

  const useJokerBodySchema = defineSchema({
    type: z.enum(Joker),
    targetId: z.string().trim().nonempty().optional(),
  });

  postAuthInstanceRoutes.patch('/jokers', async (req, res) => {
    const { type, targetId } = validateRequest(req, useJokerBodySchema);
    const { userId, game } = res.locals;

    if (!game.settings.enabledJokers.has(type)) {
      throw new ApiError(403, 'Joker not enabled for this game', req);
    }

    if (!game.canUseJoker(userId, type)) {
      throw new ApiError(410, 'Joker already used', req);
    }

    let response: JokerHintDto;
    switch (type) {
      case Joker.OBFUSCATION: {
        response = {
          type,
          data: game.getObfuscationHint(),
        };
        break;
      }
      case Joker.TRIVIA: {
        response = {
          type,
          data: game.getTriviaHint(),
        };
        break;
      }
      case Joker.MULTIPLE_CHOICE: {
        response = {
          type,
          data: game.getMultipleChoiceHint(getTracks()),
        };
        break;
      }
      case Joker.SPY: {
        if (!targetId) {
          throw new ApiError(400, 'Spy joker requires additional property: targetId', req);
        }

        const spyHint = game.getSpyHint(targetId);
        if (spyHint === null) {
          throw new ApiError(202, "Target hasn't submitted yet.\nJoker not consumed.", req);
        }
        response = {
          type,
          data: spyHint,
        };
        break;
      }
      case Joker.GLIMPSE: {
        const glimpseHint = await game.getGlimpseHint();
        if (glimpseHint === null) {
          throw new ApiError(500, 'Failed to generate blurred image.\nJoker not consumed.', req);
        }
        response = {
          type,
          data: glimpseHint,
        };
        break;
      }
      case Joker.SHIELD: {
        response = {
          type,
          data: true,
        };
        break;
      }
      default:
        throw new ApiError(400, `Invalid joker type: ${type}`, req);
    }

    game.markJokerUsed(userId, type);
    logger.debug(`Player ${userId} has used Joker ${type}`, LogCategory.GAME, game.instanceId);

    game.notifyUpdate();

    res.send(response);
  });

  const sendGuessBodySchema = defineSchema({
    guess: z.string().max(MAX_GUESS_LENGTH, 'Guess must be between 1 and 100 characters'),
  });

  postAuthInstanceRoutes.post('/guesses', async (req, res) => {
    const { guess } = validateRequest(req, sendGuessBodySchema);
    const { userId, game } = res.locals;

    if (!game.registeredUsers.has(userId)) {
      throw new ApiError(403, `User ${userId} is not registered with this instance.`, req);
    }

    const { current, total } = game.submitGuess(userId, guess);
    logger.debug(
      `Guess submitted by player ${userId}; ${current}/${total} players have guessed`,
      LogCategory.GAME,
      game.instanceId
    );

    if (game.state.phase === GamePhase.HOST_REVIEW) {
      logger.debug(`Game moved to state: ${game.state.phase}`, LogCategory.GAME, game.instanceId);
    }

    game.notifyUpdate();

    res.send({ status: 'submitted' });
  });

  instanceRoutes.get('/round-results', async (req, res) => {
    const userId = (req.query.user_id || req.query.userId) as string;
    const { game } = res.locals;

    if (game?.state.phase !== GamePhase.ROUND_RESULTS) {
      throw new ApiError(409, 'Results not ready yet.', req);
    }

    // Get the result for the current round of the requested user
    const roundResult = game.leaderboard.getRoundResults(game.state.round, game.isHost(userId) ? undefined : userId);
    const roundSummary = game.leaderboard.getRoundSummary(game.state.round);

    const correctPlayers = game.leaderboard
      .getAll()
      .map(playerEntry => {
        const currentRoundResult = playerEntry.roundHistory.findLast(r => r.round === game.state.round);
        return {
          userId: playerEntry.userId,
          scoreValue: currentRoundResult?.scoreValue,
          time: currentRoundResult?.time ?? Infinity,
        };
      })
      .filter(player => player.scoreValue === 1)
      .sort((p1, p2) => p1.time - p2.time)
      .map(player => player.userId);

    res.send({
      round: game.state.round,
      result: roundResult satisfies RoundResultDto[],
      summary: roundSummary,
      correctAnswer: game.trackInfo?.track.game,
      trackTitle: game.trackInfo?.track.title,
      tags: game.trackInfo?.track.tags || [],
      gameCover: game.trackInfo?.gameCoverUrl,
      correctPlayers,
      lostStreaks: game.currentRoundLostStreaks,
    });
  });

  instanceRoutes.get('/final-results', async (req, res) => {
    const { game } = res.locals;

    if (game?.state.phase !== GamePhase.FINAL_RESULTS) {
      throw new ApiError(409, 'Game has not finished yet.', req);
    }

    // Download a screenshot of the final results instead of displaying them in the view
    const isDownload = req.headers['content-disposition'] === 'attachment' || req.query.download !== undefined;

    if (isDownload) {
      const filePath = path.join(__dirname, '..', STATIC_FILES_DIR, TEMP_FILES_DIR, `${game.instanceId}/results.png`);
      if (!fs.existsSync(filePath)) {
        await generateResultsImage(
          game.instanceId,
          game.temporaryDirectory(true),
          game.leaderboard,
          userDataCache,
          game.gameStats,
          game.achievementBonusManager
        );
      }

      return res.download(filePath, 'yasq-results.png', err => {
        if (err) {
          logger.error('Error transferring file to client', LogCategory.GAME, game.instanceId, err);
          if (!res.headersSent) {
            throw new ApiError(500, 'Failed to download file.', req);
          }
        }
      });
    }

    const soundSettings = getAppSettings().sounds;

    res.send({
      leaderboard: game.leaderboard.getAll() || [],
      gameStats: game.gameStats || {},
      achievementBonuses: Object.fromEntries(game.achievementBonusManager.achievements || []),
      music: {
        // Preserve distinction: null = deliberately no music, undefined = sound file property was not set by the user
        loopUrl: soundSettings.finalResultsLoop
          ? `/${APP_SOUNDS_DIR}/${soundSettings.finalResultsLoop}`
          : soundSettings.finalResultsLoop,
        jingleUrl: soundSettings.finalResultsJingle
          ? `/${APP_SOUNDS_DIR}/${soundSettings.finalResultsJingle}`
          : soundSettings.finalResultsJingle,
      },
      canExport: isPlaywrightExecutableInstalled(),
    });
  });

  const getTimeBonusSampleParamsSchema = defineSchema({
    timeBonusType: z.enum(TimeBonus),
  });

  routeBuilder.get('/samples/time-bonus/:timeBonusType/summary', async (req, res) => {
    const { timeBonusType: bonusType } = validateRequest(req, { params: getTimeBonusSampleParamsSchema });

    const participants: Participant[] = SAMPLE_PARTICIPANTS;
    const timeBonusSummary: TimeBonusSummary = generateSampleTimeBonusSummary(bonusType);

    res.send({
      participants,
      timeBonusSummary,
    });
  });

  return routeBuilder;
};
