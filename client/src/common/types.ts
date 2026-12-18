/**
 * Types used exclusively in the presentation layer to store data within a view.
 */

import type { CSSProperties } from 'preact';

import type { Joker, Tag } from '@yasq/shared';
import { TimeBonus } from '@yasq/shared';

/** Extension of the {@link TimeBonus} enum for selection in the UI */
export const OptionalTimeBonus = {
  ...TimeBonus,
  NONE: 'NONE',
} as const;

// Derive TypeScript type from the runtime object
export type TOptionalTimeBonus = (typeof OptionalTimeBonus)[keyof typeof OptionalTimeBonus];

export interface TrackViewModel {
  game: string;
  title: string;
  audio: string;
  cover: string;
  played: boolean;
  tags: Tag[];
  originalIndex?: number;
}

export interface ReviewDataViewModel {
  round: number;
  answer: string;
  trackTitle: string | undefined;
  tags: Tag[];
  gameCover: string | undefined;
  guesses: Record<string, { text: string; jokers: Joker[] }>;
  timedOut: string[];
}

export type CommonCSSProperties = {
  [K in keyof CSSProperties as string extends K ? never : number extends K ? never : K]: CSSProperties[K];
};
