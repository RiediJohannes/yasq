import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';

export class ReadyButtonStory {
  readonly component: Locator;
  readonly readyButton: Locator;

  readonly settingsToggle: Locator;
  readonly serverReady: Locator;
  readonly apiCalls: Locator;
  readonly defaultReadyState: Locator;

  constructor(component: Locator) {
    this.component = component;
    this.readyButton = component.locator('#btn-ready');

    this.settingsToggle = component.locator('#toggle-settings-btn');
    this.serverReady = component.locator('#server-ready');
    this.apiCalls = component.locator('#api-calls');
    this.defaultReadyState = component.locator('#default-ready-state');
  }
}

const readyClassRegex = /(?:^|\s)ready(?:\s|$)/;
const interactedClassRegex = /\binteracted\b/;

test.describe('ReadyButton - General', () => {
  test('should toggle ready state on server and button style on manual click', async ({ mount }) => {
    const component = await mount('ReadyButton/DefaultUnready');
    const story = new ReadyButtonStory(component);

    await expect(story.serverReady).toHaveText('false');
    await expect(story.readyButton).toHaveText('Ready for Next Round');
    await expect(story.readyButton).not.toHaveClass(readyClassRegex);
    await expect(story.readyButton).not.toHaveClass(interactedClassRegex);

    await story.readyButton.click();

    await expect(story.serverReady).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[true]');
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");
    await expect(story.readyButton).toHaveClass(readyClassRegex);
    await expect(story.readyButton).toHaveClass(interactedClassRegex);

    // Clicking again toggles back to false
    await story.readyButton.click();

    await expect(story.serverReady).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[true,false]');
    await expect(story.readyButton).toHaveText('Ready for Next Round');
    await expect(story.readyButton).not.toHaveClass(readyClassRegex);
    await expect(story.readyButton).toHaveClass(interactedClassRegex); // still interacted
  });

  test('should auto-inform backend on mount when defaultReadyState is true', async ({ mount }) => {
    const component = await mount('ReadyButton/DefaultReady');
    const story = new ReadyButtonStory(component);

    await expect(story.defaultReadyState).toHaveText('true');

    // Effect fires once on mount with `true`
    await expect(story.serverReady).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[true]');
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");
    await expect(story.readyButton).toHaveClass(readyClassRegex);
    // Auto-readying is not a manual user click
    await expect(story.readyButton).not.toHaveClass(interactedClassRegex);

    // Clicking now toggles the state back to false
    await story.readyButton.click();
    await expect(story.serverReady).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[true,false]');
    await expect(story.readyButton).not.toHaveClass(readyClassRegex);
    await expect(story.readyButton).toHaveClass(interactedClassRegex);

    await expect(story.defaultReadyState).toHaveText('true');
  });

  test('should NOT call backend on mount when defaultReadyState matches server ready state', async ({ mount }) => {
    let component = await mount('ReadyButton/DefaultUnready');
    let story = new ReadyButtonStory(component);

    await expect(story.defaultReadyState).toHaveText('false');
    await expect(story.serverReady).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[]'); // no call was sent

    await expect(story.readyButton).not.toHaveClass(readyClassRegex);
    await expect(story.readyButton).not.toHaveClass(interactedClassRegex);

    // Clicks still work
    await story.readyButton.click();
    await expect(story.apiCalls).toHaveText('[true]');
    await expect(story.serverReady).toHaveText('true');

    // Re-mount component but when server ready state was already true
    component = await mount('ReadyButton/DefaultReadyServerReady');
    story = new ReadyButtonStory(component);

    await expect(story.defaultReadyState).toHaveText('true');
    await expect(story.serverReady).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[]'); // still no calls
  });

  test('should auto-inform server when defaultReadyState changes pre-interaction', async ({ mount }) => {
    const component = await mount('ReadyButton/DefaultUnready');
    const story = new ReadyButtonStory(component);

    await expect(story.defaultReadyState).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[]');
    await expect(story.serverReady).toHaveText('false');
    await expect(story.readyButton).not.toHaveClass(readyClassRegex);

    // Change default setting to true -> component sends true
    await story.settingsToggle.click();
    await expect(story.defaultReadyState).toHaveText('true');

    await expect(story.serverReady).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[true]');
    await expect(story.readyButton).toHaveClass(readyClassRegex);

    // Change default setting to false -> component sends false
    await story.settingsToggle.click();
    await expect(story.defaultReadyState).toHaveText('false');

    await expect(story.serverReady).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[true,false]');
    await expect(story.readyButton).not.toHaveClass(readyClassRegex);

    await expect(story.readyButton).not.toHaveClass(interactedClassRegex);
  });

  test('should NOT overwrite manual user choice when defaultReadyState changes post-interaction', async ({ mount }) => {
    // Case 1: Toggling setting to true while not being ready
    let component = await mount('ReadyButton/DefaultUnready');
    let story = new ReadyButtonStory(component);

    await expect(story.defaultReadyState).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[]');
    await expect(story.serverReady).toHaveText('false');

    // User manually clicks twice -> ready -> unready
    await story.readyButton.click();
    await expect(story.serverReady).toHaveText('true');
    await expect(story.readyButton).toHaveClass(interactedClassRegex);
    await story.readyButton.click();
    await expect(story.serverReady).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[true,false]');

    // User then changes defaultReadyState setting to true
    await story.settingsToggle.click();
    await expect(story.defaultReadyState).toHaveText('true');

    // Nothing should have changed
    await expect(story.serverReady).toHaveText('false');
    await expect(story.apiCalls).toHaveText('[true,false]');
    await expect(story.readyButton).not.toHaveText("I'm Ready! ✅");
    await expect(story.readyButton).not.toHaveClass(readyClassRegex);

    // Case 2: Toggling setting to false while being ready
    component = await mount('ReadyButton/DefaultReady');
    story = new ReadyButtonStory(component);

    await expect(story.defaultReadyState).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[true]');
    await expect(story.serverReady).toHaveText('true');

    // User manually clicks twice -> unready -> ready
    await story.readyButton.click();
    await expect(story.serverReady).toHaveText('false');
    await expect(story.readyButton).toHaveClass(interactedClassRegex);
    await story.readyButton.click();
    await expect(story.serverReady).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[true,false,true]');

    // User then changes defaultReadyState setting to true
    await story.settingsToggle.click();
    await expect(story.defaultReadyState).toHaveText('false');
    // Nothing should have changed
    await expect(story.serverReady).toHaveText('true');
    await expect(story.apiCalls).toHaveText('[true,false,true]');
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");
    await expect(story.readyButton).toHaveClass(readyClassRegex);
  });

  test('should render appropriate label depending on the game state and custom prompt text', async ({ mount }) => {
    // Standard labels based on ready state
    let component = await mount('ReadyButton/DefaultUnready');
    let story = new ReadyButtonStory(component);

    await expect(story.readyButton).toHaveText('Ready for Next Round');
    await story.readyButton.click();
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");

    // After final round
    component = await mount('ReadyButton/FinalRound');
    story = new ReadyButtonStory(component);

    await expect(story.readyButton).toHaveText('Ready for Final Results');
    await story.readyButton.click();
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");

    // Custom prompt text
    component = await mount('ReadyButton/CustomPrompt');
    story = new ReadyButtonStory(component);

    await expect(story.readyButton).toHaveText('Start Game');
    await story.readyButton.click();
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");
    await story.readyButton.click();
    await expect(story.readyButton).toHaveText('Start Game');
  });

  test('should trigger ready toggle via keyboard shortcut', async ({ mount, page }) => {
    const component = await mount('ReadyButton/DefaultUnready');
    const story = new ReadyButtonStory(component);

    await expect(story.apiCalls).toHaveText('[]');

    const modifier = process.platform === 'darwin' ? 'Meta' : 'Alt';
    await page.keyboard.press(`${modifier}+r`);

    await expect(story.apiCalls).toHaveText('[true]');
    await expect(story.serverReady).toHaveText('true');
    await expect(story.readyButton).toHaveText("I'm Ready! ✅");
    await expect(story.readyButton).toHaveClass(readyClassRegex);
    await expect(story.readyButton).toHaveClass(interactedClassRegex);
  });
});
