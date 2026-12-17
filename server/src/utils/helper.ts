import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { APIChannel, APITextChannel } from 'discord-api-types/v10';
import { ChannelType } from 'discord-api-types/v10';
import type { Request } from 'express';
import type { Server } from 'socket.io';

import type { GameStatus, Participant } from '@yasq/shared';
import {
  GameEvent,
  getDisplayName,
  SAMPLE_DATA_DIR,
  STATIC_FILES_DIR,
  TEMP_FILES_DIR,
  UI_UPDATES_DELAY_IN_E2E,
} from '@yasq/shared';

import type { GameInstance } from '../models/gameInstance.js';
import { getDiscordUser } from './discord.js';
import { LogCategory, logger } from './logger.js';

const tokenCache = new Map<string, { userId: string; expires: number }>();
const TTL = 10 * 60 * 1000; // Cache for 10 minutes

export const userDataCache = new Map<string, Participant>();

let serverRootDir: string | null = null;

export function setServerRootDir(directoryPath: string): void {
  serverRootDir = directoryPath;
}

export async function validateToken(token: string): Promise<string | null> {
  const now = Date.now();

  // 1. Check Cache First
  const cached = tokenCache.get(token);
  if (cached && cached.expires > now) {
    return cached.userId;
  }

  // 2. Actual Discord Call
  try {
    const discordUser = (await getDiscordUser(token)) as Participant;
    if (!discordUser.id) return null;

    const userId = discordUser.id;
    const profile: Participant = {
      id: userId,
      username: discordUser.username,
      ...(discordUser.nickname && { nickname: discordUser.nickname }),
      ...(discordUser.global_name && { global_name: discordUser.global_name }),
      ...(discordUser.avatar && { avatar: discordUser.avatar }),
    };

    // Update Cache
    tokenCache.set(token, { userId, expires: now + TTL });
    userDataCache.set(userId, profile);
    return userId;
  } catch (err) {
    logger.error('Discord Auth Error:', LogCategory.DISCORD, null, err as Error);
    return null;
  }
}

export function invalidateToken(token: string): boolean {
  return tokenCache.delete(token);
}

export function getCachedDisplayName(userId: string): string {
  const participant = userDataCache.get(userId);
  return participant ? getDisplayName(participant) : 'Unknown';
}

export function hash(str: string): number {
  let h: number = 0;
  for (let i = 0; i < str.length; i++) {
    h = 13 * h + 7 * str.charCodeAt(i);
    h &= 0xffffffff; // only keep lower 32 bits
  }
  return h & 0xffffffff;
}

export const stringify = (value: unknown, indentation: number = 0): string => {
  try {
    return (JSON.stringify(value, null, indentation) as string | undefined) ?? 'undefined';
  } catch {
    return String(value);
  }
};

export function getGameStatus(game: GameInstance) {
  return {
    state: game.state,
    hostId: game.hostId,
    readyPlayers: [...game.readyPlayers],
    guessedPlayers: [...game.guessedPlayers],
    lastWinnerId: game.lastWinnerId,
    streaks: game.streaks,
    lostStreaks: game.currentRoundLostStreaks,
    achievementBonusRules: [...game.achievementBonusManager.achievements.values()].map(({ rule }) => rule),
    settings: {
      ...game.settings,
      enabledJokers: [...game.settings.enabledJokers],
    },
  } satisfies GameStatus;
}

export function broadcastGameStatus(server: Server, game: GameInstance): void {
  const emitUpdate = (): void => {
    server.to(game.instanceId).emit(GameEvent.GAME_STATE_UPDATED, getGameStatus(game));
  };

  if (process.env.UI_TEST_MODE === 'true') {
    // Artificial delay so the UI tests can safely check for transient UI states
    setTimeout(emitUpdate, UI_UPDATES_DELAY_IN_E2E);
  } else {
    // Instantaneous updates during production and local mock debugging
    emitUpdate();
  }
}

export function setupTempDir(projectRootDir: string): string {
  const tempDir = path.join(projectRootDir, STATIC_FILES_DIR, TEMP_FILES_DIR);

  if (fs.existsSync(tempDir)) {
    // Clear any stale data inside the temp directory
    for (const entry of fs.readdirSync(tempDir)) {
      fs.rmSync(path.join(tempDir, entry), { recursive: true, force: true });
    }
  } else {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  return tempDir;
}

export function filterDiscordTextChannels(channels: APIChannel[]) {
  // Create a map of all categories
  const categoryMap = new Map();
  channels.filter(c => c.type === ChannelType.GuildCategory).forEach(c => categoryMap.set(c.id, c.name));

  // Filter text channels and inject the category name
  return channels
    .filter((c: APIChannel) => c.type === ChannelType.GuildText)
    .map((c: APITextChannel) => ({
      id: c.id,
      name: c.name,
      category: c.parent_id ? categoryMap.get(c.parent_id) : '',
    }))
    .sort((a, b) => {
      // Compare categories first
      const categoryCompare = a.category.localeCompare(b.category);
      if (categoryCompare !== 0) return categoryCompare;

      // If categories are the same, compare channel names
      return a.name.localeCompare(b.name);
    });
}

export function isMockMode(): boolean {
  return process.env.VITE_MOCK_MODE === 'true';
}

export function getDataSourceDir(): string {
  return (process.env.DATA_SOURCE || SAMPLE_DATA_DIR).trim();
}

export function getFilePath(fileName: string): string {
  if (!serverRootDir) throw new Error('FATAL: Server root directory has not been set!');

  return isMockMode()
    ? path.join(serverRootDir, '..', 'mock_data', fileName)
    : path.join(serverRootDir, STATIC_FILES_DIR, getDataSourceDir(), fileName);
}

export function getAudioDuration(filePath: string): string {
  try {
    // Uses ffprobe to get the duration in seconds
    const output = execSync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`,
      { encoding: 'utf8' }
    );
    const totalSeconds = parseFloat(output.trim());
    if (Number.isNaN(totalSeconds)) return 'Unknown';

    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  } catch {
    return 'Unknown';
  }
}

export const hasQueryParams = (request: Request): boolean => Object.keys(request.query).length > 0;
export const hasPathParams = (request: Request): boolean => Object.keys(request.params).length > 0;
