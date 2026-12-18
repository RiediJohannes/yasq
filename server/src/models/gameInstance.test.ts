import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Playback, StreakBonusMultiplier, Tag, Track, TrackInfo } from '@yasq/shared';
import {
  AchievementBonusGoal,
  AchievementBonusMetric,
  BASE_POINTS,
  BonusType,
  DEFAULT_ACHIEVEMENT_BONUSES,
  DEFAULT_FIRST_BONUS_MULTIPLIER,
  DEFAULT_JOKER_RULE,
  DEFAULT_STREAK_BONUS_MULTIPLIER,
  FirstBonusMultiplier,
  GAME_COVERS_DIR,
  GamePhase,
  Joker,
  JokerUsageLimitation,
  JokerUsageScheme,
  MAX_TIME_MULTIPLIER,
  MIN_TIME_MULTIPLIER,
  RoundTimings,
  SAMPLE_DATA_DIR,
  STATIC_FILES_DIR,
  TEMP_FILES_DIR,
  TimeBonus,
  TRACK_AUDIO_DIR,
} from '@yasq/shared';

import { saveLeaderboard } from '../db.js';
import { setServerRootDir, setupTempDir } from '../utils/helper.js';
import { logger } from '../utils/logger.js';
import { AchievementBonusManager } from './achievementBonus.js';
import { GameInstance, UserGuess } from './gameInstance.js';
import { LeaderboardEntry } from './leaderboard.js';

const HOST = 'host_123';
const INSTANCE_ID = 'mock_instance';
const PLAYER_1 = 'player_123';
const PLAYER_2 = 'player_456';
const PLAYER_3 = 'player_789';

const GAME_A = 'Game A';
const GAME_B = 'Game B';
const GAME_LONG = 'The Game: A Somewhat Long Subtitle';

const SAMPLE_TRACK = {
  game: GAME_A,
  title: 'Track A',
  audio: 'track001.mp3',
  cover: 'game_a.png',
  tags: [
    { type: 'Publisher', value: 'Publisher A' },
    { type: 'Genre', value: 'Genre A' },
  ],
} satisfies Track;

const matchesBonus = (type: BonusType, multiplier: number) =>
  expect.objectContaining({
    type,
    multiplier: expect.closeTo(multiplier, 3),
  });

const serverDir: string = process.cwd();

beforeAll(() => {
  setServerRootDir(serverDir);
});

describe('GameInstance - startGame', () => {
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
    game.addUser(HOST);
    game.addUser(PLAYER_1);

    vi.spyOn(logger, 'log').mockImplementation(() => {}); // hide logs
  });

  it('should initialize settings and transition state', () => {
    // Start game with 5 rounds and 15 seconds
    game.setupGame({
      rounds: 5,
      maxGuessTime: 15,
      enabledJokers: new Set([Joker.OBFUSCATION, Joker.MULTIPLE_CHOICE]),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: null,
    });
    game.startGame();

    // Assert state and current round
    expect(game.state.phase).toBe(GamePhase.TRACK_SELECTION);
    expect(game.state.round).toBe(1);

    // Assert settings (15s should become 15000ms)
    expect(game.settings.rounds).toBe(5);
    expect(game.settings.maxGuessTime).toBe(15_000);
    expect(game.settings.enabledJokers.has(Joker.OBFUSCATION)).toBe(true);
    expect(game.settings.enabledJokers.has(Joker.MULTIPLE_CHOICE)).toBe(true);
    expect(game.settings.enabledJokers.size).toBe(2);
  });

  it('should add players to leaderboard but exclude the host', () => {
    game.setupGame({
      rounds: 5,
      maxGuessTime: 15,
      enabledJokers: new Set(),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });
    game.startGame();

    const entries = game.leaderboard.getAll();

    // Verify player is there
    const hasPlayer = entries.some(e => e.userId === PLAYER_1);
    // Verify host is NOT there
    const hasHost = entries.some(e => e.userId === HOST);

    expect(hasPlayer).toBe(true);
    expect(hasHost).toBe(false);
    expect(entries.length).toBe(1);
  });
});

describe('GameInstance - submitGuess', () => {
  const ROUND_DURATION = 30_000;
  let game: GameInstance;

  beforeEach(() => {
    vi.useFakeTimers(); // Intercept Date.now()
    game = new GameInstance(INSTANCE_ID, HOST);
    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);

    // Simulate game already started and in selection state
    game.state.game = 1;
    game.state.round = 1;
    game.settings.maxGuessTime = ROUND_DURATION;

    game.trackInfo = {
      url: 'url',
      track: SAMPLE_TRACK,
      gameCoverUrl: 'cover',
    } satisfies TrackInfo;

    game.state.playback = {
      game: 1,
      round: 1,
      startTime: Date.now(),
      endTime: Date.now() + ROUND_DURATION,
    } satisfies Playback;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should calculate timeTaken correctly based on message arrival time', () => {
    // Fast-forward time by 4.5 seconds
    const firstTimeSkip = 4500;
    vi.advanceTimersByTime(firstTimeSkip);
    game.submitGuess(PLAYER_1, GAME_A);

    const guess1 = game.guesses[1]![PLAYER_1];
    expect(guess1?.timeTaken).toBe(firstTimeSkip);
    expect(guess1?.text).toBe(GAME_A);

    // Fast-forward time past round end
    vi.advanceTimersByTime(ROUND_DURATION - firstTimeSkip + 2000);
    game.submitGuess(PLAYER_2, GAME_B);

    const guess2 = game.guesses[1]![PLAYER_2];
    expect(guess2?.timeTaken).toBe(ROUND_DURATION); // guess time should be capped at round duration
    expect(guess2?.text).toBe(GAME_B);
  });

  it('should transition to HOST_REVIEW when the last player guesses', () => {
    expect(game.guessedPlayers.size).toBe(0);

    // First player guesses
    const progress1 = game.submitGuess(PLAYER_1, GAME_A);
    expect(progress1.current).toBe(1);
    expect(game.guessedPlayers.has(PLAYER_1)).toBe(true);
    expect(game.state.phase).not.toBe(GamePhase.HOST_REVIEW);

    // Second (last) player guesses
    const progress2 = game.submitGuess(PLAYER_2, GAME_B);
    expect(progress2.current).toBe(2);
    expect(progress2.total).toBe(2);
    expect(game.guessedPlayers.has(PLAYER_2)).toBe(true);

    // Check state transition
    expect(game.state.phase).toBe(GamePhase.HOST_REVIEW);
  });
});

describe('GameInstance - getTimedOutPlayers', () => {
  it('should return list of players who have not submitted a guess', () => {
    const game = new GameInstance(INSTANCE_ID, HOST);
    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);
    game.submitGuess(PLAYER_1, GAME_A);

    const timedOutPlayers = game.getTimedOutPlayers();
    expect(timedOutPlayers).toStrictEqual([PLAYER_2]);
  });
});

