import type { Locator, MatcherReturnType } from '@playwright/test';
import { expect as baseExpect } from '@playwright/test';

import type { MatchError } from '../utils/types';

/** Default maximum tooltip width in px (default of `maxWidthPx` in WithTooltip) */
export const DEFAULT_MAX_WIDTH = 220;
/** Distance a tooltip keeps from the edges of its safe area (mirrors BOUNDARY_PADDING in exclusiveTooltip.ts) */
export const SAFE_AREA_PADDING = 15;

const PLACEMENT_SUBPIXEL_TOLERANCE_PX = 0.5;

export type TooltipPlacement = 'above' | 'below';

/**
 * Opens a tooltip via hover and waits until it has been fully laid out.
 */
export const hoverAndAwaitTooltip = async (trigger: Locator) => {
  await trigger.hover();
  await expect(trigger).toHaveActiveTooltip();
  await expect(trigger.locator('.tooltip-content')).toHaveAttribute('style', /max-width/);
};

export const tooltipBoxOf = async (trigger: Locator) => {
  const box = await trigger.locator('.tooltip-content').boundingBox();
  expect(box, 'tooltip content should be rendered').not.toBeNull();
  return box!;
};

export const tooltipWidthOf = async (trigger: Locator): Promise<number> => (await tooltipBoxOf(trigger)).width;

export const expect = baseExpect.extend({
  toHaveTooltip,
  toHaveActiveTooltip,
  toKeepTooltipWithinViewportBounds: toBeWithinViewportBounds,
  toHaveCenteredTooltipArrow,
  toHaveTooltipPlacement,
  toEncloseActiveTooltip,
});

async function toHaveTooltip(locator: Locator, tooltipText?: string) {
  const assertionName = 'toHaveTooltip';
  const expected = !this.isNot;

  // Static assertion (DOM structure), so no polling needed here
  const actual = await hasTooltip(locator);
  let pass = actual === expected;

  let actualText: string | null = null;
  if (pass && tooltipText !== undefined && !this.isNot) {
    actualText = await locator.getAttribute('data-tooltip');
    pass = actualText === tooltipText;
  }

  if (this.isNot) pass = !pass;

  return {
    pass,
    name: assertionName,
    message: () => {
      const hint = this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot });

      if (tooltipText !== undefined && actualText !== null) {
        return (
          `${hint}\n\n` +
          `Locator: ${locator}\n` +
          `Expected tooltip text: ${this.utils.printExpected(tooltipText)}\n` +
          `Received: ${this.utils.printReceived(actualText)}`
        );
      }

      return (
        `${hint}\n\n` +
        `Locator: ${locator}\n` +
        `Expected tooltip presence: ${this.utils.printExpected(expected)}\n` +
        `Received: ${this.utils.printReceived(actual)}`
      );
    },
  };
}

async function hasTooltip(locator: Locator): Promise<boolean> {
  return await locator.evaluate(el => {
    const markerClassIsPresent = el.classList.contains('has-tooltip');
    const style = window.getComputedStyle(el, '.tooltip-content');
    return markerClassIsPresent && style.content !== 'none';
  });
}

async function toHaveActiveTooltip(locator: Locator, options?: { timeout?: number }) {
  const assertionName = 'toHaveActiveTooltip';

  const elementHasTooltip = await hasTooltip(locator);
  if (!elementHasTooltip) {
    return {
      pass: false,
      name: assertionName,
      message: () =>
        this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot }) +
        '\n\nElement passed to toHaveActiveTooltip does not have a tooltip at all!',
    };
  }

  let pass: boolean;
  let matcherResult: MatcherReturnType | undefined;

  try {
    const poller = baseExpect.poll(() => isTooltipActive(locator), { timeout: options?.timeout });
    await poller.toBe(!this.isNot);
    pass = true;
  } catch (e: unknown) {
    matcherResult = (e as MatchError).matcherResult;
    pass = false;
  }

  if (this.isNot) pass = !pass;

  return {
    pass,
    name: assertionName,
    message: () =>
      this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot }) +
      '\n\n' +
      `Locator: ${locator}\n` +
      `Expected active state: ${!this.isNot}\n` +
      (matcherResult ? `Received: ${this.utils.printReceived(matcherResult.actual)}` : ''),
  };
}

