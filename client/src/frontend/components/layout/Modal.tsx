import type { Signal } from '@preact/signals';
import type { ComponentChildren, CSSProperties, JSX, TargetedKeyboardEvent, TargetedMouseEvent } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

import { CrossIcon } from '@components/data/Icons';
import { TooltipBoundaryContext } from '@components/layout/Tooltip';

import type { CommonCSSProperties } from '../../../common/types';
import { isTouchDevice } from '../../../utils/helper';

let numOpenModals: number = 0;

export interface BaseModalProps {
  id?: string;
  isOpen: Signal<boolean>;
  onClose?: () => void;
  title?: string;
  width?: string;
  height?: string;
  forceBigCloseButton?: boolean;
  children?: ComponentChildren;
}

export type ModalProps = BaseModalProps & CommonCSSProperties;

/**
 * Generic modal (dialog window) that accepts arbitrary HTML content.
 * The modal appears in front of the page content whenever the `isOpen` signal evaluates to true.
 */
export const Modal = ({
  id,
  isOpen,
  onClose = () => (isOpen.value = false),
  title,
  width,
  height,
  forceBigCloseButton = false,
  children,
  ...styleProps
}: ModalProps): JSX.Element => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const modalContentRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const showModal = isOpen.value;

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Update modal state based on the showModal condition
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (showModal && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    } else if (!showModal && dialog.open) {
      dialog.close();
    }
  }, [showModal]);

  useEffect(() => {
    if (!showModal) return;

    if (numOpenModals++ === 0) document.body.style.overflow = 'hidden'; // prevent scrolling in the background

    return () => {
      if (--numOpenModals === 0) document.body.style.overflow = ''; // always restore scrolling on clean-up
    };
  }, [showModal]);

  // Attach onClose event handler on load
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = (): void => onCloseRef.current?.();

    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose); // cleanup
  }, []);

  const handleKeyDown = (e: TargetedKeyboardEvent<HTMLDialogElement>): void => {
    if (e.key === 'Tab' && !e.shiftKey && document.activeElement === dialogRef.current) {
      e.preventDefault();
      closeButtonRef.current?.focus();
    }
  };

  const closeDialog = (e: TargetedMouseEvent<HTMLDialogElement | HTMLButtonElement>): void => {
    if (e.target === closeButtonRef.current || e.target === dialogRef.current) {
      dialogRef.current?.close();
    }
  };

  // Apply user-defined CSS styles, handle width and height separately
  const modalStyle: CSSProperties = {
    ...(width !== undefined && { '--width': width }),
    ...(height !== undefined && { '--height': height }),
    ...styleProps,
  };

  const hasBigCloseButton = forceBigCloseButton || !title || isTouchDevice();

  return (
    <dialog
      id={id}
      ref={dialogRef}
      className="modal-dialog"
      style={modalStyle}
      onClick={closeDialog}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
      autoFocus
    >
      {/* Header */}
      {title && (
        <header className={`modal-header ${!hasBigCloseButton ? 'has-close-btn' : ''}`}>
          <h2 className="modal-title">{title}</h2>
          {!hasBigCloseButton && (
            <button
              ref={closeButtonRef}
              type="button"
              className="modal-close-cross"
              onClick={closeDialog}
              aria-label="Close modal"
              data-action="close"
            >
              <CrossIcon className="modal-close-cross-icon" />
            </button>
          )}
        </header>
      )}

      {/* Body */}
      {showModal && (
        <div
          ref={modalContentRef}
          className="modal-inner"
        >
          <TooltipBoundaryContext.Provider value={modalContentRef}>{children}</TooltipBoundaryContext.Provider>
        </div>
      )}

      {/* Big close button at the bottom */}
      {hasBigCloseButton && (
        <button
          ref={closeButtonRef}
          type="button"
          className="modal-close-btn"
          onClick={closeDialog}
          aria-label="Close modal"
          data-action="close"
        >
          Close
        </button>
      )}
    </dialog>
  );
};
