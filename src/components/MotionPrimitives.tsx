import { useEffect, useRef, useState } from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { ValidationStatus } from '../shared/types';

export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
  startOnView = false,
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  startOnView?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const shouldRun = startOnView ? inView : true;

  const [display, setDisplay] = useState<number>(startOnView && !prefersReducedMotion ? 0 : value);

  useEffect(() => {
    if (!shouldRun) return;
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }
    const startVal = startOnView ? 0 : display;
    const controls = animate(startVal, value, {
      duration: 0.75,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, prefersReducedMotion, shouldRun]);

  const formatted =
    decimals > 0
      ? display.toLocaleString('en-IN', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : Math.round(display).toLocaleString('en-IN');

  return (
    <span ref={ref} className={`font-mono tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function StatusIndicator({
  status,
  compact = false,
}: {
  status: ValidationStatus;
  compact?: boolean;
}) {
  if (status === 'PASS') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#D5FF32] ${
          compact ? '' : 'px-2.5 py-0.5 bg-[#D5FF32]/10 border border-[#D5FF32]/30 rounded'
        } whitespace-nowrap shrink-0`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>PASS</span>
      </span>
    );
  }
  if (status === 'WARNING') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#D4D6D0] ${
          compact ? '' : 'px-2.5 py-0.5 bg-white/[0.06] border border-white/[0.18] rounded'
        } whitespace-nowrap shrink-0`}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>WARNING</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#F7F8F5] ${
        compact ? '' : 'px-2.5 py-0.5 bg-white/[0.1] border border-white/[0.3] rounded'
      } whitespace-nowrap shrink-0`}
    >
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>FAILED</span>
    </span>
  );
}