async function isTooltipActive(locator: Locator): Promise<boolean> {
  return await locator.evaluate(el => {
    const cssClassIsPresent = el.classList.contains('show-tooltip');
    const style = window.getComputedStyle(el, '.tooltip-content');
    return cssClassIsPresent && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  });
}

async function toBeWithinViewportBounds(locator: Locator, options?: { timeout?: number }) {
  const assertionName = 'toBeWithinViewportBounds';
  let pass: boolean;
  let matcherResult: MatcherReturnType | undefined;
  let lastResult: BoundsCheckResult | null = null;

  try {
    const poller = baseExpect.poll(
      async () => {
        lastResult = await isWithinViewportBounds(locator);
        return lastResult?.withinBounds ?? false;
      },
      { timeout: options?.timeout }
    );

    await poller.toBe(!this.isNot);
    pass = true;
  } catch (e: unknown) {
    matcherResult = (e as MatchError).matcherResult;
    pass = false;
  }

  if (this.isNot) pass = !pass;

  return {
    pass,
    name: assertionName,
    message: () => {
      const hint = this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot });

      if (lastResult === null) {
        return `${hint}\n\nElement's .tooltip-content tooltip element is currently not visible.`;
      }

      const overflowLines = lastResult
        ? Object.entries(lastResult.overflow)
            .filter(([, px]) => px > 0)
            .map(([edge, px]) => `  - ${edge}: overflowing by ${px.toFixed(2)}px`)
            .join('\n')
        : '';

      return (
        `${hint}\n\n` +
        `Locator: ${locator}\n` +
        `Expected: tooltip fully within viewport (tolerance ${ENFORCED_AIR_GAP_PX}px)\n` +
        (overflowLines ? `Overflowing edges:\n${overflowLines}\n` : '') +
        (matcherResult ? `Received: ${this.utils.printReceived(matcherResult.actual)}` : '')
      );
    },
  };
}

const ENFORCED_AIR_GAP_PX = 5;

interface BoundsCheckResult {
  withinBounds: boolean;
  overflow: { top: number; right: number; bottom: number; left: number };
  rect: { top: number; right: number; bottom: number; left: number };
}

async function isWithinViewportBounds(locator: Locator): Promise<BoundsCheckResult | null> {
  return await locator.evaluate((triggerEl, gap) => {
    const contentEl = triggerEl.querySelector('.tooltip-content');
    if (!contentEl) {
      return null;
    }

    const rect = contentEl.getBoundingClientRect();

    if (rect.width === 0 && rect.height === 0) {
      return null;
    }

    const overflow = {
      top: -Math.min(0, rect.top - gap),
      left: -Math.min(0, rect.left - gap),
      right: Math.max(0, rect.right + gap - window.innerWidth),
      bottom: Math.max(0, rect.bottom + gap - window.innerHeight),
    };

    const withinBounds = overflow.top === 0 && overflow.left === 0 && overflow.right === 0 && overflow.bottom === 0;

    return { withinBounds, overflow, rect };
  }, ENFORCED_AIR_GAP_PX);
}

const ARROW_CENTER_TOLERANCE_PX = 2;

interface ArrowCenterCheckResult {
  centered: boolean;
  arrowCenterX: number;
  hostCenterX: number;
}

