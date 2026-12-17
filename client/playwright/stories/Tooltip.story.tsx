import type { ComponentChildren, TargetedKeyboardEvent } from 'preact';
import { useRef, useState } from 'preact/hooks';

import { Placement, TooltipBoundaryContext, TooltipDiv, WithTooltip } from '@components/layout/Tooltip';

export const WrapBasicChild = () => (
  <div id="direct-parent">
    <WithTooltip
      text="Helpful information"
      id="test-tooltip"
    >
      <div tabIndex={0}>Hover or focus me</div>
    </WithTooltip>
  </div>
);

export const WrapInteractiveChild = () => {
  const [clicks, setClicks] = useState<number>(0);

  return (
    <div id="direct-parent">
      <WithTooltip
        text="Action tooltip"
        id="test-tooltip"
      >
        <button
          type="button"
          id="tooltip-child"
          onClick={_ => setClicks((prev: number) => prev + 1)}
        >
          Click me
        </button>
      </WithTooltip>

      {/* Clicks tracker for Playwright assertions */}
      <output id="click-count">{clicks}</output>
    </div>
  );
};

export const Disabled = () => (
  <TooltipDiv
    text="Never shown"
    id="disabled-tooltip"
    disabled
  >
    <div tabIndex={0}>Disabled tooltip</div>
  </TooltipDiv>
);

export const EscapeCounter = () => {
  const [escapes, setEscapes] = useState(0);
  const countEscapeEvents = (e: TargetedKeyboardEvent<HTMLDivElement>) => e.key === 'Escape' && setEscapes(n => n + 1);

  return (
    <div
      id="direct-parent"
      onKeyDown={countEscapeEvents}
    >
      <WithTooltip
        text="Close me by hitting ESC"
        id="test-tooltip"
      >
        <div tabIndex={0}>Hover or focus me</div>
      </WithTooltip>
      <output id="escape-count">{escapes}</output>
    </div>
  );
};

export const DivAroundText = () => (
  <div id="direct-parent">
    <TooltipDiv
      text="Helpful information"
      id="test-tooltip"
    >
      Hover or focus me
    </TooltipDiv>
  </div>
);

export const DivAroundHierarchy = () => {
  const [clicks, setClicks] = useState<number>(0);

  return (
    <div id="direct-parent">
      <TooltipDiv
        text="Helpful information"
        id="test-tooltip"
      >
        <div id="tooltip-child-1">
          <button
            type="button"
            id="nested-button"
            onClick={_ => setClicks((prev: number) => prev + 1)}
          >
            Press me
          </button>
          <span>Description next to the button</span>
        </div>
        <div id="tooltip-child-2">
          <output id="click-count">{clicks}</output>
        </div>
      </TooltipDiv>
    </div>
  );
};

export const MultipleTooltips = () => {
  const [clicks, setClicks] = useState<number>(0);

  return (
    <div className="flex-col gap-large">
      <div className="flex-row gap-med">
        <TooltipDiv
          text="First message"
          id="tooltip-1"
          tabIndex={0}
        >
          First Child
        </TooltipDiv>
        <WithTooltip
          text="Second message"
          id="tooltip-2"
        >
          <span tabIndex={0}>Second Child</span>
        </WithTooltip>
        <WithTooltip
          text="Third message"
          id="tooltip-3"
        >
          <button
            type="button"
            onClick={_ => setClicks((prev: number) => prev + 1)}
          >
            Third Child
          </button>
        </WithTooltip>
      </div>
      <output id="click-count">{clicks}</output>
    </div>
  );
};

/** Triggers hug the left/right viewport edges at mid-height, so only the horizontal shift takes effect (no placement flipping). */
export const BoundaryTest = () => {
  const longText = 'This is an unnecessarily long tooltip text designed specifically to overflow the viewport.';

  return (
    <>
      <TooltipDiv
        id="tooltip-left"
        text={longText}
        style={{ position: 'absolute', top: '50vh', left: '10px' }}
      >
        Top Left
      </TooltipDiv>
      <TooltipDiv
        id="tooltip-right"
        text={longText}
        style={{ position: 'absolute', top: '50vh', right: '10px' }}
      >
        Top Right
      </TooltipDiv>
    </>
  );
};

/**
 * Plenty of room both above and below the trigger elements.
 */
export const PlacementTest = () => {
  const triggerStyle = (left: string) => ({ position: 'absolute' as const, top: '50vh', left });

  return (
    <>
      {/* No placement given -> falls back to the default */}
      <TooltipDiv
        id="placement-default"
        text="Default placement"
        style={triggerStyle('10vw')}
      >
        Default
      </TooltipDiv>
      <TooltipDiv
        id="placement-below"
        text="Placed below"
        placement={Placement.BELOW}
        style={triggerStyle('30vw')}
      >
        Below
      </TooltipDiv>
      <TooltipDiv
        id="placement-above"
        text="Placed above"
        placement={Placement.ABOVE}
        style={triggerStyle('50vw')}
      >
        Above
      </TooltipDiv>
      {/* Same property but through WithTooltip */}
      <WithTooltip
        id="placement-with-tooltip-above"
        text="Placed above via WithTooltip"
        placement={Placement.ABOVE}
      >
        <div
          tabIndex={0}
          style={triggerStyle('70vw')}
        >
          WithTooltip above
        </div>
      </WithTooltip>
    </>
  );
};

