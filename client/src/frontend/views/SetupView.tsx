import { useSignal } from '@preact/signals';
import type { JSX, TargetedEvent } from 'preact';

import { audioPlayer, gameStatus, useBackend } from '@globals';
import type { AchievementBonuses, GameSettings, JokerRule, TimeBonus } from '@yasq/shared';
import {
  DEFAULT_ENABLED_JOKERS,
  DEFAULT_JOKER_RULE,
  DEFAULT_MAX_GUESS_TIME,
  DEFAULT_ROUNDS,
  DefaultJokerBudget,
  FirstBonusMultiplier,
  Joker,
  JokerUsageLimitation,
  JokerUsageScheme,
  StreakBonusMultiplier,
  sortByEnumOrder,
} from '@yasq/shared';

import { AchievementBonusSettingsPanel } from '@views/nested/AchievementBonusSettings';

import { HostTransferDropdown } from '@components/controls/HostTransferDropdown';
import { RadioGroup } from '@components/controls/RadioGroup';
import { ALL_JOKER_ICONS } from '@components/data/Icons';
import { TimeBonusPlot } from '@components/data/TimeBonusPlot';
import { WithTooltip } from '@components/layout/Tooltip';

import { HOST_TIME_BONUS_LABELS } from '../../common/constants';
import type { TOptionalTimeBonus } from '../../common/types';
import { OptionalTimeBonus } from '../../common/types';
import { formatBonusMultiplier } from '../../utils/helper';
import { useTimeBonusSamples } from '../hooks/useTimeBonusSamples';

