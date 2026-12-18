export enum GamePhase {
  SETUP = 'SETUP',
  LOBBY = 'LOBBY',
  TRACK_SELECTION = 'TRACK_SELECTION',
  PLAYING = 'PLAYING',
  HOST_REVIEW = 'HOST_REVIEW',
  ROUND_RESULTS = 'ROUND_RESULTS',
  FINAL_RESULTS = 'FINAL_RESULTS',
}

export const IN_GAME_PHASES = new Set([
  GamePhase.TRACK_SELECTION,
  GamePhase.PLAYING,
  GamePhase.HOST_REVIEW,
  GamePhase.ROUND_RESULTS,
]);

export enum Joker {
  OBFUSCATION = 'OBFUSCATION',
  TRIVIA = 'TRIVIA',
  MULTIPLE_CHOICE = 'MULTIPLE_CHOICE',
  SPY = 'SPY',
  GLIMPSE = 'GLIMPSE',
  SHIELD = 'SHIELD',
}

export enum FirstBonusMultiplier {
  OFF = 0,
  SMALL = 0.1,
  MEDIUM = 0.2,
  LARGE = 0.3,
}

export enum TimeBonus {
  /**
   * **Steady decay:**
   * Multiplier decreases linearly over time starting from the first successful answer.
   */
  LINEAR = 'LINEAR',
  /**
   * **Sharp decay:**
   * Multiplier decreases exponentially over time starting from the first successful answer.
   */
  EXPONENTIAL = 'EXPONENTIAL',
  /**
   * **Logistic decay:**
   * Multiplier follows a logistic/sigmoid curve over time starting from the first successful answer.
   */
  LOGISTIC = 'LOGISTIC',
}

export enum StreakBonusMultiplier {
  OFF = 0,
  SMALL = 0.05,
  MEDIUM = 0.1,
  LARGE = 0.15,
}

export enum BonusType {
  TIME_BONUS = 'TIME_BONUS',
  FIRST_BONUS = 'FIRST_BONUS',
  STREAK_BONUS = 'STREAK_BONUS',
  STREAK_BREAKER = 'STREAK_BREAKER',
}

export enum AchievementBonusType {
  FASTEST_CORRECT_GUESS = 'Fastest Correct Guess',
  HIGHEST_STREAK = 'Highest Streak',
  SLOWEST_AVERAGE_GUESS_TIME = 'Slowest Average Guess Time',
  MOST_PARTIALLY_CORRECT_GUESSES = 'Most Partially Correct Guesses',
}

export enum AchievementBonusMode {
  MANUAL = 'manual',
  RANDOM = 'random',
}

export enum AchievementBonusMetric {
  GUESS_TIME = 'guessTime',
  SCORE = 'score',
  TIME_BONUS = 'timeBonus',
  STREAK = 'streak',
  JOKER_BUDGET = 'jokerBudget',
}

export enum AchievementBonusFilter {
  CORRECT = 'correct',
  PARTIALLY_CORRECT = 'partiallyCorrect',
  INCORRECT = 'incorrect',
  ANY = 'any',
}

export enum AchievementBonusAggregate {
  AVERAGE = 'average',
  SUM = 'sum',
  MIN = 'min',
  MAX = 'max',
  COUNT = 'count',
}

export enum AchievementBonusGoal {
  HIGHEST = 'highest',
  LOWEST = 'lowest',
}

export interface AchievementBonusRule {
  name: string;
  metric: AchievementBonusMetric;
  filter?: AchievementBonusFilter | undefined;
  aggregate?: AchievementBonusAggregate | undefined;
  goal: AchievementBonusGoal;
  reward?: number | undefined;
  description?: string | undefined;
}

export const DEFAULT_ACHIEVEMENT_BONUS_RULES: AchievementBonusRule[] = [
  {
    name: AchievementBonusType.HIGHEST_STREAK,
    metric: AchievementBonusMetric.STREAK,
    goal: AchievementBonusGoal.HIGHEST,
    reward: 100,
    description: 'Awarded to the player who built the highest continuous streak throughout the game.',
  },
  {
    name: AchievementBonusType.FASTEST_CORRECT_GUESS,
    metric: AchievementBonusMetric.GUESS_TIME,
    filter: AchievementBonusFilter.CORRECT,
    aggregate: AchievementBonusAggregate.MIN,
    goal: AchievementBonusGoal.LOWEST,
    reward: 100,
    description: 'Awarded to the player who submitted a fully correct guess in the shortest amount of time.',
  },
  {
    name: AchievementBonusType.MOST_PARTIALLY_CORRECT_GUESSES,
    metric: AchievementBonusMetric.SCORE,
    filter: AchievementBonusFilter.PARTIALLY_CORRECT,
    aggregate: AchievementBonusAggregate.COUNT,
    goal: AchievementBonusGoal.HIGHEST,
    reward: 100,
    description: 'Awarded to the player who achieved the highest number of partially correct guesses.',
  },
  {
    name: AchievementBonusType.SLOWEST_AVERAGE_GUESS_TIME,
    metric: AchievementBonusMetric.GUESS_TIME,
    filter: AchievementBonusFilter.ANY,
    aggregate: AchievementBonusAggregate.AVERAGE,
    goal: AchievementBonusGoal.HIGHEST,
    reward: 100,
    description: 'Awarded to the player with the slowest average guess time throughout the game.',
  },
];

