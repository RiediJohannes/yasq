/**
 * Data containers used exclusively to encapsulate data sent between server and client.
 * In contrast to the definitions in `shared/types.ts`, these types may differ from the data representation used
 * for the domain models on the server.
 */

import type { AchievementBonusRule, Joker } from './constants.js';
import type {
  GlimpseHint,
  MultipleChoiceHint,
  ObfuscationHint,
  PointsBonus,
  SpyHint,
  Tag,
  TimeBonusSummary,
  TrackInfo,
  TriviaHint,
} from './types.js';

/**
 * Result of a fallible network call. Contains either an object of the specified type `T` if `ok` is `true` or
 * a descriptive error message if `ok` is `false`.
 */
export type Fallible<T extends object> = ({ ok: true } & T) | { ok: false; error: string };

export interface RoundResultDto {
  userId: string;
  round: number;
  guess?: string | undefined;
  time: number | null;
  points: number;
  scoreValue: number;
  isFirst: boolean;
  awardedBonuses: PointsBonus[];
}

export interface RoundSummaryDto {
  round: number;
  timeBonusSummary: TimeBonusSummary | null;
}

export interface RoundDataDto {
  round: number;
  result: RoundResultDto[];
  summary: RoundSummaryDto | null;
  correctPlayers: string[];
  lostStreaks: Record<string, number>;
  correctAnswer: string | undefined;
  trackTitle: string | undefined;
  tags: Tag[];
  gameCover: string | undefined;
}

export interface UserRoundResultDto extends RoundResultDto {
  userId: string;
}

export interface RoundStatsDto {
  roundResults: UserRoundResultDto[];
  trackInfo: TrackInfo;
  timeBonusSum: number;
}

export interface LeaderboardEntryDto {
  userId: string;
  totalScore: number;
  roundHistory: RoundResultDto[];
  achievementBonuses: Map<string, number>;
}

export interface GameStatsDto {
  startTime: number;
  endTime: number;
  bestScoringRound: RoundStatsDto | null;
  leastScoringRound: RoundStatsDto | null;
}

export interface AchievementStateDto {
  rule: AchievementRuleDto;
  userIds: string[];
  value: number | null;
  extraData?: any;
}

export type AchievementRuleDto = AchievementBonusRule;

export interface FinalResultsResponse {
  leaderboard: LeaderboardEntryDto[];
  gameStats: GameStatsDto;
  achievementBonuses: Record<string, AchievementStateDto>;
  music: {
    loopUrl?: string | null | undefined;
    jingleUrl?: string | null | undefined;
  };
  canExport: boolean;
}

export type JokerHintDto =
  | { type: Joker.OBFUSCATION; data: ObfuscationHint }
  | { type: Joker.TRIVIA; data: TriviaHint }
  | { type: Joker.MULTIPLE_CHOICE; data: MultipleChoiceHint }
  | { type: Joker.SPY; data: SpyHint }
  | { type: Joker.GLIMPSE; data: GlimpseHint }
  | { type: Joker.SHIELD; data: boolean };

export interface JokerBudgetStatusDto {
  remaining: number;
  costs: Partial<Record<Joker, number>>;
}

export interface AvailableJokersDto {
  available: Joker[];
  used: Joker[];
  budget: JokerBudgetStatusDto | null;
}