describe('GameInstance - submitResults', () => {
  const GUESS_TIME_1 = 5000;
  const GUESS_TIME_2 = 10_000;
  const GUESS_TIME_3 = 15_000;
  const FIRST_SUCCESS_TIME = GUESS_TIME_1;
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);
    game.addUser(PLAYER_3);
    game.setupGame({
      rounds: 10,
      maxGuessTime: 20, // 20s duration = 20000ms
      enabledJokers: new Set(),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });
    game.startGame();

    // Manually inject some guesses into the current round
    game.guesses[1] = {
      [PLAYER_1]: new UserGuess(GAME_A, GUESS_TIME_1),
      [PLAYER_2]: new UserGuess(GAME_B, GUESS_TIME_2),
      [PLAYER_3]: new UserGuess(GAME_B, GUESS_TIME_3),
    };
  });

  it('should calculate points with time multipliers and first-place bonus', () => {
    // Host marks all answers as correct (Score Value = 1.0)
    game.submitResults({ [PLAYER_1]: 1, [PLAYER_2]: 1, [PLAYER_3]: 1 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);
    const entry3 = game.leaderboard.getEntry(PLAYER_3);

    // Math for Player 1:
    // First correct guess => FirstCorrect = 5000
    // Base = 100 * 1.0 = 100
    // Time Bonus = Base * 1.0 = 100
    // First Bonus = Base * 0.2 = 20
    // Total Score = 100 + 100 + 20 = 220
    expect(entry1).toBeDefined();
    expect(entry1!.totalScore).toBe(220);
    expect(entry1!.roundHistory).toHaveLength(1);
    expect(entry1!.roundHistory[0]!.isFirst).toBe(true);
    expect(entry1!.roundHistory[0]!.scoreValue).toBe(1);
    const awardedBonuses1 = entry1!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses1.length).toBe(2);
    expect(awardedBonuses1).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 1.0));
    expect(awardedBonuses1).toContainEqual(matchesBonus(BonusType.FIRST_BONUS, 0.2));

    // Math for Player 2:
    // Recall: FirstCorrect = 5000
    // Time Bonus Multiplier = 1 - ((10000-5000) / (20000 - 5000)) = 0.6666
    // Base = 100 * 1.0 = 100
    // Time Bonus = Base * 0.6666 = 66.666 ~= 67
    // No First Bonus
    // Total Score = 100 + 67 + 0 = 167
    expect(entry2).toBeDefined();
    expect(entry2!.totalScore).toBe(167);
    expect(entry2!.roundHistory).toHaveLength(1);
    expect(entry2!.roundHistory[0]!.isFirst).toBe(false);
    expect(entry2!.roundHistory[0]!.scoreValue).toBe(1);
    const awardedBonuses2 = entry2!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses2.length).toBe(1);
    expect(awardedBonuses2).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 0.6666));

    // Math for Player 3:
    // Recall: FirstCorrect = 5000
    // Time Bonus Multiplier = 1 - ((15000-5000) / (20000 - 5000)) = 0.3333
    // Base = 100 * 1.0 = 100
    // Time Bonus = Base * 0.3333 = 33.333 ~= 33
    // No First Bonus
    // Total Score = 100 + 33 + 0 = 133
    expect(entry3).toBeDefined();
    expect(entry3!.totalScore).toBe(133);
    expect(entry3!.roundHistory).toHaveLength(1);
    expect(entry3!.roundHistory[0]!.isFirst).toBe(false);
    expect(entry3!.roundHistory[0]!.scoreValue).toBe(1);
    const awardedBonuses3 = entry3!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses3.length).toBe(1);
    expect(awardedBonuses3).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 0.3333));
  });

  it('should handle incorrect guesses correctly and assign first bonus to first correct player', () => {
    // Host only marks Player 1 as incorrect (Score Value = 0.0), Player 2 as partially correct (0.5) and Player 3 fully correct (1.0)
    game.submitResults({ [PLAYER_1]: 0, [PLAYER_2]: 0.5, [PLAYER_3]: 1 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);
    const entry3 = game.leaderboard.getEntry(PLAYER_3);

    // Zero Points for Player 1
    expect(entry1).toBeDefined();
    expect(entry1!.totalScore).toBe(0);
    expect(entry1!.roundHistory).toHaveLength(1);
    expect(entry1!.roundHistory[0]!.isFirst).toBe(false);
    expect(entry1!.roundHistory[0]!.scoreValue).toBe(0);
    const awardedBonuses1 = entry1!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses1.length).toBe(0);

    // Math for Player 2:
    // First partially correct guess => FirstCorrect = 10000
    // Base = 100 * 0.5 = 50
    // Time Bonus = Base * 1.0 = 50
    // No First Bonus
    // Total Score = 50 + 50 + 0 = 100
    expect(entry2).toBeDefined();
    expect(entry2!.totalScore).toBe(100);
    expect(entry2!.roundHistory).toHaveLength(1);
    expect(entry2!.roundHistory[0]!.isFirst).toBe(false);
    expect(entry2!.roundHistory[0]!.scoreValue).toBe(0.5);
    const awardedBonuses2 = entry2!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses2.length).toBe(1);
    expect(awardedBonuses2).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 1.0));

    // Math for Player 3:
    // Recall: FirstCorrect = 10000
    // Time Bonus Multiplier = 1 - ((15000-10000) / (20000 - 10000)) = 0.5
    // Base = 100 * 1.0 = 100
    // Time Bonus = Base * 0.5 = 50
    // First fully correct guess => First Bonus = Base * 0.2 = 20
    // Total Score = 100 + 50 + 20 = 170
    expect(entry3).toBeDefined();
    expect(entry3!.totalScore).toBe(170);
    expect(entry3!.roundHistory).toHaveLength(1);
    expect(entry3!.roundHistory[0]!.isFirst).toBe(true);
    expect(entry3!.roundHistory[0]!.scoreValue).toBe(1);
    const awardedBonuses3 = entry3!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses3.length).toBe(2);
    expect(awardedBonuses3).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 0.5));
    expect(awardedBonuses3).toContainEqual(matchesBonus(BonusType.FIRST_BONUS, 0.2));
  });

  it('should correctly handle time multipliers and first-place bonus if there were no fully correct answers', () => {
    // Host marks both answers as only partially correct (Score Value = 0.5)
    game.submitResults({ [PLAYER_1]: 0.5, [PLAYER_2]: 0.5 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);

    // Math for Player 1:
    // Recall: MAX_TIME_MULTPLIER = 2
    // Multiplier = 2 (first partially correct guess) => FirstCorrect = 5000
    // Base = 100 * 0.5 * 2 = 100
    // No First Bonus
    expect(entry1).toBeDefined();
    expect(entry1!.totalScore).toBe(100);
    expect(entry1!.roundHistory).toHaveLength(1);
    expect(entry1!.roundHistory[0]?.isFirst).toBe(false);
    expect(entry1!.roundHistory[0]?.scoreValue).toBe(0.5);

    // Math for Player 2:
    // Recall: FirstCorrect = 5000, MAX_TIME_MULTPLIER = 2
    // Multiplier = 2 - ((10000-5000) / (20000 - 5000)) = 1.6666
    // Base = 100 * 0.5 * 1.6666 = 83.333 ~= 83
    // No First Bonus
    expect(entry2).toBeDefined();
    expect(entry2!.totalScore).toBe(83);
    expect(entry2!.roundHistory).toHaveLength(1);
    expect(entry2!.roundHistory[0]?.isFirst).toBe(false);
    expect(entry2!.roundHistory[0]?.scoreValue).toBe(0.5);
  });

  it('should update streaks and handle streak multipliers', () => {
    game.streaks[PLAYER_1] = 3;
    game.streaks[PLAYER_2] = 2;
    game.streaks[PLAYER_3] = 4;
    game.submitResults({ [PLAYER_1]: 1, [PLAYER_2]: 0.5, [PLAYER_3]: 0 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);
    const entry3 = game.leaderboard.getEntry(PLAYER_3);

    const roundResult1 = entry1!.roundHistory[0]!;
    const roundResult2 = entry2!.roundHistory[0]!;
    const roundResult3 = entry3!.roundHistory[0]!;

    // Math for Player 1:
    // First correct guess => FirstCorrect = 5000
    // Base = 100 * 1.0 = 100 (correct guess)
    // Time Bonus = Base * 1.0 = 100
    // First Bonus = Base * 0.2 = 20
    // Streak Bonus = Base * (4 - 1) * 0.1 = 30
    // Streak Breaker Bonus = Base * (4 * 0.1) = 40
    // Total Score = 100 + 100 + 20 + 30 + 40 = 290
    expect(entry1!.totalScore).toBe(290);
    expect(game.streaks[PLAYER_1]).toBe(4); // Incremented to 4
    expect(roundResult1.scoreValue).toBe(1);
    expect(roundResult1.awardedBonuses.length).toBe(4);
    expect(roundResult1.awardedBonuses).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 1.0));
    expect(roundResult1.awardedBonuses).toContainEqual(matchesBonus(BonusType.FIRST_BONUS, 0.2));
    expect(roundResult1.awardedBonuses).toContainEqual(matchesBonus(BonusType.STREAK_BONUS, 0.3));
    expect(roundResult1.awardedBonuses).toContainEqual(matchesBonus(BonusType.STREAK_BREAKER, 0.4));

    // Math for Player 2:
    // Time Bonus Multiplier = 1 - ((10000-5000) / (20000 - 5000)) = 0.6666
    // Base = 100 * 0.5 = 50 (partially correct guess)
    // Time Bonus = Base * 0.6666 = 33.333 ~= 33
    // No First Bonus
    // Streak Bonus = Base * (2 - 1) * 0.1 = 5
    // No Streak Breaker Bonus
    // Total: 50 + 33 + 0 + 5 + 0 = 88
    expect(entry2!.totalScore).toBe(88);
    expect(game.streaks[PLAYER_2]).toBe(2); // Kept at 2
    expect(roundResult2.scoreValue).toBe(0.5);
    expect(roundResult2.awardedBonuses.length).toBe(2);
    expect(roundResult2.awardedBonuses).toContainEqual(matchesBonus(BonusType.TIME_BONUS, 0.6666));
    expect(roundResult2.awardedBonuses).toContainEqual(matchesBonus(BonusType.STREAK_BONUS, 0.1));

    // Player 3: No points, streak set to 0
    expect(entry3!.totalScore).toBe(0);
    expect(game.streaks[PLAYER_3]).toBe(0);
    expect(roundResult3.scoreValue).toBe(0);
    expect(roundResult3.awardedBonuses.length).toBe(0);
  });

  it('should protect streak with shield joker when answer is wrong', () => {
    game.streaks[PLAYER_1] = 3;
    game.streaks[PLAYER_2] = 2;
    game.streaks[PLAYER_3] = 4;

    // Player 1 used Shield in the current round; Player 2 only used Shield in a previous round; Player 3 had no Shield
    const currentRound = game.state.round;
    game.usedJokers[PLAYER_1] = { [Joker.SHIELD]: [currentRound] };
    game.usedJokers[PLAYER_2] = { [Joker.SHIELD]: [currentRound - 1] };

    game.submitResults({ [PLAYER_1]: 0, [PLAYER_2]: 0, [PLAYER_3]: 0 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);
    const entry3 = game.leaderboard.getEntry(PLAYER_3);

    const roundResult1 = entry1!.roundHistory[0]!;
    const roundResult2 = entry2!.roundHistory[0]!;
    const roundResult3 = entry3!.roundHistory[0]!;

    // Player 1: Wrong guess, 0 points, but streak is preserved by Shield
    expect(entry1!.totalScore).toBe(0);
    expect(game.streaks[PLAYER_1]).toBe(3);
    expect(roundResult1.scoreValue).toBe(0);
    expect(roundResult1.awardedBonuses.length).toBe(0);

    // Player 2: Wrong guess, old Shield does not apply, streak resets to 0
    expect(entry2!.totalScore).toBe(0);
    expect(game.streaks[PLAYER_2]).toBe(0);
    expect(roundResult2.scoreValue).toBe(0);
    expect(roundResult2.awardedBonuses.length).toBe(0);

    // Player 3: Wrong guess without Shield, streak resets to 0
    expect(entry3!.totalScore).toBe(0);
    expect(game.streaks[PLAYER_3]).toBe(0);
    expect(roundResult3.scoreValue).toBe(0);
    expect(roundResult3.awardedBonuses.length).toBe(0);

    // Player 2 and 3 have lost their streaks, Player 1 kept current streak
    expect(game.currentRoundLostStreaks).toStrictEqual({
      [PLAYER_2]: 2,
      [PLAYER_3]: 4,
    });
  });

  it('should not award deactivated bonuses', () => {
    game.setupGame({
      rounds: 10,
      maxGuessTime: 20,
      enabledJokers: new Set(),
      jokerRule: DEFAULT_JOKER_RULE,
      timeBonus: null, // no time bonus
      firstBonusMultiplier: 0.0, // no first bonus
      streakBonusMultiplier: 0.0, // no streak bonus,
      achievementBonuses: null,
    });
    game.startGame();
    game.submitResults({ [PLAYER_1]: 1.0, [PLAYER_2]: 0.5, [PLAYER_3]: 0.0 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);
    const entry3 = game.leaderboard.getEntry(PLAYER_3);

    // Player 1: Correct guess => full points
    expect(entry1).toBeDefined();
    expect(entry1!.totalScore).toBe(BASE_POINTS);
    expect(entry1!.roundHistory).toHaveLength(1);
    const awardedBonuses1 = entry1!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses1.length).toBe(0);

    // Player 2: Partially correct guess => half-points
    expect(entry2).toBeDefined();
    expect(entry2!.totalScore).toBe(0.5 * BASE_POINTS);
    expect(entry2!.roundHistory).toHaveLength(1);
    const awardedBonuses2 = entry2!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses2.length).toBe(0);

    // Player 3: Incorrect guess => no points
    expect(entry3).toBeDefined();
    expect(entry3!.totalScore).toBe(0);
    expect(entry3!.roundHistory).toHaveLength(1);
    const awardedBonuses3 = entry3!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses3.length).toBe(0);
  });

  it('should round bonus points to whole numbers but award a pity point for vanishingly small bonuses', () => {
    game.setupGame({
      rounds: 10,
      maxGuessTime: 20,
      enabledJokers: new Set(),
      jokerRule: DEFAULT_JOKER_RULE,
      timeBonus: TimeBonus.EXPONENTIAL,
      firstBonusMultiplier: 0.0, // no first bonus
      streakBonusMultiplier: 0.008 as StreakBonusMultiplier, // tiny streak bonus
      achievementBonuses: null,
    });
    game.startGame();
    game.streaks[PLAYER_1] = 2;
    game.streaks[PLAYER_2] = 0;
    game.streaks[PLAYER_3] = 4;
    game.submitResults({ [PLAYER_1]: 0.5, [PLAYER_2]: 1.0, [PLAYER_3]: 1.0 });

    const entry1 = game.leaderboard.getEntry(PLAYER_1);
    const entry2 = game.leaderboard.getEntry(PLAYER_2);
    const entry3 = game.leaderboard.getEntry(PLAYER_3);

    // ------------ Player 1 ------------
    const BASE_POINTS_1 = BASE_POINTS * 0.5;
    const EXPECTED_TIME_BONUS_POINTS_1 = 50;
    const EXPECTED_STREAK_BONUS_POINTS_1 = 1;

    expect(entry1).toBeDefined();
    expect(entry1!.roundHistory).toHaveLength(1);
    const awardedBonuses1 = entry1!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses1.length).toBe(2);

    // Check rounding of time bonus
    const fractionalTimeMultiplier1 = game.calculateTimeMultiplier(GUESS_TIME_1, FIRST_SUCCESS_TIME);
    const timeBonus1 = awardedBonuses1.find(bonus => bonus.type === BonusType.TIME_BONUS);
    expect(timeBonus1).toBeDefined();
    expect(timeBonus1?.multiplier).toBeCloseTo(fractionalTimeMultiplier1, 3);
    expect(timeBonus1?.toAbsolute(BASE_POINTS_1)).toStrictEqual(50);
    // Check rounding (+ pity point) of streak bonus
    const streakBonus1 = awardedBonuses1.find(bonus => bonus.type === BonusType.STREAK_BONUS);
    expect(streakBonus1).toBeDefined();
    expect(streakBonus1!.multiplier * BASE_POINTS_1).toBeLessThan(0.5);
    expect(streakBonus1!.toAbsolute(BASE_POINTS_1)).toStrictEqual(1); // pity point even though the fractional result was less than 0.5
    // Total points math is also correct
    expect(entry1!.totalScore).toStrictEqual(
      Math.round(BASE_POINTS_1) + EXPECTED_TIME_BONUS_POINTS_1 + EXPECTED_STREAK_BONUS_POINTS_1
    );

    // ------------ Player 2 ------------
    const BASE_POINTS_2 = BASE_POINTS;
    const EXPECTED_TIME_BONUS_POINTS_2 = 38;
    const EXPECTED_STREAK_BONUS_POINTS_2 = 0;

    expect(entry2).toBeDefined();
    expect(entry2!.roundHistory).toHaveLength(1);
    const awardedBonuses2 = entry2!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses2.length).toBe(1);

    // Check rounding of time bonus
    const fractionalTimeMultiplier2 = game.calculateTimeMultiplier(GUESS_TIME_2, FIRST_SUCCESS_TIME);
    const timeBonus2 = awardedBonuses2.find(bonus => bonus.type === BonusType.TIME_BONUS);
    expect(timeBonus2).toBeDefined();
    expect(timeBonus2?.multiplier).toBeCloseTo(fractionalTimeMultiplier2, 3);
    expect(BASE_POINTS_2 * fractionalTimeMultiplier2).not.toStrictEqual(EXPECTED_TIME_BONUS_POINTS_2); // result would be fractional
    expect(timeBonus2?.toAbsolute(BASE_POINTS_2)).toStrictEqual(EXPECTED_TIME_BONUS_POINTS_2); // absolute points were rounded correctly
    // Check rounding of streak bonus
    const streakBonus2 = awardedBonuses2.find(bonus => bonus.type === BonusType.STREAK_BONUS);
    expect(streakBonus2).toBeUndefined(); // no streak bonus awarded at all, not even a pity point, since the streak was 0
    // Total points math is also correct
    expect(entry2?.totalScore).toStrictEqual(
      Math.round(BASE_POINTS_2) + EXPECTED_TIME_BONUS_POINTS_2 + EXPECTED_STREAK_BONUS_POINTS_2
    );

    // ------------ Player 3 ------------
    const BASE_POINTS_3 = BASE_POINTS;
    const EXPECTED_TIME_BONUS_POINTS_3 = 12;
    const EXPECTED_STREAK_BONUS_POINTS_3 = 3;

    expect(entry3).toBeDefined();
    expect(entry3!.roundHistory).toHaveLength(1);
    const awardedBonuses3 = entry3!.roundHistory[0]!.awardedBonuses;
    expect(awardedBonuses3.length).toBe(2);

    // Check rounding of time bonus
    const fractionalTimeMultiplier3 = game.calculateTimeMultiplier(GUESS_TIME_3, FIRST_SUCCESS_TIME);
    const timeBonus3 = awardedBonuses3.find(bonus => bonus.type === BonusType.TIME_BONUS);
    expect(timeBonus3).toBeDefined();
    expect(timeBonus3?.multiplier).toBeCloseTo(fractionalTimeMultiplier3, 3);
    expect(BASE_POINTS_3 * fractionalTimeMultiplier3).not.toStrictEqual(EXPECTED_TIME_BONUS_POINTS_3); // result would be fractional
    expect(timeBonus3?.toAbsolute(BASE_POINTS_3)).toStrictEqual(EXPECTED_TIME_BONUS_POINTS_3); // absolute points were rounded correctly
    // Check rounding (+ pity point) of streak bonus
    const fractionalStreakBonus = 4 * 0.008 * BASE_POINTS_3; // streak of four
    const streakBonus3 = awardedBonuses3.find(bonus => bonus.type === BonusType.STREAK_BONUS);
    expect(streakBonus3).toBeDefined();
    expect(streakBonus3!.multiplier * BASE_POINTS_3).toBeCloseTo(fractionalStreakBonus, 3);
    expect(streakBonus3!.multiplier * BASE_POINTS_3).not.toStrictEqual(EXPECTED_STREAK_BONUS_POINTS_3); // result would be fractional
    expect(streakBonus3?.toAbsolute(BASE_POINTS_3)).toStrictEqual(EXPECTED_STREAK_BONUS_POINTS_3); // was rounded DOWN correctly
    // Total points math is also correct
    expect(entry3?.totalScore).toStrictEqual(
      Math.round(BASE_POINTS_3) + EXPECTED_TIME_BONUS_POINTS_3 + EXPECTED_STREAK_BONUS_POINTS_3
    );
  });

  it('should transition to ROUND_RESULTS state and reset guessedPlayers', () => {
    game.guessedPlayers.add(PLAYER_1);

    game.submitResults({});

    expect(game.state.phase).toBe(GamePhase.ROUND_RESULTS);
    expect(game.guessedPlayers.size).toBe(0);
  });
});

