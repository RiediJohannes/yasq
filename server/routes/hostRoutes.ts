import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIChannel } from 'discord-api-types/v10';
import { z } from 'zod';

import type { Playlist, Track } from '@yasq/shared';
import {
  AchievementBonusMode,
  FirstBonusMultiplier,
  GamePhase,
  GameSettings,
  HOST_PREFIX,
  INSTANCE_PATH,
  INT32_MAX_VALUE,
  Joker,
  JokerUsageLimitation,
  JokerUsageScheme,
  RoundTimings,
  STATIC_FILES_DIR,
  StreakBonusMultiplier,
  TEMP_FILES_DIR,
  TimeBonus,
} from '@yasq/shared';

import { isAllowed } from '../src/config/permissions.js';
import { getConfiguredAchievementBonusRules } from '../src/models/achievementBonus.js';
import type { GameInstance } from '../src/models/gameInstance.js';
import { generateResultsImage } from '../src/ssr/exportResults.js';
import { getChannelsForGuild, postResultsToChannel } from '../src/utils/discord.js';
import { filterDiscordTextChannels, getCachedDisplayName, userDataCache } from '../src/utils/helper.js';
import { LogCategory, logger } from '../src/utils/logger.js';
import { ApiError } from './errors.js';
import { authenticateUser, createFetchGameMiddleware, defineSchema, isHost, validateRequest } from './middleware.js';
import type { RouteBuilder } from './routeBuilder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const attachHostRoutes = (
  routeBuilder: RouteBuilder,
  instances: Record<string, GameInstance>,
  getTracks: () => Track[],
  getPlaylists: () => Playlist[]
): RouteBuilder => {
  const fetchGame = createFetchGameMiddleware(instances);

  // Endpoints scoped to a specific instance, where the targeted {@link GameInstance} is auto-fetched and stored in {@link GameLocals},
  // the user is authenticated (result stored in {@link AuthLocals}) and their identity is verified as the host of the targeted game.
  const hostRoutes = routeBuilder
    .scope(`/${HOST_PREFIX}/${INSTANCE_PATH}`)
    .extract(authenticateUser)
    .extract(fetchGame)
    .guard(isHost);

  hostRoutes.get('/tracks', async (_req, res) => {
    const { userId, game } = res.locals;

    if (getTracks().length === game.trackHistory.length) {
      game.trackHistory = []; // Reset history if all tracks have been played
    }

    const tracks = getTracks()
      .filter((t: Track) => isAllowed(userId, t.audio))
      .map((t: Track, index: number) => ({
        id: index,
        game: t.game,
        title: t.title,
        audio: t.audio,
        cover: t.cover,
        played: game.trackHistory.includes(t.audio),
        tags: t.tags,
      }));

    res.json({
      tracks,
      playlists: getPlaylists(),
    });
  });

  hostRoutes.put('/transfer', async (req, res) => {
    const { game } = res.locals;

    const transferHostBodySchema = defineSchema({
      newHostId: z.literal([...game.registeredUsers], 'New host must be a registered user'),
    });
    const { newHostId } = validateRequest(req, transferHostBodySchema);

    game.hostId = newHostId;
    game.readyPlayers.delete(newHostId); // New host is not required to be ready

    const hostName = getCachedDisplayName(newHostId);
    logger.debug(`Host changed to user '${hostName}' (${newHostId})`, LogCategory.GAME, game.instanceId);

    game.notifyUpdate();

    res.send({ status: 'success' });
  });

  const maxAllowedGuessTime: number = Math.floor(INT32_MAX_VALUE / 1000) - RoundTimings.COUNTDOWN_DURATION;

  const setupGameBodySchema = defineSchema({
    settings: z.looseObject({
      rounds: z.number().int().positive(),
      maxGuessTime: z
        .number()
        .int()
        .min(1, 'Guess time must be at least 1 second')
        .max(maxAllowedGuessTime, `Guess time must not exceed ${maxAllowedGuessTime} seconds`),
      enabledJokers: z.array(z.enum(Joker)),
      jokerRule: z.discriminatedUnion('scheme', [
        z.object({
          scheme: z.literal(JokerUsageScheme.CLASSIC),
          usesPerRound: z.enum(JokerUsageLimitation),
        }),
        z.object({
          scheme: z.literal(JokerUsageScheme.BUDGET),
          usesPerRound: z.enum(JokerUsageLimitation),
          budget: z.number().int().nonnegative(),
        }),
      ]),
      firstBonusMultiplier: z.enum(FirstBonusMultiplier),
      timeBonus: z.enum(TimeBonus).nullable(),
      streakBonusMultiplier: z.enum(StreakBonusMultiplier),
      achievementBonuses: z
        .discriminatedUnion('mode', [
          z.object({
            mode: z.literal(AchievementBonusMode.MANUAL),
            enabledTypes: z
              .array(z.string())
              .refine(
                types => types.every(type => getConfiguredAchievementBonusRules().some(rule => rule.name === type)),
                { error: 'Achievement bonuses must use configured names.' }
              ),
          }),
          z.object({
            mode: z.literal(AchievementBonusMode.RANDOM),
            randomCount: z
              .number()
              .int()
              .positive()
              .lt(getConfiguredAchievementBonusRules().length, {
                error: `'randomCount' must be smaller than the total number of available achievement bonus types (${getConfiguredAchievementBonusRules().length})`,
              }),
          }),
        ])
        .nullable(),
    }),
  });

  hostRoutes.post('/setup', async (req, res) => {
    const { settings: validatedSettings } = validateRequest(req, setupGameBodySchema);
    const settings = GameSettings.withJokerArray(validatedSettings);
    const { game } = res.locals;

    game.setupGame(settings);
    logger.debug(
      `Game settings have been set: ${JSON.stringify(
        {
          ...game.settings,
          enabledJokers: [...game.settings.enabledJokers],
        },
        null,
        2
      )}`,
      LogCategory.GAME,
      game.instanceId
    );

    game.notifyUpdate();

    res.send({ status: GamePhase.LOBBY });
  });

  hostRoutes.post('/new', async (_req, res) => {
    const { game } = res.locals;

    game.restart();
    logger.debug(`Host has started new game #${game.state.game}`, LogCategory.GAME, game.instanceId);

    game.notifyUpdate();

    res.sendStatus(205); // 205 Reset Content (previous game is discarded)
  });

  hostRoutes.post('/start', async (_req, res) => {
    const { game } = res.locals;

    game.startGame();
    logger.info('Game started!', LogCategory.GAME, game.instanceId);

    game.notifyUpdate();

    res.send({ status: GamePhase.TRACK_SELECTION });
  });

  const playTrackBodySchema = defineSchema({
    fileName: z.string().trim().nonempty(),
  });

  hostRoutes.post('/tracks/play', async (req, res) => {
    const { fileName } = validateRequest(req, playTrackBodySchema);
    const { userId, game } = res.locals;

    if (!isAllowed(userId, fileName)) {
      logger.warn(
        `User '${getCachedDisplayName(userId)}' (${userId}) attempted to play restricted track: ${fileName}`,
        LogCategory.SECURITY,
        game.instanceId
      );
      throw new ApiError(403, 'You do not have permission to play this track.', req);
    }

    const track = getTracks().find((t: Track) => t.audio === fileName);

    if (!track) throw new ApiError(404, 'Track not found.', req);

    await game.selectNextTrack(track);
    logger.debug(`Selected ${fileName} as next track`, LogCategory.GAME, game.instanceId);

    game.notifyUpdate();

    res.send({
      status: GamePhase.PLAYING,
      track: game.trackInfo,
    });
  });

  hostRoutes.get('/guesses', async (_req, res) => {
    const { game } = res.locals;

    const currentRound = game.state.round;
    const roundGuesses = game.guesses[currentRound] || {};

    // Attach used jokers to guesses
    const guessesWithJokers = Object.fromEntries(
      Object.entries(roundGuesses).map(([userId, guess]) => {
        const userJokers = game.usedJokers[userId] || {};

        const jokersUsed = Object.entries(userJokers)
          .filter(([, uses]) => uses.includes(currentRound))
          .map(([joker]) => joker as Joker);

        return [userId, { ...guess, jokers: jokersUsed }];
      })
    );

    const timedOutPlayers = game.getTimedOutPlayers();
    if (timedOutPlayers.length > 0) {
      const timedOutPlayerNames = timedOutPlayers.map(userId => getCachedDisplayName(userId)).join(', ');
      logger.debug(
        `The following players have not submitted a guess in time: ${timedOutPlayerNames}`,
        LogCategory.GAME,
        game.instanceId
      );
    }

    res.send({
      round: game.state.round,
      answer: game.trackInfo?.track.game,
      trackTitle: game.trackInfo?.track.title,
      tags: game.trackInfo?.track.tags ?? [],
      gameCover: game.trackInfo?.gameCoverUrl,
      guesses: guessesWithJokers,
      timedOut: timedOutPlayers,
    });
  });

  const postRoundResultsBodySchema = defineSchema({
    corrections: z.record(z.string(), z.number()),
  });

  hostRoutes.post('/round-results', async (req, res) => {
    const { corrections } = validateRequest(req, postRoundResultsBodySchema);
    const { game } = res.locals;

    logger.debug(
      `Host submitted corrections: ${JSON.stringify(corrections, null, 2)}`,
      LogCategory.GAME,
      game.instanceId
    );
    game.submitResults(corrections);

    logger.debug(
      `Results calculated for round #${game.state.round}: ${JSON.stringify(game.leaderboard.getRoundOverview(game.state.round))}`,
      LogCategory.GAME,
      game.instanceId
    );

    game.notifyUpdate();

    res.send({ status: GamePhase.ROUND_RESULTS });
  });

  hostRoutes.post('/rounds/next', async (req, res) => {
    const { game } = res.locals;

    if (game.state.phase !== GamePhase.ROUND_RESULTS) {
      throw new ApiError(409, 'Can only start next round after round results have been shown', req);
    }

    const newState = game.advanceRound();

    if (newState.phase === GamePhase.FINAL_RESULTS) {
      logger.info('Game ended!', LogCategory.GAME, game.instanceId);
      void generateResultsImage(
        game.instanceId,
        game.temporaryDirectory(true),
        game.leaderboard,
        userDataCache,
        game.gameStats,
        game.achievementBonusManager
      );
      logger.debug(
        `Final leaderboard: ${JSON.stringify(game.leaderboard.getAll(), null, 2)}`,
        LogCategory.GAME,
        game.instanceId
      );
    }

    if (newState.phase === GamePhase.TRACK_SELECTION) {
      logger.debug('Game has advanced to next round!', LogCategory.GAME, game.instanceId);
    }

    game.notifyUpdate();

    res.send({ status: newState });
  });

  const exportResultsBodySchema = defineSchema({
    channelId: z.string().trim().nonempty(),
  });

  hostRoutes.post('/results/send', async (req, res) => {
    const { channelId } = validateRequest(req, exportResultsBodySchema);
    const { game } = res.locals;

    if (game.state.phase !== GamePhase.FINAL_RESULTS) {
      throw new ApiError(409, 'Game has not finished yet.', req);
    }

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

    const winnerMention = `<@${game.lastWinnerId}>`;
    const messageText = `🏁 **The YASQ Game Has Ended!**\n\nCongratulations ${winnerMention}, you are the winner! 🥳\n\nHere are the final results:`;

    try {
      await postResultsToChannel(channelId, messageText, filePath, game.instanceId);

      logger.debug(`Results successfully posted to Discord channel ${channelId}`, LogCategory.DISCORD, game.instanceId);

      return res.json({ success: true });
    } catch (error: unknown) {
      logger.error('Discord API rejected request', LogCategory.DISCORD, game.instanceId, error as Error);
      throw new ApiError(500, 'Internal system operation processing failure.', req);
    }
  });

  const getDiscordChannelsParamsSchema = defineSchema({
    guildId: z.string().trim().nonempty(),
  });

  hostRoutes.get('/guild/:guildId/channels', async (req, res) => {
    const { guildId } = validateRequest(req, { params: getDiscordChannelsParamsSchema });
    const { game } = res.locals;

    // Return empty list if bot token is not set
    if (!process.env.DISCORD_BOT_TOKEN) {
      logger.warn('DISCORD_BOT_TOKEN not set, returning empty list', LogCategory.DISCORD, game.instanceId);
      return res.json([]);
    }

    try {
      const channels = (await getChannelsForGuild(guildId)) as APIChannel[];
      const textChannels = filterDiscordTextChannels(channels);

      res.json(textChannels);
    } catch (err: unknown) {
      logger.error('Discord API rejected request', LogCategory.DISCORD, game.instanceId, err as Error);
      throw new ApiError(500, 'Could not fetch channels', req);
    }
  });

  return routeBuilder;
};
