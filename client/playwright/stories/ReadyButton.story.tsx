import { useState } from 'preact/hooks';

import { BackendContext, gameStatus } from '@globals';

import { ReadyButton } from '@components/controls/ReadyButton';

import { defaultReadyState } from '../../src/utils/preferences';

interface ReadyButtonStoryProps {
  initialDefaultReady?: boolean;
  initialServerReady?: boolean;
  round?: number;
  totalRounds?: number;
  promptText?: string;
}

const TEST_USER_ID = 'player-1';

const ReadyButtonStory = ({
  initialDefaultReady = false,
  initialServerReady = false,
  round = 1,
  totalRounds = 5,
  promptText,
}: ReadyButtonStoryProps) => {
  const [apiCalls, setApiCalls] = useState<boolean[]>([]);

  // Initialize global signals with test scenario values
  useState(() => {
    defaultReadyState.value = initialDefaultReady;
    gameStatus.value = {
      ...gameStatus.peek(),
      readyPlayers: initialServerReady ? [TEST_USER_ID] : [],
      state: { ...gameStatus.peek().state, round },
      settings: { ...gameStatus.peek().settings, rounds: totalRounds },
    };
  });

  // Mock backend to record and respond to ready requests
  const mockBackend = {
    userId: TEST_USER_ID,
    updateReadyStatus: async (ready: boolean) => {
      setApiCalls(prev => [...prev, ready]); // record call

      // Update readyPlayers
      const currentPlayers = gameStatus.peek().readyPlayers;
      const nextPlayers = ready
        ? Array.from(new Set([...currentPlayers, TEST_USER_ID]))
        : currentPlayers.filter(id => id !== TEST_USER_ID);

      gameStatus.value = {
        ...gameStatus.peek(),
        readyPlayers: nextPlayers,
      };
    },
  };

  return (
    <BackendContext.Provider value={mockBackend as any}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', alignItems: 'center' }}>
        <ReadyButton promptText={promptText} />

        <button
          type="button"
          id="toggle-settings-btn"
          onClick={() => {
            defaultReadyState.value = !defaultReadyState.value;
          }}
        >
          Toggle Default Setting
        </button>

        <div>
          <span style={{ marginRight: '1rem' }}>Player state:</span>
          <output id="server-ready">{JSON.stringify(gameStatus.peek().readyPlayers.includes(TEST_USER_ID))}</output>
        </div>
        <div>
          <span style={{ marginRight: '1rem' }}>Backend calls:</span>
          <output id="api-calls">{JSON.stringify(apiCalls)}</output>
        </div>

        <div>
          <span style={{ marginRight: '1rem' }}>
            <code>defaultReadyState</code>:
          </span>
          <output id="default-ready-state">{JSON.stringify(defaultReadyState.value)}</output>
        </div>
      </div>
    </BackendContext.Provider>
  );
};

export const DefaultUnready = () => <ReadyButtonStory initialDefaultReady={false} />;
export const DefaultReady = () => <ReadyButtonStory initialDefaultReady={true} />;
export const DefaultReadyServerReady = () => (
  <ReadyButtonStory
    initialDefaultReady={true}
    initialServerReady={true}
  />
);

export const FinalRound = () => (
  <ReadyButtonStory
    initialDefaultReady={false}
    round={5}
    totalRounds={5}
  />
);

export const CustomPrompt = () => (
  <ReadyButtonStory
    initialDefaultReady={false}
    promptText="Start Game"
  />
);
