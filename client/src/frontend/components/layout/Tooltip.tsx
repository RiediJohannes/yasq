import type { ComponentChildren, HTMLAttributes, JSX, RefObject } from 'preact';
import { cloneElement, createContext, isValidElement } from 'preact';
import { useContext, useEffect, useId, useLayoutEffect, useRef } from 'preact/hooks';

import { LONG_PRESS_MILLIS } from '@yasq/shared';

import {
  activeTooltipContent,
  activeTooltipId,
  closeActiveTooltip,
  fitTooltip,
  Placement,
} from '../../../utils/exclusiveTooltip';

export { Placement } from '../../../utils/exclusiveTooltip';

/**
 * Provide a value to this context in order to constraint the placement of any tooltip inside it to the bounding
 * box of the given HTMLElement.
 */
export const TooltipBoundaryContext = createContext<RefObject<HTMLElement | null> | undefined>(undefined);

interface BaseTooltipProps {
  /** The text content or rich VNode to display in the tooltip */
  text: ComponentChildren;
  /** Optional custom ID. If omitted, useId() generates a unique stable ID */
  id?: string;
  /** Disable tooltip functionality entirely */
  disabled?: boolean;
  /** Where to place the tooltip relative to the trigger element - if space permits */
  placement?: Placement;
  /** Maximum width of the tooltip body in pixels. Falls back to the stylesheet's default if omitted */
  maxWidthPx?: number;
  /** Custom ref callback to forward to the underlying DOM node */
  elementRef?: (el: HTMLElement | null) => void;
}

interface WithTooltipProps extends BaseTooltipProps {
  /** Single child element extended by the dynamic tooltip */
  children: JSX.Element;
}

export const WithTooltip = ({
  text,
  children,
  id,
  disabled = false,
  placement = Placement.ABOVE,
  maxWidthPx = 220,
  elementRef,
}: WithTooltipProps): JSX.Element => {
  const boundary = useContext(TooltipBoundaryContext);

  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const tooltipId = `${triggerId}-tooltip`;

  const isTooltipOpen = activeTooltipId.value === tooltipId;
  const deferredToggleTimer = useRef<number | null>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);

  // Clean-up timer if component unmounts
  useEffect(() => {
    return () => {
      if (deferredToggleTimer.current) window.clearTimeout(deferredToggleTimer.current);
    };
  }, []);

  // Fit the open tooltip into its safe area (width, horizontal shift, above/below placement).
  useLayoutEffect(() => {
    const tooltipElement = tooltipRef.current;
    const triggerElement = tooltipElement?.parentElement;
    if (!isTooltipOpen || !tooltipElement || !triggerElement) return;

    const adjustTooltip = (): void =>
      fitTooltip(triggerElement, tooltipElement, placement, boundary?.current, maxWidthPx);
    adjustTooltip();

    // Update tooltip sizing and placement on resizes (e.g. tooltip content changes, viewport resize/rotation)
    const resizeObserver = new ResizeObserver(() => adjustTooltip());
    resizeObserver.observe(tooltipElement);
    window.addEventListener('resize', adjustTooltip);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', adjustTooltip);
    };
  }, [isTooltipOpen, placement, maxWidthPx, boundary]);

  // Fall back gracefully if disabled or if children are not a valid VNode (after calling all preact hooks)
  if (disabled || !text || !isValidElement(children)) {
    return children;
  }

  const handleOpen = (): void => {
    activeTooltipContent.value = text;
    activeTooltipId.value = tooltipId;
  };

  const handleClose = (): void => {
    if (activeTooltipId.value === tooltipId) {
      closeActiveTooltip();
    }
  };

  const handleToggle = (): void => {
    if (isTooltipOpen) {
      closeActiveTooltip();
    } else {
      handleOpen();
    }
  };

  // Helper function to abort a deferred tooltip action (abort a long-press)
  const abortDeferredTooltip = (): void => {
    if (deferredToggleTimer.current) {
      window.clearTimeout(deferredToggleTimer.current);
      deferredToggleTimer.current = null;
    }
  };

  const childProps = children.props || {};
  const childHasOnClick = !!childProps.onClick;

  const ariaText = typeof text === 'string' ? text : 'Element with attached information';

  return cloneElement(children, {
    ...childProps,
    ref: elementRef ?? childProps.ref,
    'data-tooltip': text,
    'aria-describedby': isTooltipOpen ? tooltipId : undefined,
    'aria-label': ariaText,
    id: childProps.id ?? triggerId,
    className: `has-tooltip ${isTooltipOpen ? 'show-tooltip' : ''} ${childProps.className || ''}`.trim(),
    // Attach a bunch of event handlers that open/close the added tooltip as expected
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return; // ignore hover events that were merely simulated after a touch event
      childProps.onPointerEnter?.(e);
      handleOpen();
    },
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      childProps.onPointerLeave?.(e);
      handleClose();
    },
    onTouchStart: (e: TouchEvent) => {
      // Do not propagate touch event to parents, otherwise the tooltip is immediately closed again
      // by the window's touchstart handler we attached in exclusiveTooltip.ts
      e.stopPropagation();
      childProps.onTouchStart?.(e);

      if (childHasOnClick) {
        // Defer opening the tooltip for the duration of a long-press
        deferredToggleTimer.current = window.setTimeout(handleToggle, LONG_PRESS_MILLIS);
      } else {
        handleToggle(); // otherwise instantly toggle tooltip
      }
    },
    onTouchEnd: (e: TouchEvent) => {
      abortDeferredTooltip();
      childProps.onTouchEnd?.(e);
    },
    onTouchMove: (e: TouchEvent) => {
      abortDeferredTooltip();
      childProps.onTouchMove?.(e);
    },
    onTouchCancel: (e: TouchEvent) => {
      abortDeferredTooltip();
      childProps.onTouchCancel?.(e);
    },
    onClick: (e: MouseEvent) => {
      e.stopPropagation(); // Again, stop bubbling up the event to parents (see onTouchStart handler)
      if (childHasOnClick) {
        handleClose(); // Close tooltip if one was open through a long-press
      }
      childProps.onClick?.(e);
    },
    onFocus: (e: FocusEvent) => {
      childProps.onFocus?.(e);
      handleOpen();
    },
    onBlur: (e: FocusEvent) => {
      childProps.onBlur?.(e);
      handleClose();
    },
    children: [
      childProps.children,
      isTooltipOpen && (
        <span
          ref={tooltipRef}
          id={tooltipId}
          className="tooltip-content"
          key="active-tooltip"
          role="tooltip"
          data-placement={placement}
        >
          {activeTooltipContent.value}
        </span>
      ),
    ],
  });
};

/** Accepts all properties of {@link BaseTooltipProps} and those that an HTML `div` element supports. */
interface TooltipDivProps extends Omit<HTMLAttributes<HTMLDivElement>, keyof BaseTooltipProps>, BaseTooltipProps {
  /** Single child element or inline text wrapped by div with dynamic tooltip */
  children: ComponentChildren;
}

export const TooltipDiv = ({
  text,
  children,
  id,
  disabled,
  placement,
  maxWidthPx,
  className = '',
  tabIndex = 0,
  elementRef,
  ...restProps
}: TooltipDivProps): JSX.Element => {
  return (
    <WithTooltip
      text={text}
      id={id}
      disabled={disabled}
      placement={placement}
      maxWidthPx={maxWidthPx}
      elementRef={elementRef}
    >
      <div
        id={id}
        className={className}
        tabIndex={tabIndex}
        {...restProps}
      >
        <>{children}</>
      </div>
    </WithTooltip>
  );
};