async function toHaveCenteredTooltipArrow(locator: Locator, options?: { timeout?: number }) {
  const assertionName = 'toHaveCenteredTooltipArrow';
  let pass: boolean;
  let matcherResult: MatcherReturnType | undefined;
  let lastResult: ArrowCenterCheckResult | null = null;

  try {
    const poller = baseExpect.poll(
      async () => {
        lastResult = await isArrowCentered(locator);
        return lastResult?.centered ?? false;
      },
      { timeout: options?.timeout }
    );

    await poller.toBe(!this.isNot);
    pass = true;
  } catch (e: unknown) {
    matcherResult = (e as MatchError).matcherResult;
    pass = false;
  }

  if (this.isNot) pass = !pass;

  return {
    pass,
    name: assertionName,
    message: () => {
      const hint = this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot });

      if (lastResult === null) {
        return `${hint}\n\nElement's ::before tooltip arrow is currently not visible.`;
      }

      return (
        `${hint}\n\n` +
        `Locator: ${locator}\n` +
        `Expected: arrow horizontally centered on trigger (tolerance ${ARROW_CENTER_TOLERANCE_PX}px)\n` +
        `Arrow center X: ${lastResult.arrowCenterX.toFixed(2)}\n` +
        `Host center X:  ${lastResult.hostCenterX.toFixed(2)}\n` +
        (matcherResult ? `Received: ${this.utils.printReceived(matcherResult.actual)}` : '')
      );
    },
  };
}

async function isArrowCentered(locator: Locator): Promise<ArrowCenterCheckResult | null> {
  return await locator.evaluate((triggerEl, tolerance) => {
    const contentEl = triggerEl.querySelector('.tooltip-content');
    if (!contentEl) {
      return null;
    }

    const style = window.getComputedStyle(contentEl, '::before');

    // Arrow pseudo-element is not rendered at all
    if (style.content === 'none' || style.display === 'none') {
      return null;
    }

    const triggerRect = triggerEl.getBoundingClientRect();
    const contentRect = contentEl.getBoundingClientRect();
    const hostCenterX = triggerRect.left + triggerRect.width / 2;

    // Read the shift variable to account for boundary clamping
    const computedContentStyle = window.getComputedStyle(contentEl);
    const shiftVal = parseFloat(computedContentStyle.getPropertyValue('--tooltip-shift')) || 0;

    // Content center on screen includes the body shift (+shiftVal)
    const contentCenter = contentRect.left + contentRect.width / 2;

    // The arrow counter-shifts by (-shiftVal), locking its center back to the host center
    const arrowCenterX = contentCenter - shiftVal;

    return {
      centered: Math.abs(hostCenterX - arrowCenterX) <= tolerance,
      arrowCenterX,
      hostCenterX,
    };
  }, ARROW_CENTER_TOLERANCE_PX);
}

interface PlacementCheckResult {
  actual: TooltipPlacement | 'overlapping';
  triggerTop: number;
  triggerBottom: number;
  contentTop: number;
  contentBottom: number;
}

/**
 * Checks where the tooltip body is rendered relative to its trigger element.
 */
async function toHaveTooltipPlacement(
  locator: Locator,
  expectedPlacement: TooltipPlacement,
  options?: { timeout?: number }
) {
  const assertionName = 'toHaveTooltipPlacement';
  let pass: boolean;
  let matcherResult: MatcherReturnType | undefined;
  let lastResult: PlacementCheckResult | null = null;

  try {
    const poller = baseExpect.poll(
      async () => {
        lastResult = await getTooltipPlacement(locator);
        return lastResult?.actual === expectedPlacement;
      },
      { timeout: options?.timeout }
    );

    await poller.toBe(!this.isNot);
    pass = true;
  } catch (e: unknown) {
    matcherResult = (e as MatchError).matcherResult;
    pass = false;
  }

  if (this.isNot) pass = !pass;

  return {
    pass,
    name: assertionName,
    message: () => {
      const hint = this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot });

      if (lastResult === null) {
        return `${hint}\n\nElement's .tooltip-content tooltip element is currently not visible.`;
      }

      return (
        `${hint}\n\n` +
        `Locator: ${locator}\n` +
        `Expected placement: ${this.utils.printExpected(expectedPlacement)}\n` +
        `Received placement: ${this.utils.printReceived(lastResult.actual)}\n` +
        `Trigger: top ${lastResult.triggerTop.toFixed(2)}, bottom ${lastResult.triggerBottom.toFixed(2)}\n` +
        `Tooltip: top ${lastResult.contentTop.toFixed(2)}, bottom ${lastResult.contentBottom.toFixed(2)}` +
        (matcherResult ? `\n${this.utils.printReceived(matcherResult.actual)}` : '')
      );
    },
  };
}