describe('GameInstance - time multiplier edge-cases', () => {
  const MAX_GUESS_TIME: number = 10_000; // milliseconds
  const game = new GameInstance(INSTANCE_ID, HOST);

  for (const timeBonusSetting in TimeBonus) {
    const bonusType = timeBonusSetting as TimeBonus;

    game.setupGame({
      rounds: 1,
      maxGuessTime: MAX_GUESS_TIME / 1000,
      enabledJokers: new Set(),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: bonusType,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });

    it(`should assign MAX_TIME_MULTIPLIER for guesses at/before the first success - ${bonusType}`, () => {
      const REALISTIC_SUCCESS = 3000;
      expect(game.calculateTimeMultiplier(REALISTIC_SUCCESS, REALISTIC_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(0, REALISTIC_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(-100, REALISTIC_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);

      const IMMEDIATE_SUCCESS = 0;
      expect(game.calculateTimeMultiplier(IMMEDIATE_SUCCESS, IMMEDIATE_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(0, IMMEDIATE_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(-100, IMMEDIATE_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);

      const LATE_SUCCESS = MAX_GUESS_TIME;
      expect(game.calculateTimeMultiplier(LATE_SUCCESS, LATE_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(0, LATE_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(-100, LATE_SUCCESS)).toBe(MAX_TIME_MULTIPLIER);
    });

    it(`should assign MIN_TIME_MULTIPLIER for guesses at/after the track ended - ${bonusType}`, () => {
      const REALISTIC_SUCCESS = 3000;
      expect(game.calculateTimeMultiplier(MAX_GUESS_TIME, REALISTIC_SUCCESS)).toBe(MIN_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(MAX_GUESS_TIME + 100, REALISTIC_SUCCESS)).toBe(MIN_TIME_MULTIPLIER);

      const IMMEDIATE_SUCCESS = 0;
      expect(game.calculateTimeMultiplier(MAX_GUESS_TIME, IMMEDIATE_SUCCESS)).toBe(MIN_TIME_MULTIPLIER);
      expect(game.calculateTimeMultiplier(MAX_GUESS_TIME + 100, IMMEDIATE_SUCCESS)).toBe(MIN_TIME_MULTIPLIER);

      expect(game.calculateTimeMultiplier(MAX_GUESS_TIME + 100, MAX_GUESS_TIME)).toBe(MIN_TIME_MULTIPLIER);
    });

    it(`should monotonically decrease between first success and track end - ${bonusType}`, () => {
      const firstSuccessMillis = 2000;
      const sampleSteps = 100;
      const stepSize = (MAX_GUESS_TIME - firstSuccessMillis) / sampleSteps;

      const functionValues: number[] = [];
      for (let i = 0; i <= sampleSteps; i++) {
        const evaluationTime = firstSuccessMillis + i * stepSize;
        functionValues.push(game.calculateTimeMultiplier(evaluationTime, firstSuccessMillis));
      }

      for (let i = 1; i < functionValues.length; i++) {
        const previous = functionValues[i - 1]!;
        const current = functionValues[i];

        expect(current).toBeDefined();
        expect(
          current,
          `Time bonus function ${bonusType} violated monotonicity invariant at step ${i}: Increased from ${previous} to ${current}`
        ).toBeLessThanOrEqual(previous);
      }
    });
  }
});

describe('GameInstance - timeMultiplier:LINEAR', () => {
  const game = new GameInstance(INSTANCE_ID, HOST);
  const FIRST_SUCCESS: number = 2000;
  const MAX_GUESS_TIME: number = 12_000;

  game.setupGame({
    rounds: 1,
    maxGuessTime: MAX_GUESS_TIME / 1000,
    enabledJokers: new Set(),
    jokerRule: DEFAULT_JOKER_RULE,
    firstBonusMultiplier: FirstBonusMultiplier.OFF,
    timeBonus: TimeBonus.LINEAR,
    streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
    achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
  });

  it('should decay time multipliers linearly between the first successful guess and the end of the track', () => {
    const PRECISION = 8;
    expect(game.calculateTimeMultiplier(FIRST_SUCCESS, FIRST_SUCCESS)).toBeCloseTo(1.0, PRECISION);
    expect(game.calculateTimeMultiplier(3000, FIRST_SUCCESS)).toBeCloseTo(0.9, PRECISION);
    expect(game.calculateTimeMultiplier(4000, FIRST_SUCCESS)).toBeCloseTo(0.8, PRECISION);
    expect(game.calculateTimeMultiplier(5000, FIRST_SUCCESS)).toBeCloseTo(0.7, PRECISION);
    expect(game.calculateTimeMultiplier(6000, FIRST_SUCCESS)).toBeCloseTo(0.6, PRECISION);
    expect(game.calculateTimeMultiplier(8000, FIRST_SUCCESS)).toBeCloseTo(0.4, PRECISION);
    expect(game.calculateTimeMultiplier(10_000, FIRST_SUCCESS)).toBeCloseTo(0.2, PRECISION);
    expect(game.calculateTimeMultiplier(MAX_GUESS_TIME, FIRST_SUCCESS)).toBeCloseTo(0.0, PRECISION);
  });
});

describe('GameInstance - timeMultiplier:EXPONENTIAL', () => {
  const game = new GameInstance(INSTANCE_ID, HOST);
  const FIRST_SUCCESS: number = 2000;
  const MAX_GUESS_TIME: number = 12_000;

  game.setupGame({
    rounds: 1,
    maxGuessTime: MAX_GUESS_TIME / 1000,
    enabledJokers: new Set(),
    jokerRule: DEFAULT_JOKER_RULE,
    firstBonusMultiplier: FirstBonusMultiplier.OFF,
    timeBonus: TimeBonus.EXPONENTIAL,
    streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
    achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
  });

  it('should decay time multipliers exponentially between the first successful guess and the end of the track', () => {
    const PRECISION = 6;
    // Function values are calculated as follows:
    // x: scaled evaluation point (in [0,1)), k: EXPONENTIAL_DECAY_INTENSITY constant
    // f(x) = (1/e^(k * x) - 1/e^k) / (1 - 1/e^k)
    expect(game.calculateTimeMultiplier(FIRST_SUCCESS, FIRST_SUCCESS)).toBeCloseTo(1.0, PRECISION);
    expect(game.calculateTimeMultiplier(3000, FIRST_SUCCESS)).toBeCloseTo(0.75901993, PRECISION);
    expect(game.calculateTimeMultiplier(4000, FIRST_SUCCESS)).toBeCloseTo(0.57134447, PRECISION);
    expect(game.calculateTimeMultiplier(5000, FIRST_SUCCESS)).toBeCloseTo(0.42518267, PRECISION);
    expect(game.calculateTimeMultiplier(6000, FIRST_SUCCESS)).toBeCloseTo(0.31135175, PRECISION);
    expect(game.calculateTimeMultiplier(8000, FIRST_SUCCESS)).toBeCloseTo(0.15365819, PRECISION);
    expect(game.calculateTimeMultiplier(10_000, FIRST_SUCCESS)).toBeCloseTo(0.05801221, PRECISION);
    expect(game.calculateTimeMultiplier(MAX_GUESS_TIME, FIRST_SUCCESS)).toBeCloseTo(0.0, PRECISION);
  });
});

describe('GameInstance - timeMultiplier:LOGISTIC', () => {
  const game = new GameInstance(INSTANCE_ID, HOST);
  const FIRST_SUCCESS: number = 2000;
  const MAX_GUESS_TIME: number = 12_000;

  game.setupGame({
    rounds: 1,
    maxGuessTime: MAX_GUESS_TIME / 1000,
    enabledJokers: new Set(),
    jokerRule: DEFAULT_JOKER_RULE,
    firstBonusMultiplier: FirstBonusMultiplier.OFF,
    timeBonus: TimeBonus.LOGISTIC,
    streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
    achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
  });

  it('should decay time multipliers logistically/sigmoidally between the first successful guess and the end of the track', () => {
    const PRECISION = 6;
    expect(game.calculateTimeMultiplier(FIRST_SUCCESS, FIRST_SUCCESS)).toBeCloseTo(1.0, PRECISION);
    expect(game.calculateTimeMultiplier(3000, FIRST_SUCCESS)).toBeCloseTo(0.99275028, PRECISION);
    expect(game.calculateTimeMultiplier(4000, FIRST_SUCCESS)).toBeCloseTo(0.96907309, PRECISION);
    expect(game.calculateTimeMultiplier(5000, FIRST_SUCCESS)).toBeCloseTo(0.904252, PRECISION);
    expect(game.calculateTimeMultiplier(6000, FIRST_SUCCESS)).toBeCloseTo(0.7527627, PRECISION);
    expect(game.calculateTimeMultiplier(7000, FIRST_SUCCESS)).toBeCloseTo(0.5, PRECISION);
    expect(game.calculateTimeMultiplier(8000, FIRST_SUCCESS)).toBeCloseTo(0.24723729, PRECISION);
    expect(game.calculateTimeMultiplier(9000, FIRST_SUCCESS)).toBeCloseTo(0.09574799, PRECISION);
    expect(game.calculateTimeMultiplier(10_000, FIRST_SUCCESS)).toBeCloseTo(0.0309269, PRECISION);
    expect(game.calculateTimeMultiplier(11_000, FIRST_SUCCESS)).toBeCloseTo(0.00724971, PRECISION);
    expect(game.calculateTimeMultiplier(MAX_GUESS_TIME, FIRST_SUCCESS)).toBeCloseTo(0.0, PRECISION);
  });
});

describe('GameInstance - timeMultiplier:CONSTANT', () => {
  const game = new GameInstance(INSTANCE_ID, HOST);
  const FIRST_SUCCESS: number = 2000;
  const MAX_GUESS_TIME: number = 12_000;

  game.setupGame({
    rounds: 1,
    maxGuessTime: MAX_GUESS_TIME / 1000,
    enabledJokers: new Set(),
    jokerRule: DEFAULT_JOKER_RULE,
    firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
    timeBonus: null, // no time bonus
    streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
    achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
  });

  it('should always assign the same constant time multiplier independent of answer time', () => {
    const CONSTANT = game.calculateTimeMultiplier(0, 0);

    expect(game.calculateTimeMultiplier(FIRST_SUCCESS, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(3000, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(4000, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(5000, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(6000, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(8000, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(10_000, FIRST_SUCCESS)).toBe(CONSTANT);
    expect(game.calculateTimeMultiplier(MAX_GUESS_TIME, FIRST_SUCCESS)).toBe(CONSTANT);
  });
});

vi.mock('../db.js', () => ({
  saveLeaderboard: vi.fn(),
}));

describe('GameInstance - advanceRound', () => {
  let game: GameInstance;

  beforeEach(() => {
    vi.clearAllMocks();

    game = new GameInstance(INSTANCE_ID, HOST);
    game.setupGame({
      rounds: 3,
      maxGuessTime: 20,
      enabledJokers: new Set(),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });
    game.startGame();
    game.readyPlayers.add(PLAYER_1);
    game.readyPlayers.add(PLAYER_2);

    const entry1 = new LeaderboardEntry(PLAYER_1);
    entry1.totalScore = 500;
    game.leaderboard.addEntry(entry1);
    const entry2 = new LeaderboardEntry(PLAYER_2);
    entry2.totalScore = 1000;
    game.leaderboard.addEntry(entry2);
  });

  it('should move to next round if currentRound < total rounds', () => {
    // We are on round 1 of 3
    const nextState = game.advanceRound();

    expect(game.readyPlayers.size).toBe(0);
    expect(nextState.phase).toBe(GamePhase.TRACK_SELECTION);
    expect(nextState.round).toBe(2);
    expect(nextState.game).toBe(1); // unchanged
    expect(nextState).toStrictEqual(game.state);
  });

  it('should finish the game and set lastWinnerId and gameStats endTime when final round is reached', () => {
    vi.useFakeTimers();
    // Manually push to the final round (3 of 3)
    game.state.round = 3;

    const nextState = game.advanceRound();

    expect(nextState.phase).toBe(GamePhase.FINAL_RESULTS);
    expect(game.state.phase).toBe(GamePhase.FINAL_RESULTS);
    expect(game.lastWinnerId).toBe(PLAYER_2);
    expect(game.gameStats.endTime).toBe(Date.now());

    expect(saveLeaderboard).toHaveBeenCalled();

    vi.useRealTimers();
  });

  it('should update remaining joker budget achievement metric at the final round', () => {
    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);
    game.settings.jokerRule = {
      scheme: JokerUsageScheme.BUDGET,
      usesPerRound: JokerUsageLimitation.SINGLE,
      budget: 10,
    };
    game.usedJokers = {
      [PLAYER_1]: { [Joker.TRIVIA]: [1, 2] },
      [PLAYER_2]: { [Joker.TRIVIA]: [1, 2, 3] },
    };

    const ruleName = 'remainingJokerBudget';
    game.achievementBonusManager = new AchievementBonusManager([
      {
        name: ruleName,
        metric: AchievementBonusMetric.JOKER_BUDGET,
        goal: AchievementBonusGoal.HIGHEST,
        reward: 100,
      },
    ]);
    game.activeAchievementBonuses = [ruleName];
    game.state.round = 3;

    game.advanceRound();

    const state = game.achievementBonusManager.achievements.get(ruleName);
    expect(state?.value).toBe(7);
    expect(state?.userIds).toStrictEqual([PLAYER_1]);
  });
});

describe('GameInstance - selectNextTrack', () => {
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
  });

  it('should transition game phase and set correct TrackInfo', async () => {
    await game.selectNextTrack(SAMPLE_TRACK);

    expect(game.state.phase).toBe(GamePhase.PLAYING);
    expect(game.trackInfo).toStrictEqual(
      expect.objectContaining({
        url: `/${TRACK_AUDIO_DIR}/${SAMPLE_TRACK.audio}`,
        track: SAMPLE_TRACK,
        gameCoverUrl: `/${GAME_COVERS_DIR}/${SAMPLE_TRACK.cover}`,
      })
    );
    expect(game.trackHistory).toContain(SAMPLE_TRACK.audio);
  });
});

describe('GameInstance - updateClientReadyStatus', () => {
  const ROUND_DURATION = 10_000; // 10 seconds
  let game: GameInstance;
  let playTrackSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.useFakeTimers();

    game = new GameInstance(INSTANCE_ID, HOST);
    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);
    game.addUser(PLAYER_3);

    game.state = {
      game: 1,
      round: 1,
      phase: GamePhase.PLAYING,
      playback: null,
    };
    game.settings.maxGuessTime = ROUND_DURATION;

    playTrackSpy = vi.spyOn(game, 'playNextTrack').mockImplementation(_startTime => {});

    await game.selectNextTrack(SAMPLE_TRACK);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should start round once every player is ready with required time buffer', async () => {
    const startTime = Date.now();

    vi.advanceTimersByTime(100);
    expect(playTrackSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(game.updateClientReadyStatus(PLAYER_1, true, 300));
    expect(playTrackSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(game.updateClientReadyStatus(PLAYER_2, true, 1300));
    expect(playTrackSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    const finalSetupTime = 1800;
    expect(game.updateClientReadyStatus(PLAYER_3, true, finalSetupTime));

    // Check if the last player triggered the call to playNextTrack
    const elapsed = Date.now() - startTime;
    expect(elapsed).toBe(finalSetupTime);
    expect(elapsed).toBeGreaterThan(RoundTimings.MIN_ROUND_START_DELAY);
    expect(elapsed).toBeLessThan(RoundTimings.MAX_ROUND_START_DELAY);
    expect(playTrackSpy).toHaveBeenCalled();

    // Check if the start time was scheduled as early as possible after the last player's ready time
    const requiredTimeBuffer = RoundTimings.COUNTDOWN_DURATION + RoundTimings.SAFETY_TOLERANCE;
    const expectedStartTime = startTime + finalSetupTime + requiredTimeBuffer;
    expect(playTrackSpy).toHaveBeenCalledWith(expectedStartTime);
  });

  it('should force round start after the maximum round start delay', async () => {
    const firstDelay = 150;
    const secondDelay = 2000;
    expect(firstDelay + secondDelay).toBeLessThan(RoundTimings.MAX_ROUND_START_DELAY);

    vi.advanceTimersByTime(firstDelay);
    game.updateClientReadyStatus(PLAYER_1, true, firstDelay);
    expect(playTrackSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(secondDelay);
    expect(playTrackSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(RoundTimings.MAX_ROUND_START_DELAY - secondDelay - firstDelay);
    expect(playTrackSpy).toHaveBeenCalled();
  });

  it('should respect the minimum round start delay when choosing the round start time', async () => {
    const firstSetupTime = 150;
    const secondSetupTime = 200;
    const thirdSetupTime = 1000;
    // Ensure we test the correct scenario
    expect(thirdSetupTime).toBeLessThan(RoundTimings.MIN_ROUND_START_DELAY - RoundTimings.SAFETY_TOLERANCE);

    game.updateClientReadyStatus(PLAYER_1, true, firstSetupTime);
    game.updateClientReadyStatus(PLAYER_2, true, secondSetupTime);

    vi.advanceTimersByTime(thirdSetupTime);
    game.updateClientReadyStatus(PLAYER_3, true, thirdSetupTime);

    const remainingWaitingTime = RoundTimings.MIN_ROUND_START_DELAY - thirdSetupTime;
    const expectedStartTime = Date.now() + remainingWaitingTime + RoundTimings.COUNTDOWN_DURATION;
    expect(playTrackSpy).toHaveBeenCalledWith(expectedStartTime);
  });

  it('should respect client latencies when choosing the round start time', async () => {
    const LARGEST_LATENCY = 800;
    game.clientLatencies.set(PLAYER_1, 5);
    game.clientLatencies.set(PLAYER_2, 120);
    game.clientLatencies.set(PLAYER_3, LARGEST_LATENCY);

    const firstSetupTime = 150;
    const secondSetupTime = 460;
    const thirdSetupTime = 1600;

    game.updateClientReadyStatus(PLAYER_1, true, firstSetupTime);
    game.updateClientReadyStatus(PLAYER_2, true, secondSetupTime);

    const expectedTimePassed = thirdSetupTime + LARGEST_LATENCY;
    expect(expectedTimePassed).toBeGreaterThan(RoundTimings.MIN_ROUND_START_DELAY);
    vi.advanceTimersByTime(expectedTimePassed);

    game.updateClientReadyStatus(PLAYER_3, true, thirdSetupTime);

    const requiredTimeBuffer = RoundTimings.COUNTDOWN_DURATION + RoundTimings.SAFETY_TOLERANCE;
    const expectedStartTime = Date.now() + requiredTimeBuffer + LARGEST_LATENCY;
    expect(playTrackSpy).toHaveBeenCalledWith(expectedStartTime);
  });

  it('should not overwrite an already scheduled or expired track playback', async () => {
    playTrackSpy.mockReset(); // Restore the actual implementation of the playNextTrack method for this test
    const finalSetupTime = 1600;

    const checkIfUpdatesAreIgnored = () => {
      game.updateClientReadyStatus(PLAYER_1, true, 100);
      game.updateClientReadyStatus(PLAYER_3, true, 120);

      game.updateClientReadyStatus(PLAYER_2, true, 200);
      game.updateClientReadyStatus(PLAYER_2, false, 300);
      game.updateClientReadyStatus(PLAYER_2, true, 400);

      expect(playTrackSpy).not.toHaveBeenCalled();
    };

    // Players CAN correct their status while we are still waiting
    game.updateClientReadyStatus(PLAYER_1, true, 100);
    game.updateClientReadyStatus(PLAYER_2, true, 200);
    game.updateClientReadyStatus(PLAYER_1, false, 400); // Correction!
    game.updateClientReadyStatus(PLAYER_3, true, 450);

    expect(playTrackSpy).not.toHaveBeenCalled(); // Player 1 updated their status to NOT ready!

    vi.advanceTimersByTime(finalSetupTime);
    game.updateClientReadyStatus(PLAYER_1, true, finalSetupTime);

    expect(playTrackSpy).toHaveBeenCalled();
    playTrackSpy.mockClear();

    // However, once we have scheduled the next playback, subsequent ready status updates are ignored
    expect(game.state.playback).not.toBe(null);
    checkIfUpdatesAreIgnored();

    // This still holds true during the active playback
    vi.advanceTimersByTime(RoundTimings.COUNTDOWN_DURATION + RoundTimings.SAFETY_TOLERANCE + 1000);
    expect(game.state.playback!.startTime).toBeLessThan(Date.now());
    checkIfUpdatesAreIgnored();

    // And before the next track has been selected
    vi.advanceTimersByTime(ROUND_DURATION);
    game.advanceRound();
    expect(game.state.playback).toBe(null);
    checkIfUpdatesAreIgnored();
  });
});

describe('GameInstance - playNextTrack', () => {
  const ROUND_DURATION = 10_000; // 10 seconds
  let game: GameInstance;

  beforeEach(() => {
    vi.useFakeTimers();
    game = new GameInstance(INSTANCE_ID, HOST);

    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);

    game.state = {
      game: 1,
      round: 1,
      phase: GamePhase.PLAYING,
      playback: null,
    };
    game.settings.maxGuessTime = ROUND_DURATION;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should correctly assign the playback state', async () => {
    await game.selectNextTrack(SAMPLE_TRACK);

    expect(game.state.phase).toBe(GamePhase.PLAYING);
    expect(game.state.playback).toBe(null);

    const chosenStartTime = Date.now() + 3120;
    game.playNextTrack(chosenStartTime);

    expect(game.state.playback).toBeDefined();
    expect(game.state.playback).toStrictEqual({
      startTime: chosenStartTime,
      endTime: chosenStartTime + game.settings.maxGuessTime,
      game: game.state.game,
      round: game.state.round,
    });
    expect(game.state.phase).toBe(GamePhase.PLAYING); // we are still in the PLAYING phase
  });

  it('should transition to HOST_REVIEW automatically when guess time expires', async () => {
    await game.selectNextTrack(SAMPLE_TRACK);

    game.playNextTrack(Date.now());
    expect(game.state.phase).toBe(GamePhase.PLAYING);

    game.submitGuess(PLAYER_1, GAME_A);

    // Check if we are still playing shortly before the max guess time
    vi.advanceTimersByTime(ROUND_DURATION - 100);
    expect(game.state.phase).toBe(GamePhase.PLAYING);

    // Once we reach max guess time, the round automatically ends
    vi.advanceTimersByTime(100);
    expect(game.state.phase).toBe(GamePhase.HOST_REVIEW);
  });

  it('should refuse to start the playback if no track has been selected', async () => {
    expect(game.state.phase).toBe(GamePhase.PLAYING);
    expect(game.trackInfo).toBe(null);
    expect(game.state.playback).toBe(null);

    game.playNextTrack(Date.now());

    expect(game.state.playback).toBe(null);
    expect(game.trackInfo).toBe(null);
    expect(game.state.phase).toBe(GamePhase.PLAYING);
  });

  it('should not transition if the round has already changed (Race Condition Check)', async () => {
    await game.selectNextTrack(SAMPLE_TRACK);

    game.playNextTrack(Date.now() + 1000);
    expect(game.state.phase).toBe(GamePhase.PLAYING);

    // Manually bump the round (simulating all players submitted their guess before the timeout fired)
    game.state.round = 2;

    // Fast-forward through the maximum guess time
    vi.advanceTimersByTime(ROUND_DURATION + 2000);

    // The state should NOT be HOST_REVIEW because the round check of the automatic transition failed
    expect(game.state.phase).not.toBe(GamePhase.HOST_REVIEW);
  });
});

describe('GameInstance - canUseJoker', () => {
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
  });

  it('should allow player to use joker if joker not yet used', () => {
    const allowed = game.canUseJoker(PLAYER_1, Joker.OBFUSCATION);
    expect(allowed).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.OBFUSCATION);
    expect(game.canUseJoker(PLAYER_1, Joker.TRIVIA)).toBe(false);
  });

  it('should forbid player to use joker if joker already used', () => {
    game.markJokerUsed(PLAYER_1, Joker.OBFUSCATION);
    const allowed = game.canUseJoker(PLAYER_1, Joker.OBFUSCATION);
    expect(allowed).toBe(false);
  });

  it('should allow multiple different jokers per round in classic mode when configured', () => {
    game.settings.jokerRule = {
      scheme: JokerUsageScheme.CLASSIC,
      usesPerRound: JokerUsageLimitation.MULTIPLE,
    };

    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.OBFUSCATION);
    expect(game.canUseJoker(PLAYER_1, Joker.TRIVIA)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.TRIVIA);
    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(false);
  });

  it('should enforce escalating budget costs across rounds', () => {
    game.settings.jokerRule = {
      scheme: JokerUsageScheme.BUDGET,
      usesPerRound: JokerUsageLimitation.SINGLE,
      budget: 6,
    };

    // Budget 6
    game.state.round = 1;
    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.OBFUSCATION);

    // Budget 5
    game.state.round += 1;
    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.OBFUSCATION);

    // Budget 3
    game.state.round += 1;
    expect(game.canUseJoker(PLAYER_1, Joker.MULTIPLE_CHOICE)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.MULTIPLE_CHOICE);
    expect(game.getJokerBudgetStatus(PLAYER_1)).toStrictEqual(
      expect.objectContaining({
        remaining: 2,
        costs: expect.objectContaining({
          [Joker.OBFUSCATION]: 3,
          [Joker.MULTIPLE_CHOICE]: 2,
          [Joker.SPY]: 1,
        }),
      })
    );

    // Budget 2 (Obfuscation costs 3)
    game.state.round += 1;
    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(false);
    expect(game.canUseJoker(PLAYER_1, Joker.SPY)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.SPY);

    // Budget 1
    game.state.round += 1;
    expect(game.canUseJoker(PLAYER_1, Joker.GLIMPSE)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.GLIMPSE);

    // Budget 0
    game.state.round += 1;
    expect(game.canUseJoker(PLAYER_1, Joker.TRIVIA)).toBe(false);

    // Final Joker Usages
    expect(game.usedJokers[PLAYER_1]?.[Joker.OBFUSCATION]).toStrictEqual([1, 2]);
    expect(game.usedJokers[PLAYER_1]?.[Joker.MULTIPLE_CHOICE]).toStrictEqual([3]);
    expect(game.usedJokers[PLAYER_1]?.[Joker.SPY]).toStrictEqual([4]);
    expect(game.usedJokers[PLAYER_1]?.[Joker.GLIMPSE]).toStrictEqual([5]);
  });

  it('should allow multiple joker uses in the same round in budget mode when configured', () => {
    game.settings.jokerRule = {
      scheme: JokerUsageScheme.BUDGET,
      usesPerRound: JokerUsageLimitation.MULTIPLE,
      budget: 3,
    };

    // Budget 3
    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.OBFUSCATION);

    // Cannot use same Joker again in same Round
    expect(game.canUseJoker(PLAYER_1, Joker.OBFUSCATION)).toBe(false);

    // Budget 2
    expect(game.canUseJoker(PLAYER_1, Joker.TRIVIA)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.TRIVIA);

    // Budget 1
    expect(game.canUseJoker(PLAYER_1, Joker.MULTIPLE_CHOICE)).toBe(true);
    game.markJokerUsed(PLAYER_1, Joker.MULTIPLE_CHOICE);

    // Budget 0
    expect(game.canUseJoker(PLAYER_1, Joker.SPY)).toBe(false);
  });
});

describe('GameInstance - getPartialHint', () => {
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
  });

  it('should return a string of underscores and special characters matching the title length', async () => {
    const track = {
      game: GAME_LONG,
      title: '',
      audio: '',
      cover: '',
      tags: [],
    } satisfies Track;
    await game.selectNextTrack(track);
    const hint = game.getObfuscationHint(0.5);

    expect(hint.length).toBe(GAME_LONG.length);
    expect(hint).toContain('_'); // chance of not getting a single underscore is virtually 0 (0.5**GAME_LONG.length)
    expect(hint[3]).toBe(' ');
    expect(hint[8]).toBe(':');
    expect(hint[9]).toBe(' ');
  });

  it('should return a consistent hint for the same instance_id + solution combination', async () => {
    const track = {
      game: GAME_LONG,
      title: '',
      audio: '',
      cover: '',
      tags: [],
    } satisfies Track;

    await game.selectNextTrack(track);

    // run hint generation multiple times to be sure
    const probabilities = [0.0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0];
    const REROLLS = 10;
    for (const prob of probabilities) {
      const controlHint = game.getObfuscationHint(prob);

      for (let i = 0; i < REROLLS; i++) {
        expect(game.getObfuscationHint(prob)).toBe(controlHint); // re-running must not change hint
      }
    }
  });

  it('should return a different hint for another game', async () => {
    const track = {
      game: GAME_LONG,
      title: '',
      audio: '',
      cover: '',
      tags: [],
    } satisfies Track;
    const newGame = new GameInstance(`NEW_${INSTANCE_ID}`, HOST);

    await game.selectNextTrack(track);
    await newGame.selectNextTrack(track);

    const controlHint = game.getObfuscationHint(0.5);
    const differentHint = newGame.getObfuscationHint(0.5);

    // This check will always be stable if it succeeds once since the hash function is seeded
    expect(differentHint).not.toBe(controlHint);
  });
});

describe('GameInstance - getTagHint', () => {
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
  });

  it('should return the corresponding tags', async () => {
    const track = {
      game: GAME_A,
      title: '',
      audio: '',
      cover: '',
      tags: [
        {
          type: 'platform',
          value: 'Platform A',
        },
        {
          type: 'release',
          value: '2026',
        },
      ] satisfies Tag[],
    } satisfies Track;
    await game.selectNextTrack(track);
    const hint = game.getTriviaHint();

    expect(hint.length).toBe(2);
    expect(hint[0]).toStrictEqual({
      type: 'platform',
      value: 'Platform A',
    });
    expect(hint[1]).toStrictEqual({
      type: 'release',
      value: '2026',
    });
  });
});

describe('GameInstance - getAnswersHint', () => {
  let game: GameInstance, gameSameId: GameInstance;

  const correctTrack = {
    game: GAME_A,
    title: 'Track A',
    audio: '1',
    cover: '',
    tags: [],
  } satisfies Track;
  const wrongTracks = [
    {
      game: 'Game B',
      title: 'Track B',
      audio: '2',
      cover: '',
      tags: [],
    },
    {
      game: 'Game C',
      title: 'Track C',
      audio: '3',
      cover: '',
      tags: [],
    },
    {
      game: 'Game D',
      title: 'Track D',
      audio: '4',
      cover: '',
      tags: [],
    },
    {
      game: 'Game E',
      title: 'Track E',
      audio: '5',
      cover: '',
      tags: [],
    },
  ] satisfies Track[];
  const allTracks = [correctTrack, ...wrongTracks];

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
    gameSameId = new GameInstance(INSTANCE_ID, HOST);
  });

  it('should return a list of four answers (correct + three wrong)', async () => {
    await game.selectNextTrack(correctTrack);
    const hint = game.getMultipleChoiceHint(allTracks);

    expect(hint.length).toBe(4);
    expect(hint).toContain(GAME_A);

    // Check if hint contains four unique answers
    const uniqueCount = new Set(hint).size;
    expect(uniqueCount).toBe(4);

    // Check if wrong answers are all included in our wrongTracks list
    const wrongTitles = wrongTracks.map(t => t.game);
    const selectedWrongAnswers = hint.filter(title => title !== GAME_A);

    expect(selectedWrongAnswers.length).toBe(3);
    selectedWrongAnswers.forEach(title => {
      expect(wrongTitles).toContain(title);
    });
  });

  it('should return the same list of answers for the same instance_id + solution combination', async () => {
    await game.selectNextTrack(correctTrack);
    await gameSameId.selectNextTrack(correctTrack);

    // run hint generation multiple times to be sure
    for (let i = 0; i < 10; i++) {
      const controlHint = game.getMultipleChoiceHint(allTracks);

      expect(game.getMultipleChoiceHint(allTracks)).toStrictEqual(controlHint); // re-running must not change hint
      expect(gameSameId.getMultipleChoiceHint(allTracks)).toStrictEqual(controlHint);
    }
  });
});