const OVERLONG_TEXT =
  'This tooltip text is intentionally long so that it has to wrap whenever a maximum width applies. '.repeat(3);

export const MaxWidthTest = () => {
  const triggerElementStyle = (left: string) => ({ position: 'absolute' as const, top: '10px', left });

  return (
    <>
      <TooltipDiv
        id="max-width-px"
        text={OVERLONG_TEXT}
        maxWidthPx={150}
        style={triggerElementStyle('10px')}
      >
        Custom
      </TooltipDiv>
      <TooltipDiv
        id="max-width-default"
        text={OVERLONG_TEXT}
        style={triggerElementStyle('30vw')}
      >
        Default
      </TooltipDiv>
      {/* Short text must stay narrower than the given MAX-width */}
      <TooltipDiv
        id="max-width-short-text"
        text="Short"
        maxWidthPx={300}
        style={triggerElementStyle('60vw')}
      >
        Short Content
      </TooltipDiv>
    </>
  );
};

/**
 * Triggers hug the top and bottom edge of the viewport, so the requested placement has no room
 * and the tooltip has to flip to the opposite side.
 */
export const PlacementFlipTest = () => (
  <>
    <TooltipDiv
      id="flip-near-top"
      text="Requested above, but there is no room"
      placement={Placement.ABOVE}
      style={{ position: 'absolute', top: '10px', left: '30vw' }}
    >
      Near top
    </TooltipDiv>
    <TooltipDiv
      id="flip-near-bottom"
      text="Requested below, but there is no room"
      placement={Placement.BELOW}
      style={{ position: 'absolute', bottom: '10px', left: '60vw' }}
    >
      Near bottom
    </TooltipDiv>
  </>
);

/**
 * A narrow, clipping container (240px x 300px, `overflow: hidden`) that acts as the tooltip boundary for all its
 * descendants through the TooltipBoundaryContext. It is deliberately NOT at the viewport edge, so the viewport alone
 * would let tooltips escape (and get clipped by) the container.
 */
const BoundaryContainer = ({ children }: { children: ComponentChildren }) => {
  const boundaryRef = useRef<HTMLDivElement>(null);

  return (
    <TooltipBoundaryContext.Provider value={boundaryRef}>
      <div
        id="boundary"
        ref={boundaryRef}
        style={{
          position: 'absolute',
          top: '100px',
          left: '100px',
          width: '240px',
          height: '300px',
          border: '4px solid gray',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>
    </TooltipBoundaryContext.Provider>
  );
};

const MEDIUM_TEXT = 'A moderately long tooltip text that wraps onto a few lines.';

export const BoundaryContainerTest = () => (
  <BoundaryContainer>
    <TooltipDiv
      id="boundary-left"
      text={MEDIUM_TEXT}
      style={{ position: 'absolute', left: 0, top: '140px' }}
    >
      Left
    </TooltipDiv>
    <TooltipDiv
      id="boundary-right"
      text={MEDIUM_TEXT}
      style={{ position: 'absolute', right: 0, top: '140px' }}
    >
      Right
    </TooltipDiv>
    {/* Default placement (above) has room in the viewport, but not inside the container */}
    <TooltipDiv
      id="boundary-near-top"
      text={MEDIUM_TEXT}
      style={{ position: 'absolute', left: '40%', top: '10px' }}
    >
      Near top
    </TooltipDiv>
    <TooltipDiv
      id="boundary-near-bottom"
      text={MEDIUM_TEXT}
      placement={Placement.BELOW}
      style={{ position: 'absolute', left: '40%', bottom: '10px' }}
    >
      Near bottom
    </TooltipDiv>
  </BoundaryContainer>
);

export const BoundaryWidthTest = () => (
  <BoundaryContainer>
    <TooltipDiv
      id="boundary-width-default"
      text={OVERLONG_TEXT}
      style={{ position: 'absolute', left: '60px', top: '20px' }}
    >
      Default
    </TooltipDiv>
    <TooltipDiv
      id="boundary-width-wide"
      text={OVERLONG_TEXT}
      maxWidthPx={800}
      style={{ position: 'absolute', left: '60px', top: '100px' }}
    >
      Wide
    </TooltipDiv>
    <TooltipDiv
      id="boundary-width-narrow"
      text={OVERLONG_TEXT}
      maxWidthPx={100}
      style={{ position: 'absolute', left: '60px', top: '180px' }}
    >
      Narrow
    </TooltipDiv>
  </BoundaryContainer>
);
