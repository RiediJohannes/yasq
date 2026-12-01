import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';

import {
  capitalize,
  Fallible,
  getAvatarUrl,
  getDisplayName,
  Participant,
  RoundDataDto,
  RoundResultDto,
  Tag,
} from '@yasq/shared';
import { gameStatus, participants, useBackend } from '@globals';

import { NonDraggableImg } from '@components/data/NonDraggableImg';
import { RoundBubblesGroup } from '@components/data/RoundBubble';
import { PointsCalculationTable } from '@components/data/PointsCalculationTable';
import { RollingNumber } from '@components/data/RollingNumber';
import { DiscordAvatar } from '@components/data/DiscordAvatar';
import { TimeBonusPlot } from '@components/data/TimeBonusPlot';
import { ReadyButton } from '@components/controls/ReadyButton';
import { TooltipDiv } from '@components/layout/Tooltip';
import { LoadingSpinner } from '@components/data/LoadingSpinner';

import { findUser } from '../../utils/helper';
import { alwaysShowScoreDetails } from '../../utils/preferences';

export const RoundResultsView = ({ isHost }: { isHost: boolean }) => {
  const backend = useBackend();
  const roundData = useSignal<Fallible<RoundDataDto> | null>(null);
  const isPointsDetailsOpen = useSignal(false);

  const forceShowScoreDetails = alwaysShowScoreDetails.value;
  const isScoreDetailsOpen = forceShowScoreDetails || isPointsDetailsOpen.value;

  const isFinalRound = gameStatus.value.state.round >= gameStatus.value.settings.rounds;
  const hasTimeBonus = !!gameStatus.value.settings.timeBonus;

  useEffect(() => {
    backend
      .getRoundResults()
      .then((data: Fallible<RoundDataDto>) => {
        roundData.value = data;
      })
      .catch(_ => {
        roundData.value = { error: 'SERVER_ERROR' } as Fallible<RoundDataDto>;
      });
  }, [isHost]);

  // Logic for the Host's "Next Round" button
  const playersExcludingHost = participants.value.filter(p => p.id !== gameStatus.value.hostId);
  const currentPlayer = findUser(participants.value, backend.userId);
  const readyCount = gameStatus.value.readyPlayers.length;
  const allPlayersReady =
    playersExcludingHost.length > 0 && playersExcludingHost.every(p => gameStatus.value.readyPlayers.includes(p.id));

  const handleNextRound = async () => {
    await backend.startNextRound();
  };

  if (!roundData.value) {
    return <LoadingSpinner />;
  }

  if (!roundData.value.ok) {
    return (
      <div
        id="results"
        className="centered"
      >
        <h2>Results Unavailable</h2>
        <p className="error-text">
          {roundData.value.error === 'SERVER_ERROR' ? 'A server error occurred.' : 'An unexpected error occurred.'}
        </p>
        <ReadyButton />
      </div>
    );
  }

  const results: RoundResultDto[] = roundData.value.result || [];
  const userResult = results[0];
  const score = userResult?.scoreValue || 0;
  const needsScoreDetails = userResult && (hasTimeBonus || userResult.points > 0);

  // Determine status class and message
  const { statusClass, statusMessage } = (() => {
    if (score === 1) return { statusClass: 'correct', statusMessage: 'Correct! 🎉' };
    if (score > 0) return { statusClass: 'partial', statusMessage: 'So close! 🧗' };
    return { statusClass: 'incorrect', statusMessage: 'Incorrect. 😢' };
  })();

  const correctPlayerIds = roundData.value?.correctPlayers || [];
  const correctParticipants: Participant[] = correctPlayerIds.map(id => findUser(participants.value, id));

  const lostStreaks = roundData.value.lostStreaks ? Object.entries(roundData.value.lostStreaks) : [];
  const lostStreaksListHtml = lostStreaks.length > 0 && (
    <div
      id="lost-streaks"
      className="inline-players"
    >
      <span className="inline-players-label">Lost Streaks ({lostStreaks.length}):</span>
      <div className="inline-players-list">
        {lostStreaks
          .sort(([_uidA, streakA], [_uidB, streakB]) => streakB - streakA)
          .map(([userId, streak]) => {
            const participant = findUser(participants.value, userId);

            return (
              <DiscordAvatar
                src={getAvatarUrl(participant)}
                userName={getDisplayName(participant)}
                streak={streak}
                hasTooltip={true}
              />
            );
          })}
      </div>
    </div>
  );

  return (
    <div
      id="results"
      className="centered"
    >
      <div className="card-container">
        <h2>Results</h2>
        <hr className="divider" />

        <div className="track-details">
          <NonDraggableImg
            src={roundData.value.gameCover || '/default.svg'}
            alt={`Cover of ${roundData.value.correctAnswer}`}
            onError={e => {
              (e.currentTarget as HTMLImageElement).src = '/default.svg';
            }}
          />
          <div>
            <p>
              <strong>{roundData.value.correctAnswer}</strong>
            </p>
            <p>
              <i>{roundData.value.trackTitle}</i>
            </p>
            <div
              id="tags"
              className="tags-container left"
            >
              {roundData.value.tags.map((tag: Tag) => (
                <TooltipDiv
                  text={capitalize(tag.type)}
                  className="tag-badge"
                >
                  <span key={tag.type}>{tag.value}</span>
                </TooltipDiv>
              ))}
            </div>
          </div>
        </div>

        <hr className="divider" />

        {isHost ? (
          <>
            <div>
              {results
                .filter((res: RoundResultDto) => res.points !== null)
                .map((res: RoundResultDto) => {
                  const user = findUser(participants.value, res.userId!);

                  return (
                    <div
                      key={res.userId}
                      className="player-result"
                    >
                      <DiscordAvatar
                        src={getAvatarUrl(user)}
                        userName={getDisplayName(user)}
                      />
                      <div className="name">{getDisplayName(user)}</div>

                      <div className="round-result-box">
                        <RoundBubblesGroup
                          rounds={[res]}
                          userId={res.userId!}
                        />
                        <span className="time-display">{res.time!.toFixed(1)}s</span>
                      </div>
                    </div>
                  );
                })}
              {lostStreaks.length > 0 && <div className="host-round-summary">{lostStreaksListHtml}</div>}
            </div>
            {hasTimeBonus && (
              <>
                <hr className="divider" />
                <div id="host-details">
                  <div className="host-details-panel">
                    <h3 className="section-heading time-bonus-heading">Time bonus calculation:</h3>
                    <div className="center-box">
                      <TimeBonusPlot
                        currentPlayer={currentPlayer}
                        participants={participants.value}
                        data={roundData.value.summary?.timeBonusSummary ?? null}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          <div
            id="own-results"
            className="own-results"
          >
            <div className="general-results">
              {userResult ? (
                <>
                  <p className={`user-guess-result ${statusClass}`}>{statusMessage}</p>
                  <div className="user-evaluation">
                    <div className="user-guess-wrapper">
                      <span className="guess-label">Your guess:</span>
                      <span
                        id="guess"
                        className="user-guess guess-text"
                      >
                        {userResult?.guess || 'No guess submitted'}
                      </span>
                    </div>
                    <div
                      id="score"
                      className="points-bubble"
                    >
                      <RollingNumber target={userResult?.points || 0} /> pt.
                    </div>
                  </div>
                </>
              ) : (
                <p className="info-message leaderboard-absent-message">
                  You were not in the leaderboard for this round.
                </p>
              )}

              <div
                id="correct-players"
                className="inline-players"
              >
                <span className="inline-players-label">Correct players ({correctParticipants.length}):</span>
                <div className="inline-players-list">
                  {correctParticipants.length === 0 ? (
                    <span className="inline-players-empty">Nobody got it fully correct!</span>
                  ) : (
                    correctParticipants.map((p: Participant) => (
                      <DiscordAvatar
                        src={getAvatarUrl(p)}
                        userName={getDisplayName(p)}
                        hasTooltip={true}
                      />
                    ))
                  )}
                </div>
              </div>

              {lostStreaksListHtml}

              {hasTimeBonus && !userResult && (
                <div id="host-details">
                  <hr className="divider" />
                  <div className="host-details-panel">
                    <h3 className="section-heading time-bonus-heading">Time bonus calculation:</h3>
                    <div className="center-box">
                      <TimeBonusPlot
                        currentPlayer={currentPlayer}
                        participants={participants.value}
                        data={roundData.value.summary?.timeBonusSummary ?? null}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {needsScoreDetails && (
              <>
                {forceShowScoreDetails && <hr className="divider dashed" />}

                <div
                  id="score-details"
                  className={`${isScoreDetailsOpen ? 'open' : 'closed'} ${forceShowScoreDetails ? 'forced' : 'manual'}`}
                >
                  {/* Button to show/hide score details */}
                  {!forceShowScoreDetails && (
                    <button
                      type="button"
                      id="score-details-btn"
                      className="toggle-btn score-details-btn"
                      onClick={() => (isPointsDetailsOpen.value = !isPointsDetailsOpen.value)}
                    >
                      <span>{isPointsDetailsOpen.value ? 'Hide score details' : 'See score details'}</span>
                      <span className={`arrow-indicator ${isPointsDetailsOpen.value ? 'open' : ''}`} />
                    </button>
                  )}

                  {isScoreDetailsOpen && (
                    <div className="score-details-panel">
                      {userResult.points > 0 && (
                        <>
                          <h3 className="section-heading points-table-heading">Points calculation:</h3>
                          <div className="center-box">
                            <PointsCalculationTable
                              baseMultiplier={userResult?.scoreValue}
                              awardedBonuses={userResult?.awardedBonuses || []}
                            />
                          </div>
                          <hr className="divider" />
                        </>
                      )}
                      {hasTimeBonus && (
                        <>
                          <h3 className="section-heading time-bonus-heading">Time bonus calculation:</h3>
                          <div className="center-box">
                            <TimeBonusPlot
                              currentPlayer={currentPlayer}
                              participants={participants.value}
                              data={roundData.value.summary?.timeBonusSummary ?? null}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {isHost ? (
        <button
          id="btn-next-round"
          disabled={!allPlayersReady}
          onClick={handleNextRound}
        >
          {allPlayersReady
            ? isFinalRound
              ? 'Show Final Results'
              : 'Next Round'
            : `Waiting... (${readyCount}/${playersExcludingHost.length})`}
        </button>
      ) : (
        <ReadyButton />
      )}
    </div>
  );
};