export const SetupView = ({ isHost }: { isHost: boolean }): JSX.Element => {
  const backend = useBackend();
  const roundCount = useSignal(gameStatus.value.settings.rounds || DEFAULT_ROUNDS);
  const maxGuessTime = useSignal(
    gameStatus.value.settings.maxGuessTime ? gameStatus.value.settings.maxGuessTime / 1000 : DEFAULT_MAX_GUESS_TIME
  );
  const isSubmitting = useSignal(false);
  const isAdvancedOpen = useSignal(false);
  const firstBonusMultiplier = useSignal<FirstBonusMultiplier>(
    gameStatus.value.settings.firstBonusMultiplier || FirstBonusMultiplier.OFF
  );
  const streakBonusMultiplier = useSignal<StreakBonusMultiplier>(
    gameStatus.value.settings.streakBonusMultiplier || StreakBonusMultiplier.OFF
  );

  const achievementBonuses = useSignal<AchievementBonuses | null>(gameStatus.value.settings.achievementBonuses ?? null);

  const activeJokers = useSignal<Set<Joker>>(
    new Set(gameStatus.value.settings.enabledJokers ?? DEFAULT_ENABLED_JOKERS)
  );

  const selectedBonus = useSignal<TOptionalTimeBonus>(gameStatus.value.settings.timeBonus ?? OptionalTimeBonus.NONE);
  const jokerRule = useSignal<JokerRule>(gameStatus.value.settings.jokerRule ?? DEFAULT_JOKER_RULE);

  const { timeBonusSamples, isLoading } = useTimeBonusSamples();

  const activeTimeBonusSample =
    selectedBonus.value !== OptionalTimeBonus.NONE
      ? timeBonusSamples.value.get(selectedBonus.value as TimeBonus)
      : null;

  const toggleJoker = (type: Joker): void => {
    const updatedJokerSet = new Set(activeJokers.value);
    if (updatedJokerSet.has(type)) {
      updatedJokerSet.delete(type);
    } else {
      updatedJokerSet.add(type);
    }
    activeJokers.value = updatedJokerSet;
  };

  const selectTimeBonus = (e: TargetedEvent<HTMLSelectElement, Event>): void => {
    selectedBonus.value = (e.target as HTMLSelectElement).value as TOptionalTimeBonus;
  };

  const selectJokerScheme = (e: TargetedEvent<HTMLSelectElement, Event>) => {
    const scheme = e.currentTarget.value as JokerUsageScheme;
    const currentRule = jokerRule.value;

    jokerRule.value =
      scheme === JokerUsageScheme.BUDGET
        ? {
            scheme,
            usesPerRound: currentRule.usesPerRound,
            budget: currentRule.scheme === JokerUsageScheme.BUDGET ? currentRule.budget : DefaultJokerBudget,
          }
        : {
            scheme,
            usesPerRound: currentRule.usesPerRound,
          };
  };

  const selectJokerUsesPerRound = (e: TargetedEvent<HTMLSelectElement, Event>) => {
    jokerRule.value = {
      ...jokerRule.value,
      usesPerRound: e.currentTarget.value as JokerUsageLimitation,
    };
  };

  const handleConfirmSettings = async () => {
    isSubmitting.value = true;

    const currentSettings: GameSettings<Joker[]> = {
      rounds: roundCount.value,
      maxGuessTime: maxGuessTime.value,
      enabledJokers: [...activeJokers.value].sort(sortByEnumOrder(Joker)),
      jokerRule: jokerRule.value,
      firstBonusMultiplier: firstBonusMultiplier.value,
      timeBonus: selectedBonus.value === OptionalTimeBonus.NONE ? null : selectedBonus.value,
      streakBonusMultiplier: streakBonusMultiplier.value,
      achievementBonuses: achievementBonuses.value,
    };

    try {
      await backend.setupGame(currentSettings);
    } catch (e) {
      console.error('Setup failed:', e);
    }

    isSubmitting.value = false;
  };

  audioPlayer.pause();
  audioPlayer.src = '';

  return (
    <div className="view-container centered">
      <div
        className="logo"
        role="img"
        aria-label="YASQ logo"
      />

      {!isHost ? (
        <div id="waiting-setup-msg">
          <h2>Waiting for host to setup game...</h2>
        </div>
      ) : (
        <div
          className="card-container"
          id="host-settings"
        >
          <h2>Game Setup</h2>
          <hr className="divider" />
          <label className="setting-item">
            <span>Number of Rounds</span>
            <input
              type="number"
              id="rounds-input"
              min="1"
              max="20"
              value={roundCount.value}
              onInput={e => (roundCount.value = e.currentTarget.valueAsNumber)}
            />
          </label>
          <label className="setting-item">
            <span>Guess Time (sec)</span>
            <input
              type="number"
              id="guess-time-input"
              min="10"
              max="120"
              value={maxGuessTime.value}
              onInput={e => (maxGuessTime.value = e.currentTarget.valueAsNumber)}
            />
          </label>

          <fieldset className="inputs-group">
            <legend className="setting-item">
              <span>Active Jokers</span>
            </legend>
            <div className="joker-config-row">
              {ALL_JOKER_ICONS.map(Icon => {
                const isActive = activeJokers.value.has(Icon.jokerType);

                const jokerName = Icon.jokerType
                  .toLowerCase()
                  .split('_')
                  .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                  .join(' ');

                return (
                  <WithTooltip text={jokerName}>
                    <button
                      key={Icon.jokerType}
                      type="button"
                      id={`config-${Icon.jokerType.toLowerCase().replace(/_/g, '-')}`}
                      className={`joker-config-btn ${isActive ? 'active' : 'inactive'}`}
                      onClick={() => toggleJoker(Icon.jokerType)}
                    >
                      <Icon />
                    </button>
                  </WithTooltip>
                );
              })}
            </div>
          </fieldset>

          <div className="advanced-settings-section">
            <button
              type="button"
              id="advanced-settings-btn"
              className="toggle-btn advanced-settings-btn"
              onClick={() => (isAdvancedOpen.value = !isAdvancedOpen.value)}
            >
              <span>Advanced Settings</span>
              <span className={`arrow-indicator ${isAdvancedOpen.value ? 'open' : ''}`} />
            </button>

            {isAdvancedOpen.value && (
              <div
                id="advanced-settings"
                className="advanced-content-panel"
              >
                <div className="setting-item">
                  <span>Joker Usage Scheme</span>
                  <select
                    id="joker-usage-game-select"
                    value={jokerRule.value.scheme}
                    onChange={selectJokerScheme}
                  >
                    <option value={JokerUsageScheme.CLASSIC}>Classic (each joker once)</option>
                    <option value={JokerUsageScheme.BUDGET}>Budget</option>
                  </select>
                  {jokerRule.value.scheme === JokerUsageScheme.BUDGET && (
                    <>
                      <label
                        className="setting-item"
                        htmlFor="joker-budget-input"
                      >
                        <span>Joker Point Budget</span>
                        <input
                          id="joker-budget-input"
                          type="number"
                          min="0"
                          step="1"
                          value={jokerRule.value.budget}
                          onInput={e => {
                            if (jokerRule.value.scheme === JokerUsageScheme.BUDGET) {
                              jokerRule.value = {
                                ...jokerRule.value,
                                budget: e.currentTarget.valueAsNumber,
                              };
                            }
                          }}
                        />
                      </label>
                      <p className="info-message">
                        Each joker costs 1 point the first time, 2 the second time, and so on.
                      </p>
                    </>
                  )}
                </div>

                <div className="setting-item">
                  <span>Joker Uses Per Round</span>
                  <select
                    id="joker-usage-round-select"
                    value={jokerRule.value.usesPerRound}
                    onChange={selectJokerUsesPerRound}
                  >
                    <option value={JokerUsageLimitation.SINGLE}>One joker per round</option>
                    <option value={JokerUsageLimitation.MULTIPLE}>Multiple different jokers per round</option>
                  </select>
                </div>

                <div className="setting-item">
                  <span>Time Bonus</span>
                  <select
                    id="time-bonus-select"
                    value={selectedBonus.value}
                    onChange={selectTimeBonus}
                  >
                    {Object.values(OptionalTimeBonus).map(value => (
                      <option
                        key={value}
                        value={value}
                      >
                        {HOST_TIME_BONUS_LABELS[value]}
                      </option>
                    ))}
                  </select>
                  {isLoading.value ? (
                    <p className="info-message time-bonus-loading">Loading sample data...</p>
                  ) : (
                    <TimeBonusPlot
                      currentPlayer={null}
                      participants={activeTimeBonusSample?.participants || []}
                      data={activeTimeBonusSample?.timeBonusSummary ?? null}
                    />
                  )}
                </div>

                <div className="setting-item">
                  <span>First Correct Answer Bonus</span>
                  <RadioGroup
                    groupId="first-bonus-group"
                    name="first-bonus"
                    value={firstBonusMultiplier.value}
                    onChange={val => {
                      firstBonusMultiplier.value = val;
                    }}
                    options={Object.values(FirstBonusMultiplier)
                      .filter((val): val is number => typeof val === 'number')
                      .map(val => ({
                        label: formatBonusMultiplier(val),
                        value: val,
                      }))}
                  />
                </div>

                <div className="setting-item">
                  <span>Streak Bonus</span>
                  <RadioGroup
                    groupId="streak-bonus-group"
                    name="streak-bonus"
                    value={streakBonusMultiplier.value}
                    onChange={val => {
                      streakBonusMultiplier.value = val;
                    }}
                    options={Object.values(StreakBonusMultiplier)
                      .filter((val): val is number => typeof val === 'number')
                      .map(val => ({
                        label: formatBonusMultiplier(val),
                        value: val,
                      }))}
                  />
                </div>

                <div className="setting-item">
                  <span>Achievement Bonus</span>
                  <AchievementBonusSettingsPanel
                    settingsSignal={achievementBonuses}
                    rules={gameStatus.value.achievementBonusRules}
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            id="btn-start"
            disabled={isSubmitting.value}
            onClick={handleConfirmSettings}
          >
            {isSubmitting.value ? 'Saving...' : 'Confirm'}
          </button>

          <hr className="divider" />
          <div className="setting-group">
            <HostTransferDropdown />
          </div>
        </div>
      )}
    </div>
  );
};