export interface ManualAchievementBonuses {
  mode: AchievementBonusMode.MANUAL;
  enabledTypes: string[];
}

export interface RandomAchievementBonuses {
  mode: AchievementBonusMode.RANDOM;
  randomCount: number;
}

export type AchievementBonuses = ManualAchievementBonuses | RandomAchievementBonuses;

export enum JokerUsageScheme {
  CLASSIC = 'classic',
  BUDGET = 'budget',
}

export enum JokerUsageLimitation {
  SINGLE = 'single',
  MULTIPLE = 'multiple',
}

export interface JokerRuleClassic {
  scheme: JokerUsageScheme.CLASSIC;
  usesPerRound: JokerUsageLimitation;
}

export interface JokerRuleBudget {
  scheme: JokerUsageScheme.BUDGET;
  usesPerRound: JokerUsageLimitation;
  budget: number;
}

export type JokerRule = JokerRuleClassic | JokerRuleBudget;

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
}

export const MAX_VOLUME: number = 0.25;
export const DEFAULT_VOLUME_SLIDER_VAL: number = 0.5;

export const STATIC_FILES_DIR: string = 'data';
export const SAMPLE_DATA_DIR: string = 'sample';
export const TEMP_FILES_DIR: string = 'temp';
export const GAME_COVERS_DIR: string = 'game_covers';
export const TRACK_AUDIO_DIR: string = 'music';
export const APP_SOUNDS_DIR: string = 'sound';
export const DATABASE_DIR: string = 'db';

export const RoundTimings = {
  COUNTDOWN_DURATION: 3000,
  MIN_ROUND_START_DELAY: 1500,
  MAX_ROUND_START_DELAY: 5000,
  MAX_LATENCY_DELAY: 3000,
  SAFETY_TOLERANCE: 100,
} as const;

export const DEFAULT_MAX_GUESS_TIME: number = 60_000;
export const DEFAULT_ROUNDS: number = 10;

export const BASE_POINTS: number = 100;
export const MAX_TIME_MULTIPLIER: number = 1.0;
export const MIN_TIME_MULTIPLIER: number = 0.0;
export const EXPONENTIAL_DECAY_INTENSITY: number = 2.5;
export const DEFAULT_FIRST_BONUS_MULTIPLIER = FirstBonusMultiplier.MEDIUM;
export const DEFAULT_TIME_BONUS: TimeBonus = TimeBonus.LINEAR;
export const DEFAULT_STREAK_BONUS_MULTIPLIER = StreakBonusMultiplier.MEDIUM;

export const DEFAULT_ENABLED_JOKERS: Joker[] = [
  Joker.OBFUSCATION,
  Joker.TRIVIA,
  Joker.MULTIPLE_CHOICE,
  Joker.SPY,
  Joker.GLIMPSE,
  Joker.SHIELD,
];

export const DEFAULT_ENABLED_ACHIEVEMENT_TYPES = Object.values(AchievementBonusType);
export const DEFAULT_RANDOM_COUNT = 1;
export const DEFAULT_ACHIEVEMENT_BONUSES: AchievementBonuses = {
  mode: AchievementBonusMode.MANUAL,
  enabledTypes: DEFAULT_ENABLED_ACHIEVEMENT_TYPES,
} as const;

export const DefaultJokerBudget = 5;
export const DEFAULT_JOKER_RULE: JokerRule = {
  scheme: JokerUsageScheme.CLASSIC,
  usesPerRound: JokerUsageLimitation.SINGLE,
} as const;

export const DEFAULT_GAME_SETTINGS = {
  rounds: DEFAULT_ROUNDS,
  maxGuessTime: DEFAULT_MAX_GUESS_TIME,
  enabledJokers: DEFAULT_ENABLED_JOKERS,
  jokerRule: DEFAULT_JOKER_RULE,
  firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
  timeBonus: DEFAULT_TIME_BONUS,
  streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
  achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
} as const;
export const DEFAULT_APP_SETTINGS = {
  sounds: {},
} as const;
export const DEFAULT_SETTINGS = {
  gameSettings: DEFAULT_GAME_SETTINGS,
  appSettings: DEFAULT_APP_SETTINGS,
} as const;

export const GLIMPSE_BLUR_INTENSITY: number = 25;
/** Number of evenly spaced samples that will be calculated to draw the time bonus curve */
export const TIME_BONUS_SAMPLES: number = 400;

export const INT32_MAX_VALUE: number = 2 ** 31 - 1;
export const MAX_GUESS_LENGTH = 100;

export const API_ROOT: string = 'api';
export const HOST_PREFIX: string = 'host';
export const TEST_PREFIX: string = 'test';
export const INSTANCE_PATH: string = 'instance/:instanceId';

export const GameEvent = {
  JOIN_INSTANCE: 'join_instance',
  REQUEST_TIME: 'request_time',
  TIME_SYNCED: 'time_synced',
  READY_TO_PLAY: 'ready_to_play',
  GAME_STATE_UPDATED: 'game_status_update',
  TRACKS_UPDATED: 'tracks-updated',
  PLAYLISTS_UPDATED: 'playlists-updated',
} as const;

export type TGameEvent = (typeof GameEvent)[keyof typeof GameEvent];

export const UI_UPDATES_DELAY_IN_E2E: number = 1000;
export const LONG_PRESS_MILLIS = 400;