async function getTooltipPlacement(locator: Locator): Promise<PlacementCheckResult | null> {
  return await locator.evaluate((triggerEl, tolerance) => {
    const contentEl = triggerEl.querySelector('.tooltip-content');
    if (!contentEl) {
      return null;
    }

    const trigger = triggerEl.getBoundingClientRect();
    const content = contentEl.getBoundingClientRect();

    if (content.width === 0 && content.height === 0) {
      return null;
    }

    let actual: 'above' | 'below' | 'overlapping' = 'overlapping';
    if (content.bottom <= trigger.top + tolerance) {
      actual = 'above';
    } else if (content.top >= trigger.bottom - tolerance) {
      actual = 'below';
    }

    return {
      actual,
      triggerTop: trigger.top,
      triggerBottom: trigger.bottom,
      contentTop: content.top,
      contentBottom: content.bottom,
    };
  }, PLACEMENT_SUBPIXEL_TOLERANCE_PX);
}

/**
 * Called on a *boundary* element (e.g. a clipping container): Checks that the currently open tooltip inside it
 * lies within the boundary's visible area.
 */
async function toEncloseActiveTooltip(locator: Locator, options?: { timeout?: number }) {
  const assertionName = 'toEncloseActiveTooltip';
  let pass: boolean;
  let matcherResult: MatcherReturnType | undefined;
  let lastResult: BoundsCheckResult | null = null;

  try {
    const poller = baseExpect.poll(
      async () => {
        lastResult = await isTooltipEnclosed(locator);
        return lastResult?.withinBounds ?? false;
      },
      { timeout: options?.timeout }
    );

    await poller.toBe(!this.isNot);
    pass = true;
  } catch (e: unknown) {
    matcherResult = (e as MatchError).matcherResult;
    pass = false;
  }

  if (this.isNot) pass = !pass;

  return {
    pass,
    name: assertionName,
    message: () => {
      const hint = this.utils.matcherHint(assertionName, undefined, undefined, { isNot: this.isNot });

      if (lastResult === null) {
        return `${hint}\n\nNo visible .tooltip-content element found inside the boundary element.`;
      }

      const overflowLines = Object.entries(lastResult.overflow)
        .filter(([, px]) => px > 0)
        .map(([edge, px]) => `  - ${edge}: overflowing by ${px.toFixed(2)}px`)
        .join('\n');

      return (
        `${hint}\n\n` +
        `Boundary: ${locator}\n` +
        `Expected: tooltip fully within the boundary's visible area (tolerance ${ENFORCED_AIR_GAP_PX}px)\n` +
        (overflowLines ? `Overflowing edges:\n${overflowLines}\n` : '') +
        (matcherResult ? `Received: ${this.utils.printReceived(matcherResult.actual)}` : '')
      );
    },
  };
}

async function isTooltipEnclosed(locator: Locator): Promise<BoundsCheckResult | null> {
  return await locator.evaluate((boundaryEl, gap) => {
    const contentEl = boundaryEl.querySelector('.tooltip-content');
    if (!contentEl) {
      return null;
    }

    const rect = contentEl.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      return null;
    }

    // Content is clipped at the padding box: exclude borders and scrollbars via clientLeft/Top/Width/Height
    const boundaryRect = boundaryEl.getBoundingClientRect();
    const innerLeft = boundaryRect.left + boundaryEl.clientLeft;
    const innerTop = boundaryRect.top + boundaryEl.clientTop;
    const innerRight = innerLeft + boundaryEl.clientWidth;
    const innerBottom = innerTop + boundaryEl.clientHeight;

    const overflow = {
      top: Math.max(0, innerTop + gap - rect.top),
      left: Math.max(0, innerLeft + gap - rect.left),
      right: Math.max(0, rect.right + gap - innerRight),
      bottom: Math.max(0, rect.bottom + gap - innerBottom),
    };

    const withinBounds = overflow.top === 0 && overflow.left === 0 && overflow.right === 0 && overflow.bottom === 0;

    return { withinBounds, overflow, rect };
  }, ENFORCED_AIR_GAP_PX);
}
