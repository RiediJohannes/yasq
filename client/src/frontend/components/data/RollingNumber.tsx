import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

interface RollingNumberProps {
  target: number;
  className?: string;
}

export const RollingNumber = ({ target, className }: RollingNumberProps): JSX.Element => {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const duration = 2000; // 2-second animation
    const startTime = performance.now();

    const animate = (currentTime: number): void => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Easing function (makes it slow down at the end)
      const easeOutQuad = (t: number): number => t * (2 - t);
      const currentCount = Math.floor(easeOutQuad(progress) * target);

      setDisplayValue(currentCount);

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [target]);

  const finalDigits = target.toString().length;

  return (
    <span
      className={className || 'rolling-number'}
      style={{ minWidth: `${finalDigits}ch` }}
    >
      {displayValue}
    </span>
  );
};
