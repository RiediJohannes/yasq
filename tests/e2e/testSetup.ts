import { test as base, expect } from '@playwright/test';

import { BackendApiFacade } from '@yasq/client/src/backend/apiFacade';

import type { Player } from '../utils/helper';
import { generatePlayers } from '../utils/helper';
import { TestBackendApi } from '../utils/testApi';
import { GameSettingsModal } from './pages/components/GameSettingsModal';
import { Header } from './pages/components/Header';
import { HowToPlayModal } from './pages/components/HowToPlayModal';
import { Sidebar } from './pages/components/Sidebar';
import { UserSettingsModal } from './pages/components/UserSettingsModal';
import { FinalResultsPage } from './pages/FinalResultsPage';
import { HostReviewPage } from './pages/HostReviewPage';
import { LobbyPage } from './pages/LobbyPage';
import { PlayingPage } from './pages/PlayingPage';
import { RoundResultsPage } from './pages/RoundResultsPage';
import { SetupPage } from './pages/SetupPage';
import { TrackSelectionPage } from './pages/TrackSelectionPage';

type GameOptions = {
  sessionConfig: {
    playerCount?: number;
    userIndex?: number; // 0 for host, 1+ for regular players
    sessionData?: Record<string, any>;
  };
};

type ClientOptions = {
  /** Switches the user currently logged in on the YASQ client to change the perspective we see through the web app. */
  switchUser: (userIndex: number) => Promise<void>;
};

type GameFixtures = {
  session: {
    players: Player[];
    /** API for server-side dev functionality to change the state of the current session. */
    api: TestBackendApi;
    /** Client-side dev functionality to change the state of the current session. */
    client: ClientOptions;
  };
  setupPage: SetupPage;
  lobbyPage: LobbyPage;
  trackSelectionPage: TrackSelectionPage;
  playingPage: PlayingPage;
  hostReviewPage: HostReviewPage;
  roundResultsPage: RoundResultsPage;
  finalResultsPage: FinalResultsPage;
  sidebar: Sidebar;
  header: Header;
  userSettingsModal: UserSettingsModal;
  howToPlayModal: HowToPlayModal;
  gameSettingsModal: GameSettingsModal;
};

export const test = base.extend<GameOptions & GameFixtures>({
  sessionConfig: [{ playerCount: 3, userIndex: 0 }, { option: true }],
  session: [
    async ({ page, sessionConfig }, use, testInfo) => {
      const instanceId = `test-instance-${testInfo.testId}`;
      const players = generatePlayers(sessionConfig.playerCount ?? 3);
      const userIndex = sessionConfig.userIndex ?? 0;
      const user = players[userIndex];

      await page.addInitScript(
        ({ allPlayers, user, instanceId }) => {
          window.__MOCK_PARTICIPANTS__ = allPlayers;
          window.__MOCK_USER_ID__ = user.id;
          window.__MOCK_USER_NAME__ = user.username;
          window.__MOCK_INSTANCE_ID__ = instanceId;
        },
        { allPlayers: players, user, instanceId }
      );

      BackendApiFacade.BASE_URL = 'http://localhost:3001';
      const api = new TestBackendApi(instanceId);

      // Deep-clone to avoid mutations of the sessionData object affecting other tests
      const sessionData = sessionConfig.sessionData ? structuredClone(sessionConfig.sessionData) : { instanceId };

      sessionData.instanceId = instanceId;

      await api.setupSession(players, sessionData.state, sessionData);
      await page.goto('/?mock=true');

      // Function to switch user and reload the page
      const switchUser = async (targetIndex: number) => {
        const targetUser = players[targetIndex];
        await page.addInitScript(u => {
          window.__MOCK_USER_ID__ = u.id;
          window.__MOCK_USER_NAME__ = u.username;
        }, targetUser);

        await page.goto('/?mock=true');
        await expect(page.locator('main')).toBeVisible();
      };
      const clientTools = { switchUser };

      // Provide players and dev tools to tests
      await use({ players, api, client: clientTools });

      // Teardown
      await api.deleteSession();
    },
    { auto: true },
  ],
  setupPage: async ({ page }, use) => use(new SetupPage(page)),
  lobbyPage: async ({ page }, use) => use(new LobbyPage(page)),
  trackSelectionPage: async ({ page }, use) => use(new TrackSelectionPage(page)),
  playingPage: async ({ page }, use) => use(new PlayingPage(page)),
  hostReviewPage: async ({ page }, use) => use(new HostReviewPage(page)),
  roundResultsPage: async ({ page }, use) => use(new RoundResultsPage(page)),
  finalResultsPage: async ({ page }, use) => use(new FinalResultsPage(page)),
  sidebar: async ({ page }, use) => use(new Sidebar(page)),
  header: async ({ page }, use) => use(new Header(page)),
  userSettingsModal: async ({ page }, use) => use(new UserSettingsModal(page)),
  howToPlayModal: async ({ page }, use) => use(new HowToPlayModal(page)),
  gameSettingsModal: async ({ page }, use) => use(new GameSettingsModal(page)),
});

export { expect };
