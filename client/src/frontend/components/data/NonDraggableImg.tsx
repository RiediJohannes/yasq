import type { ImgHTMLAttributes, JSX } from 'preact';

export const NonDraggableImg = (props: ImgHTMLAttributes<HTMLImageElement>): JSX.Element => (
  <img
    {...props}
    draggable={false}
  />
);