describe('GameInstance - getGlimpseHint', () => {
  let game: GameInstance;

  const dataSourceDir: string = path.join(serverDir, STATIC_FILES_DIR, SAMPLE_DATA_DIR);
  const gameCoverDir: string = path.join(dataSourceDir, GAME_COVERS_DIR);
  let testImagePath: string;

  const testCover = 'test.png';
  const track = {
    game: GAME_A,
    title: 'Track A',
    audio: 'test.mp3',
    cover: testCover,
    tags: [],
  } satisfies Track;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
    setupTempDir(serverDir);

    // Create a minimal test image
    const testImageBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );

    testImagePath = path.join(gameCoverDir, testCover);
    fs.writeFileSync(testImagePath, testImageBuffer);
  });

  afterEach(() => {
    // Clean up temporary test image
    fs.rmSync(path.join(dataSourceDir, 'temp'), { recursive: true, force: true });
    fs.rmSync(testImagePath, { force: true });
  });

  it('should generate a modified JPEG version of the cover image at the beginning of the round', async () => {
    game.setupGame({
      rounds: 3,
      maxGuessTime: 20,
      enabledJokers: new Set([Joker.OBFUSCATION, Joker.MULTIPLE_CHOICE, Joker.GLIMPSE]),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });

    const instanceTempDir = path.join(serverDir, STATIC_FILES_DIR, TEMP_FILES_DIR, game.instanceId);
    // Instance temp dir is automatically created when needed
    expect(fs.existsSync(instanceTempDir)).toBeFalsy();
    await game.selectNextTrack(track);
    expect(fs.existsSync(instanceTempDir)).toBeTruthy();

    // Instance temp dir contains the modified image file with the expected name
    const modifiedImgName = `glimpse_${game.state.round}.jpg`;
    expect(fs.readdirSync(instanceTempDir)).toContain(modifiedImgName);

    // Temp image is different from original image
    const originalImg = fs.readFileSync(
      path.join(serverDir, STATIC_FILES_DIR, SAMPLE_DATA_DIR, GAME_COVERS_DIR, track.cover)
    );
    const modifiedImg = fs.readFileSync(path.join(instanceTempDir, modifiedImgName));
    expect(originalImg).not.toStrictEqual(modifiedImg);
  });

  it('should clean up its own temp directory when the round timer runs out', async () => {
    vi.useFakeTimers();

    game.setupGame({
      rounds: 3,
      maxGuessTime: 10,
      enabledJokers: new Set([Joker.OBFUSCATION, Joker.MULTIPLE_CHOICE, Joker.GLIMPSE]),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });

    const instanceTempDir = path.join(serverDir, STATIC_FILES_DIR, TEMP_FILES_DIR, game.instanceId);
    await game.selectNextTrack(track);
    game.playNextTrack(Date.now());

    expect(fs.existsSync(instanceTempDir)).toBeTruthy();
    expect(fs.readdirSync(instanceTempDir)).toContain(`glimpse_${game.state.round}.jpg`);

    // Instance temp dir was removed after the round timer ran out
    vi.advanceTimersByTime(game.settings.maxGuessTime + 100);
    expect(fs.existsSync(instanceTempDir)).toBeFalsy();

    vi.useRealTimers();
  });

  it('should clean up its own temp directory after the last player has guessed', async () => {
    game.setupGame({
      rounds: 3,
      maxGuessTime: 10,
      enabledJokers: new Set([Joker.OBFUSCATION, Joker.MULTIPLE_CHOICE, Joker.GLIMPSE]),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });

    game.addUser(PLAYER_1);
    game.addUser(PLAYER_2);

    const instanceTempDir = path.join(serverDir, STATIC_FILES_DIR, TEMP_FILES_DIR, game.instanceId);
    await game.selectNextTrack(track);

    expect(fs.existsSync(instanceTempDir)).toBeTruthy();
    expect(fs.readdirSync(instanceTempDir)).toContain(`glimpse_${game.state.round}.jpg`);

    game.submitGuess(PLAYER_1, GAME_A);
    expect(fs.existsSync(instanceTempDir)).toBeTruthy(); // still there
    game.submitGuess(PLAYER_2, GAME_B);

    // Instance temp dir was removed after the last player submitted their guess
    expect(fs.existsSync(instanceTempDir)).toBeFalsy();
  });

  it('should NOT generate a temporary image file if GLIMPSE is not among the enabled jokers', async () => {
    game.setupGame({
      rounds: 3,
      maxGuessTime: 20,
      enabledJokers: new Set([Joker.OBFUSCATION, Joker.MULTIPLE_CHOICE]),
      jokerRule: DEFAULT_JOKER_RULE,
      firstBonusMultiplier: DEFAULT_FIRST_BONUS_MULTIPLIER,
      timeBonus: TimeBonus.LINEAR,
      streakBonusMultiplier: DEFAULT_STREAK_BONUS_MULTIPLIER,
      achievementBonuses: DEFAULT_ACHIEVEMENT_BONUSES,
    });

    const instanceTempDir = path.join(serverDir, STATIC_FILES_DIR, TEMP_FILES_DIR, game.instanceId);
    expect(fs.existsSync(instanceTempDir)).toBeFalsy();

    await game.selectNextTrack(track);
    expect(fs.existsSync(instanceTempDir)).toBeFalsy();
  });
});

describe('GameInstance - pickNewHost', () => {
  let game: GameInstance;

  beforeEach(() => {
    game = new GameInstance(INSTANCE_ID, HOST);
  });

  it('should return false if there are no more registered users', () => {
    game.registeredUsers = new Set();

    const isGameActive = game.pickNewHost();

    expect(isGameActive).toBe(false);
  });

  it('should pick the first available player and return true', () => {
    game.registeredUsers = new Set([PLAYER_1, PLAYER_2]);

    const isGameActive = game.pickNewHost();

    expect(isGameActive).toBe(true);
    expect(game.hostId).toBe(PLAYER_1);
  });
});
