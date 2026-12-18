import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';

import { participants, useBackend } from '@globals';
import { capitalize, getAvatarUrl, getDisplayName, LogLevel } from '@yasq/shared';

import { RadioGroup } from '@components/controls/RadioGroup';
import { DiscordAvatar } from '@components/data/DiscordAvatar';
import { ALL_JOKER_ICONS } from '@components/data/Icons';
import { LoadingSpinner } from '@components/data/LoadingSpinner';
import { NonDraggableImg } from '@components/data/NonDraggableImg';
import { TooltipDiv } from '@components/layout/Tooltip';

import type { ReviewDataViewModel } from '../../common/types';
import { findUser } from '../../utils/helper';

export const HostReviewView = ({ isHost }: { isHost: boolean }): JSX.Element => {
  const backend = useBackend();
  const reviewData = useSignal<ReviewDataViewModel | null>(null);
  const corrections = useSignal<Record<string, number>>({});

  useEffect(() => {
    if (isHost) {
      backend
        .getGuesses()
        .then((data: any) => {
          reviewData.value = data;
          // Pre-populate corrections with 0 (Wrong) for everyone who guessed
          const initial: Record<string, number> = {};
          Object.keys(data.guesses).forEach(uid => (initial[uid] = 0));
          corrections.value = initial;
        })
        .catch(async reason => {
          try {
            await backend.logToServer(
              LogLevel.ERROR,
              `Failed to retrieve guesses on HostReviewView! Reason: ${reason}`
            );
          } catch (logError) {
            console.error('Could not log to server:', logError, reason);
          }
        });
    }
  }, [isHost]);

  if (!isHost) {
    return (
      <div
        id="results"
        className="centered"
      >
        <h2>Waiting for host to review answers...</h2>
      </div>
    );
  }

  if (!reviewData.value) {
    return <LoadingSpinner />;
  }

  const handleSubmit = async (e: MouseEvent): Promise<void> => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    await backend.submitRoundResults(corrections.value);
  };

  return (
    <div
      id="results"
      className="centered"
    >
      <div className="card-container">
        <h2>Correct Answer</h2>
        <hr className="divider" />
        <div className="track-details">
          <NonDraggableImg
            src={reviewData.value.gameCover || '/default.svg'}
            alt={`Cover of ${reviewData.value.answer}`}
            onError={e => {
              (e.currentTarget as HTMLImageElement).src = '/default.svg';
            }}
          />
          <div>
            <p>
              <strong>{reviewData.value.answer}</strong>
            </p>
            {reviewData.value.trackTitle && (
              <p>
                <i>{reviewData.value.trackTitle}</i>
              </p>
            )}
            {reviewData.value.tags.length > 0 && (
              <div className="tags-container left">
                {reviewData.value.tags.map(tag => (
                  <TooltipDiv
                    key={tag.type}
                    text={capitalize(tag.type)}
                    className="tag-badge"
                  >
                    <span>{tag.value}</span>
                  </TooltipDiv>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div id="guess-list">
        {Object.entries(reviewData.value.guesses).map(([userId, guess]) => {
          const user = findUser(participants.value, userId);
          const displayName = user ? getDisplayName(user) : 'Unknown';
          const avatarUrl = user ? getAvatarUrl(user) : '';

          return (
            <div
              key={userId}
              className="guess-item"
            >
              <div className="user-info">
                <DiscordAvatar
                  src={avatarUrl}
                  userName={displayName}
                />
                <span className="username">{displayName}</span>
                <span className="correction-guess guess-text">{guess.text}</span>
                {guess.jokers?.map(joker => {
                  const JokerIcon = ALL_JOKER_ICONS.find(icon => icon.jokerType === joker);
                  const tooltipId = `${joker.toLowerCase()}-${userId}`;

                  return JokerIcon ? (
                    <TooltipDiv
                      key={tooltipId}
                      id={tooltipId}
                      text={capitalize(JokerIcon.jokerType)}
                      className="joker-indicator"
                      role="img"
                    >
                      <JokerIcon />
                    </TooltipDiv>
                  ) : null;
                })}
              </div>

              <RadioGroup
                name={`score-${userId}`}
                value={corrections.value[userId]}
                onChange={val => {
                  corrections.value = { ...corrections.value, [userId]: val };
                }}
                options={[
                  { label: 'Wrong', value: 0, className: 'wrong', id: `wrong-${userId}` },
                  { label: 'Partial', value: 0.5, className: 'partial', id: `partial-${userId}` },
                  { label: 'Correct', value: 1, className: 'correct', id: `correct-${userId}` },
                ]}
              />
            </div>
          );
        })}
      </div>

      {reviewData.value.timedOut.length > 0 && (
        <div className="timed-out-section">
          <p>
            No Guess submitted:{' '}
            {reviewData.value.timedOut
              .map(id => {
                const user = findUser(participants.value, id);
                return user ? getDisplayName(user) : 'Unknown';
              })
              .join(', ')}
          </p>
        </div>
      )}

      <button
        type="button"
        id="btn-submit-reviewed-results"
        onClick={handleSubmit}
      >
        Submit Reviewed Results
      </button>
    </div>
  );
};
