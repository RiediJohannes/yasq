import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

import { gameStatus, isMac, useBackend } from '@globals';

import { getActionKeyLabel } from '../../../utils/helper';
import { defaultReadyState } from '../../../utils/preferences';
import { useKeyboardShortcut } from '../../hooks/useKeyboardShortcut';

// Custom hook to inform the backend about the user's ready status
export const useReadyButtonLogic = () => {
  const backend = useBackend();
  const [hasInteracted, setHasInteracted] = useState(false);

  const currentReadyState = gameStatus.value.readyPlayers.includes(backend.userId);
  const currentDefaultSetting = defaultReadyState.value;

  // Notify server about initial ready state on component mount
  useEffect(() => {
    // Check signal once but do not subscribe to changes
    const serverReady = gameStatus.peek().readyPlayers.includes(backend.userId);

    if (!hasInteracted && currentDefaultSetting !== serverReady) {
      void backend.updateReadyStatus(currentDefaultSetting);
    }
  }, [backend, currentDefaultSetting]);

  const handleReady = async (): Promise<void> => {
    setHasInteracted(true);
    await backend.updateReadyStatus(!currentReadyState);
  };

  return { isReady: currentReadyState, hasInteracted, handleReady };
};

interface ReadyButtonProps {
  isHost?: boolean;
  promptText?: string;
}

export const ReadyButton = ({ promptText }: ReadyButtonProps): JSX.Element => {
  const { isReady, hasInteracted, handleReady } = useReadyButtonLogic();

  const isFinalRound = gameStatus.value.state.round >= gameStatus.value.settings.rounds;

  useKeyboardShortcut({ key: 'R', altKey: !isMac, metaKey: isMac }, () => {
    void handleReady();
  });

  return (
    <div className="shortcut-badge-btn-wrapper">
      <button
        type="button"
        id="btn-ready"
        className={`ready-btn ${isReady ? 'ready' : ''} ${hasInteracted ? 'interacted' : ''}`}
        onClick={handleReady}
      >
        {isReady
          ? "I'm Ready! ✅"
          : promptText
            ? promptText
            : isFinalRound
              ? 'Ready for Final Results'
              : 'Ready for Next Round'}
      </button>
      <span className="shortcut-badge">
        <kbd>{getActionKeyLabel(isMac)}</kbd>+<kbd>R</kbd>
      </span>
    </div>
  );
};
