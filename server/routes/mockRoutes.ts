import { z } from 'zod';

import { INSTANCE_PATH, TEST_PREFIX } from '@yasq/shared';

import { AchievementBonusManager } from '../src/models/achievementBonus.js';
import { GameInstance } from '../src/models/gameInstance.js';
import { Leaderboard } from '../src/models/leaderboard.js';
import { userDataCache } from '../src/utils/helper.js';
import { LogCategory, logger } from '../src/utils/logger.js';
import { ApiError } from './errors.js';
import { createFetchGameMiddleware, defineSchema, validateRequest } from './middleware.js';
import type { RouteBuilder } from './routeBuilder.js';

export const attachMockRoutes = (
  routeBuilder: RouteBuilder,
  instances: Record<string, GameInstance>,
  notifyGameSubscribers: (updatedGame: GameInstance) => void
): RouteBuilder => {
  const fetchGame = createFetchGameMiddleware(instances);

  const mockRoot = routeBuilder.scope(`/${TEST_PREFIX}`);
  const mockInstanceRoutes = mockRoot.scope(`/${INSTANCE_PATH}`).extract(fetchGame);

  const createInstanceParamsSchema = defineSchema({
    instanceId: z.string().trim().nonempty(),
  });

  mockRoot.post(`/${INSTANCE_PATH}`, (req, res) => {
    const { instanceId } = validateRequest(req, createInstanceParamsSchema);

    const createdGame = setMockState(req.body);
    createdGame.onUpdate = notifyGameSubscribers;
    instances[instanceId] = createdGame;

    createdGame.notifyUpdate();

    res.status(200).send({ message: 'Mock data loaded', instance: createdGame });
  });

  mockInstanceRoutes.patch('/', (req, res) => {
    const { game } = res.locals;

    if (!game) {
      throw new ApiError(404, 'Instance not found', req);
    }

    const updates = req.body;

    if (updates.state) {
      game.state = {
        ...game.state,
        ...updates.state,
      };
    }
    if (updates.hostId !== undefined) game.hostId = updates.hostId;
    if (updates.lastWinnerId !== undefined) game.lastWinnerId = updates.lastWinnerId;
    if (updates.registeredUsers) {
      game.registeredUsers = new Set(updates.registeredUsers.map((u: any) => (typeof u === 'string' ? u : u.id)));
    }
    if (updates.readyPlayers) {
      game.readyPlayers = new Set(updates.readyPlayers);
    }
    if (updates.trackHistory) {
      game.trackHistory = updates.trackHistory;
    }
    if (updates.settings) {
      game.settings = {
        ...game.settings,
        ...updates.settings,
        enabledJokers:
          updates.settings.enabledJokers !== undefined
            ? new Set(updates.settings.enabledJokers)
            : game.settings.enabledJokers,
      };
    }
    if (updates.trackInfo) {
      game.trackInfo = {
        url: updates.trackInfo.url,
        track: updates.trackInfo.track,
        gameCoverUrl: updates.trackInfo.gameCoverUrl,
      };
    }
    if (updates.guesses) {
      game.guesses = updates.guesses;
    }
    if (updates.leaderboard) {
      game.leaderboard = Leaderboard.fromJSON(updates.leaderboard);
    }
    if (updates.usedJokers) {
      game.usedJokers = updates.usedJokers;
    }
    if (updates.streaks) {
      game.streaks = updates.streaks;
    }
    if (updates.currentRoundLostStreaks) {
      game.currentRoundLostStreaks = updates.currentRoundLostStreaks;
    }

    game.notifyUpdate();

    res.status(200).send({ message: 'Instance updated', instance: game });
  });

  mockInstanceRoutes.delete('/', (_req, res) => {
    const { game } = res.locals;
    const instanceId = game.instanceId;

    if (instances[instanceId]) {
      game.dispose();
      delete instances[instanceId];
      logger.debug('Successfully deleted test instance', LogCategory.GENERAL, instanceId);

      return res.status(200).send({ message: `Instance ${instanceId} deleted` });
    }

    res.status(204).send();
  });

  return routeBuilder;
};

export function setMockState(stateData: any): GameInstance {
  const instanceId = stateData.instanceId || 'test-instance';
  const hostId = stateData.hostId || stateData.registeredUsers?.[0]?.id;

  const game = new GameInstance(instanceId, hostId);

  if (stateData.state) {
    stateData.state = {
      ...game.state,
      ...stateData.state,
    };
  }

  const { settings: settingsOverride, ...rest } = stateData;
  Object.assign(game, rest);

  // Treat settings separate to ensure enabled jokers are a Set
  if (settingsOverride) {
    game.settings = {
      ...game.settings,
      ...settingsOverride,
      enabledJokers: settingsOverride.enabledJokers
        ? new Set(settingsOverride.enabledJokers)
        : game.settings.enabledJokers,
    };
  }

  // Assign complex fields and Sets
  if (stateData.registeredUsers) {
    const registeredUserIds = stateData.registeredUsers.map((u: any) => (typeof u === 'string' ? u : u.id));
    game.registeredUsers = new Set(registeredUserIds);
  }

  if (stateData.readyPlayers) {
    game.readyPlayers = new Set(stateData.readyPlayers);
  }

  if (stateData.leaderboard) {
    game.leaderboard = Leaderboard.fromJSON(stateData.leaderboard);
  }

  if (stateData.achievements) {
    game.achievementBonusManager = AchievementBonusManager.fromJSON(stateData.achievements);
  }

  if (stateData.userData) {
    userDataCache.clear();
    for (const user of stateData.userData) {
      userDataCache.set(user.id, user);
    }
  }

  return game;
}
