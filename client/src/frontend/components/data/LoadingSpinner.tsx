import type { JSX } from 'preact';

export const LoadingSpinner = (): JSX.Element => {
  return (
    <div className="centered">
      <Spinner />
    </div>
  );
};

export const LoadingState = ({ label }: { label: string }): JSX.Element => (
  <div className="centered">
    <div className="loading-container">
      <Spinner />
      <span className="loading-text">{label}...</span>
    </div>
  </div>
);

const Spinner = (): JSX.Element => (
  <div
    className="loading-spinner"
    role="progressbar"
    aria-label="Loading..."
    aria-busy="true"
    aria-live="polite"
  />
);
