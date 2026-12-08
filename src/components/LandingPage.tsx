import { useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Languages,
  ShieldCheck,
} from 'lucide-react';
import { AnimatedCounter } from './MotionPrimitives';
import type { DashboardRoute } from './DashboardLayout';

interface FloatingCardSpec {
  id: string;
  side: 'left' | 'right';
  positionClass: string;
  baseRotate: number;
  scrollRotateDelta: number;
  scrollScaleTo: number;
  scrollXDelta: number;
  invoiceNo: string;
  vendor: string;
  metaLabel: string;
  metaValue: string;
  amount: string;
  confidence: string;
  statusLabel: string;
  isLimeStatus?: boolean;
  floatDuration: number;
  floatAmp: number;
  enterDelay: number;
}

const FLOATING_INVOICES: FloatingCardSpec[] = [
  {
    id: 'card-lt',
    side: 'left',
    positionClass: 'top-24 left-6 2xl:left-12 w-[236px]',
    baseRotate: -6,
    scrollRotateDelta: -5,
    scrollScaleTo: 0.82,
    scrollXDelta: -36,
    invoiceNo: 'INV-2026-0842',
    vendor: 'Apex Cloud Infrastructure',
    metaLabel: 'LINE ITEMS',
    metaValue: '4 × GPU Node + Storage',
    amount: 'INR 2,36,000.00',
    confidence: '99.4% CONF',
    statusLabel: 'VERIFIED',
    isLimeStatus: true,
    floatDuration: 5.8,
    floatAmp: 8,
    enterDelay: 0.28,
  },
  {
    id: 'card-lb',
    side: 'left',
    positionClass: 'bottom-14 left-8 2xl:left-16 w-[228px]',
    baseRotate: 3,
    scrollRotateDelta: 4,
    scrollScaleTo: 1.12,
    scrollXDelta: -22,
    invoiceNo: 'GSTIN CHECK',
    vendor: '27AABCA1234F1Z5',
    metaLabel: 'TAX RULE',
    metaValue: 'MOD-36 + CGST/SGST',
    amount: 'INR 36,000.00',
    confidence: '98.8% CONF',
    statusLabel: 'GST VALID',
    isLimeStatus: true,
    floatDuration: 6.4,
    floatAmp: 7,
    enterDelay: 0.42,
  },
  {
    id: 'card-rt',
    side: 'right',
    positionClass: 'top-28 right-6 2xl:right-12 w-[236px]',
    baseRotate: 6,
    scrollRotateDelta: 5,
    scrollScaleTo: 0.84,
    scrollXDelta: 36,
    invoiceNo: 'PO-VF-4109',
    vendor: 'Meridian Logistics Ltd',
    metaLabel: 'RECONCILIATION',
    metaValue: 'Subtotal - Disc + Tax',
    amount: 'INR 1,48,500.00',
    confidence: '99.1% CONF',
    statusLabel: 'MATH PASS',
    isLimeStatus: true,
    floatDuration: 6.0,
    floatAmp: 8,
    enterDelay: 0.34,
  },
  {
    id: 'card-rb',
    side: 'right',
    positionClass: 'bottom-12 right-8 2xl:right-16 w-[228px]',
    baseRotate: -3,
    scrollRotateDelta: -4,
    scrollScaleTo: 1.1,
    scrollXDelta: 22,
    invoiceNo: 'INV-2026-0839',
    vendor: 'Vanguard Data Systems',
    metaLabel: 'DISCREPANCY',
    metaValue: 'Printed vs Computed Δ',
    amount: 'Δ INR 4,200.00',
    confidence: '97.6% CONF',
    statusLabel: 'FLAGGED',
    isLimeStatus: false,
    floatDuration: 5.4,
    floatAmp: 7,
    enterDelay: 0.48,
  },
];

function FloatingInvoiceCard({
  card,
  parallaxY,
  heroScroll,
  prefersReducedMotion,
}: {
  card: FloatingCardSpec;
  parallaxY: MotionValue<number>;
  heroScroll: MotionValue<number>;
  prefersReducedMotion: boolean | null;
}) {
  const scrollRotate = useTransform(
    heroScroll,
    [0, 1],
    [card.baseRotate, card.baseRotate + card.scrollRotateDelta]
  );
  const scrollScale = useTransform(heroScroll, [0, 1], [1, card.scrollScaleTo]);
  const scrollX = useTransform(heroScroll, [0, 1], [0, card.scrollXDelta]);
  const scrollOpacity = useTransform(heroScroll, [0.55, 1], [1, 0.22]);

  return (
    <motion.div
      data-hero-card={card.id}
      style={
        prefersReducedMotion
          ? { rotate: card.baseRotate }
          : {
              x: scrollX,
              y: parallaxY,
              rotate: scrollRotate,
              scale: scrollScale,
              opacity: scrollOpacity,
            }
      }
      className={`hidden xl:block absolute z-10 ${card.positionClass}`}
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 28, scale: 0.92 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.8, delay: card.enterDelay, ease: [0.16, 1, 0.3, 1] }}
      >
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [0, -card.floatAmp, 0] }
          }
          transition={{
            duration: card.floatDuration,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          whileHover={prefersReducedMotion ? undefined : { scale: 1.03, y: -4 }}
          className="rounded-lg border border-white/[0.14] hover:border-[#D5FF32]/50 bg-[#11130F]/95 p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] transition-colors"
        >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
          <span className="font-mono text-[11px] font-semibold text-[#F7F8F5] tabular-nums">
            {card.invoiceNo}
          </span>
          <span
            className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded ${
              card.isLimeStatus
                ? 'bg-[#D5FF32] text-[#090B08]'
                : 'bg-white/[0.12] text-[#F7F8F5]'
            }`}
          >
            {card.statusLabel}
          </span>
        </div>

        <div className="mt-2.5 space-y-1.5">
          <div className="text-xs font-medium text-[#F7F8F5] truncate">{card.vendor}</div>
          <div className="text-[11px] text-[#A1A69C] flex items-center justify-between gap-2">
            <span>{card.metaLabel}</span>
            <span className="font-mono text-[#D4D6D0] truncate">{card.metaValue}</span>
          </div>
        </div>

          <div className="mt-3 pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
            <span className="text-[#F7F8F5] font-semibold">{card.amount}</span>
            <span className="text-[#D5FF32]">{card.confidence}</span>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

const INTELLIGENCE_ROWS = [
  {
    key: 'header',
    label: 'Invoice Identifier & Chronology',
    value: 'INV-2026-0842 · Issued 2026-12-02',
    check: 'Mandatory fields + valid ISO calendar check',
    confidence: '99.4%',
    threshold: 0.14,
  },
  {
    key: 'gstin',
    label: 'Vendor Tax Identity (GSTIN)',
    value: '27AABCA1234F1Z5 · Maharashtra (27)',
    check: '15-char regex + MOD-36 check digit verified',
    confidence: '98.9%',
    threshold: 0.28,
  },
  {
    key: 'lines',
    label: 'Line-Item Schedule Reconciliation',
    value: '4 × 45,000 + 2 × 12,500 = INR 2,05,000',
    check: 'Row quantity × unit price matches printed subtotal',
    confidence: '98.2%',
    threshold: 0.42,
  },
  {
    key: 'tax',
    label: 'Tax Split & Grand Total Audit',
    value: 'CGST 9% + SGST 9% (36,000) → INR 2,36,000',
    check: 'Intra-state GST exclusivity & exact total match',
    confidence: '99.6%',
    threshold: 0.56,
  },
];

const PIPELINE_STEPS = [
  {
    code: '01',
    stage: 'UPLOAD',
    title: 'Document Ingestion & Security',
    detail: 'Validates PDF, PNG, JPG, and WebP file signatures, byte limits, and buffer integrity.',
  },
  {
    code: '02',
    stage: 'EXTRACT',
    title: 'Multimodal Field Parsing',
    detail: 'Maps invoice headers, GSTINs, line items, and source coordinates into strict JSON.',
  },
  {
    code: '03',
    stage: 'VERIFY',
    title: 'Deterministic Math & GST',
    detail: 'Recomputes line totals, discounts, CGST/SGST vs IGST rules, and MOD-36 checksums.',
  },
  {
    code: '04',
    stage: 'AUDIT',
    title: 'Anomaly & Report Output',
    detail: 'Flags duplicates, missing fields, and low-confidence values for JSON, CSV, or PDF export.',
  },
];

const VALIDATION_CHECKLIST = [
  ['Line-item quantity × unit price', 'VERIFIED'],
  ['Subtotal - discount + GST reconciliation', 'VERIFIED'],
  ['15-char GSTIN MOD-36 check digit', 'VERIFIED'],
  ['Workspace duplicate invoice scan', 'CLEAR'],
] as const;

function IntelligenceRowItem({
  row,
  index,
  scrollProgress,
  prefersReducedMotion,
}: {
  row: (typeof INTELLIGENCE_ROWS)[number];
  index: number;
  scrollProgress: MotionValue<number>;
  prefersReducedMotion: boolean | null;
}) {
  const opacity = useTransform(
    scrollProgress,
    [Math.max(0, row.threshold - 0.12), row.threshold],
    [0.25, 1]
  );
  const x = useTransform(
    scrollProgress,
    [Math.max(0, row.threshold - 0.12), row.threshold],
    [24, 0]
  );

  return (
    <motion.div
      style={prefersReducedMotion ? undefined : { opacity, x }}
      whileHover={prefersReducedMotion ? undefined : { x: 3 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="p-4 rounded-lg border border-white/[0.1] hover:border-[#D5FF32]/40 bg-[#11130F] flex flex-col gap-1.5 transition-colors"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[#A1A69C]">
          0{index + 1}. {row.label}
        </span>
        <span className="font-mono text-xs font-semibold text-[#D5FF32] tabular-nums">
          {row.confidence}
        </span>
      </div>
      <div className="font-mono text-sm font-medium text-[#F7F8F5] tabular-nums">{row.value}</div>
      <div className="flex items-center gap-1.5 text-xs text-[#A1A69C]">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#D5FF32] shrink-0" aria-hidden="true" />
        <span>{row.check}</span>
      </div>
    </motion.div>
  );
}

export function LandingPage({
  onStartProcessing,
  onOpenDashboard,
  onSelectFeature,
}: {
  onStartProcessing: () => void;
  onOpenDashboard: () => void;
  onSelectFeature?: (route: DashboardRoute) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [navSolid, setNavSolid] = useState(false);

  const heroRef = useRef<HTMLElement | null>(null);
  const intelligenceRef = useRef<HTMLElement | null>(null);
  const pipelineRef = useRef<HTMLElement | null>(null);
  const validationRef = useRef<HTMLElement | null>(null);
  const platformRef = useRef<HTMLElement | null>(null);

  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 24,
    restDelta: 0.001,
  });

  useMotionValueEvent(scrollY, 'change', (latest) => {
    const shouldBeSolid = latest > 36;
    if (shouldBeSolid !== navSolid) setNavSolid(shouldBeSolid);
  });

  // Hero scroll-linked parallax
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const leftFastY = useTransform(heroScroll, [0, 1], [0, -150]);
  const leftSlowY = useTransform(heroScroll, [0, 1], [0, -90]);
  const rightFastY = useTransform(heroScroll, [0, 1], [0, 130]);
  const rightSlowY = useTransform(heroScroll, [0, 1], [0, 80]);
  const heroTextScale = useTransform(heroScroll, [0, 0.9], [1, 0.88]);
  const heroTextOpacity = useTransform(heroScroll, [0, 0.85], [1, 0.12]);
  const heroErrorsRotate = useTransform(heroScroll, [0, 1], [-2, 0.8]);
  const bgGridY = useTransform(heroScroll, [0, 1], [0, 85]);
  const mobileCardsScale = useTransform(heroScroll, [0, 1], [1, 0.9]);
  const mobileCardsY = useTransform(heroScroll, [0, 1], [0, -32]);
  const scrollCueOpacity = useTransform(heroScroll, [0, 0.16], [1, 0]);

  // Intelligence section scroll-linked draw & sequential reveal
  const { scrollYProgress: intelScroll } = useScroll({
    target: intelligenceRef,
    offset: ['start 0.8', 'end 0.55'],
  });
  const line1Progress = useTransform(intelScroll, [0.05, 0.25], [0, 1]);
  const line2Progress = useTransform(intelScroll, [0.2, 0.42], [0, 1]);
  const line3Progress = useTransform(intelScroll, [0.35, 0.56], [0, 1]);
  const line4Progress = useTransform(intelScroll, [0.5, 0.72], [0, 1]);

  // Processing sequence scroll rail
  const { scrollYProgress: pipeScroll } = useScroll({
    target: pipelineRef,
    offset: ['start 0.78', 'end 0.55'],
  });
  const pipeRailScale = useTransform(pipeScroll, [0, 0.85], [0.08, 1]);

  // Validation section scroll progress
  const { scrollYProgress: valScroll } = useScroll({
    target: validationRef,
    offset: ['start 0.82', 'end 0.55'],
  });
  const auditCardY = useTransform(valScroll, [0, 1], [32, 0]);
  const auditBarWidth = useTransform(valScroll, [0.1, 0.75], [0.15, 1]);

  // Dashboard preview parallax
  const { scrollYProgress: platScroll } = useScroll({
    target: platformRef,
    offset: ['start end', 'end start'],
  });
  const platMainY = useTransform(platScroll, [0, 1], [36, -36]);
  const platFloatY = useTransform(platScroll, [0, 1], [-28, 42]);

  return (
    <div className="min-h-screen bg-[#090B08] text-[#F7F8F5] flex flex-col overflow-x-clip">
      {/* Scroll progress indicator */}
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: smoothProgress }}
          className="fixed top-0 left-0 right-0 h-[2px] bg-[#D5FF32] origin-left z-50 pointer-events-none"
        />
      )}

      {/* Minimal 3-Zone Navigation Bar */}
      <header
        className={`fixed top-0 inset-x-0 z-40 transition-colors duration-300 ${
          navSolid
            ? 'bg-[#090B08]/92 backdrop-blur-md border-b border-white/[0.09]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-base font-black tracking-tight text-[#F7F8F5] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D5FF32] rounded"
          >
            VERIFLOW AI
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-8 text-xs font-medium text-[#A1A69C]"
          >
            <a
              href="#intelligence"
              className="hover:text-[#F7F8F5] transition-colors whitespace-nowrap shrink-0"
            >
              Intelligence
            </a>
            <a
              href="#pipeline"
              className="hover:text-[#F7F8F5] transition-colors whitespace-nowrap shrink-0"
            >
              Pipeline
            </a>
            <a
              href="#validation"
              className="hover:text-[#F7F8F5] transition-colors whitespace-nowrap shrink-0"
            >
              Validation
            </a>
            <a
              href="#platform"
              className="hover:text-[#F7F8F5] transition-colors whitespace-nowrap shrink-0"
            >
              Platform
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-4 py-2 rounded-md bg-[#D5FF32] text-[#090B08] text-xs font-bold hover:bg-[#E2FF66] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D5FF32]"
            >
              Open Dashboard
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* SECTION 1: Full-Screen Cinematic Hero */}
        <section
          ref={heroRef}
          className="relative min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 pt-24 pb-20 overflow-hidden"
        >
          {/* Architectural Grid Depth Layer + Ambient Scan Hairline */}
          <motion.div
            aria-hidden="true"
            style={prefersReducedMotion ? undefined : { y: bgGridY }}
            className="pointer-events-none absolute inset-0 opacity-[0.22]"
          >
            <div
              className="w-full h-full"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
                backgroundSize: '72px 72px',
                maskImage: 'radial-gradient(circle at center, black 35%, transparent 82%)',
              }}
            />
          </motion.div>

          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ y: '-20vh', opacity: 0 }}
              animate={{ y: ['-15vh', '105vh'], opacity: [0, 0.35, 0.35, 0] }}
              transition={{ duration: 8.5, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#D5FF32]/40 to-transparent"
            />
          )}

          {/* Floating Invoice Previews around Wide Desktop Perimeter */}
          <FloatingInvoiceCard
            card={FLOATING_INVOICES[0]}
            parallaxY={leftFastY}
            heroScroll={heroScroll}
            prefersReducedMotion={prefersReducedMotion}
          />
          <FloatingInvoiceCard
            card={FLOATING_INVOICES[1]}
            parallaxY={leftSlowY}
            heroScroll={heroScroll}
            prefersReducedMotion={prefersReducedMotion}
          />
          <FloatingInvoiceCard
            card={FLOATING_INVOICES[2]}
            parallaxY={rightFastY}
            heroScroll={heroScroll}
            prefersReducedMotion={prefersReducedMotion}
          />
          <FloatingInvoiceCard
            card={FLOATING_INVOICES[3]}
            parallaxY={rightSlowY}
            heroScroll={heroScroll}
            prefersReducedMotion={prefersReducedMotion}
          />

          {/* Central Headline & CTAs */}
          <motion.div
            style={
              prefersReducedMotion
                ? undefined
                : { scale: heroTextScale, opacity: heroTextOpacity }
            }
            className="relative z-20 max-w-4xl mx-auto text-center flex flex-col items-center"
          >
            <h1
              className="font-display font-black uppercase tracking-[-0.04em] leading-[0.9] text-[#F7F8F5] select-none flex flex-col items-center"
              style={{ fontSize: 'clamp(2.45rem, 8.8vw, 7.6rem)' }}
            >
              <span className="overflow-hidden block pb-1">
                <motion.span
                  initial={prefersReducedMotion ? false : { y: '105%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
                  className="block whitespace-nowrap"
                >
                  INVOICES IN.
                </motion.span>
              </span>

              <motion.span
                style={
                  prefersReducedMotion
                    ? { rotate: -2 }
                    : { rotate: heroErrorsRotate }
                }
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 1.06, rotate: -4 }}
                animate={{ opacity: 1, scale: 1, rotate: -2 }}
                whileHover={prefersReducedMotion ? undefined : { scale: 1.02, rotate: -0.8 }}
                transition={{ duration: 0.8, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-block mt-2.5 sm:mt-4 origin-center"
              >
                <motion.span
                  initial={
                    prefersReducedMotion
                      ? false
                      : { clipPath: 'inset(0 100% 0 0)' }
                  }
                  animate={{ clipPath: 'inset(0 0% 0 0)' }}
                  transition={{ duration: 0.82, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-block bg-[#D5FF32] text-[#090B08] font-black whitespace-nowrap px-4 py-1.5 sm:px-7 sm:py-2.5 md:px-9 md:py-3 shadow-[0_20px_60px_rgba(213,255,50,0.18)]"
                >
                  ERRORS OUT.
                </motion.span>
              </motion.span>
            </h1>

            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.34, ease: [0.16, 1, 0.3, 1] }}
              className="mt-8 sm:mt-10 text-sm sm:text-lg text-[#A1A69C] max-w-xl leading-relaxed px-2"
            >
              Your invoices, intelligently extracted, financially verified, and audit-ready. All in
              one AI-powered workflow.
            </motion.p>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.46, ease: [0.16, 1, 0.3, 1] }}
              className="mt-8 flex flex-wrap items-center justify-center gap-4"
            >
              <motion.button
                type="button"
                onClick={onStartProcessing}
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                transition={{ duration: 0.16 }}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-[#D5FF32] text-[#090B08] text-sm font-bold hover:bg-[#E2FF66] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D5FF32]"
              >
                <span>Start Processing</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>
              <motion.a
                href="#intelligence"
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                transition={{ duration: 0.16 }}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-white/[0.18] bg-[#11130F] text-[#F7F8F5] text-sm font-semibold hover:border-[#D5FF32]/60 transition-colors whitespace-nowrap shrink-0"
              >
                Explore Platform
              </motion.a>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.58 }}
              className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-mono text-[#6E736A]"
            >
              <span>PDF, PNG, JPG &amp; WebP</span>
              <span aria-hidden="true">·</span>
              <span>DOCX, XLSX &amp; PPTX Analysis</span>
              <span aria-hidden="true">·</span>
              <span>MOD-36 GST Verification</span>
              <span aria-hidden="true">·</span>
              <span>Live Voice Translation</span>
            </motion.div>
          </motion.div>

          {/* Compact Cards Grid for Tablet/Mobile (<xl) with scroll scaling */}
          <motion.div
            style={
              prefersReducedMotion
                ? undefined
                : { scale: mobileCardsScale, y: mobileCardsY }
            }
            className="xl:hidden mt-12 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl"
          >
            {FLOATING_INVOICES.slice(0, 2).map((card, i) => (
              <motion.div
                key={card.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.55 + i * 0.1 }}
                className="rounded-lg border border-white/[0.12] bg-[#11130F] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                  <span className="font-mono font-semibold text-[#F7F8F5]">{card.invoiceNo}</span>
                  <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#D5FF32] text-[#090B08]">
                    {card.statusLabel}
                  </span>
                </div>
                <div className="mt-2 text-[#A1A69C]">{card.vendor}</div>
                <div className="mt-1 font-mono text-[#F7F8F5] flex items-center justify-between tabular-nums">
                  <span>{card.amount}</span>
                  <span className="text-[#D5FF32]">{card.confidence}</span>
                </div>
              </motion.div>
            ))}
          </motion.div>

          {/* Scroll cue at bottom of desktop viewport */}
          {!prefersReducedMotion && (
            <motion.a
              href="#intelligence"
              aria-label="Scroll to Invoice Intelligence"
              style={{ opacity: scrollCueOpacity }}
              className="hidden xl:flex flex-col items-center gap-2 absolute bottom-6 left-1/2 -translate-x-1/2 text-[10px] font-mono uppercase tracking-[0.22em] text-[#6E736A] hover:text-[#D5FF32] transition-colors"
            >
              <span>Scroll</span>
              <motion.span
                animate={{ y: [0, 5, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              >
                <ArrowDown className="w-3.5 h-3.5 text-[#D5FF32]" aria-hidden="true" />
              </motion.span>
            </motion.a>
          )}
        </section>

        {/* SECTION 2: Invoice Intelligence (Scroll-Driven Extraction & SVG Connectors) */}
        <section
          id="intelligence"
          ref={intelligenceRef}
          className="border-t border-white/[0.08] py-24 sm:py-32 px-6"
        >
          <div className="max-w-7xl mx-auto">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-2xl mb-14"
            >
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#D5FF32]">
                01. Invoice Intelligence
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#F7F8F5] mt-3">
                Every printed line mapped to deterministic truth.
              </h2>
              <p className="mt-4 text-base text-[#A1A69C] leading-relaxed">
                Multimodal extraction reads header metadata, GSTIN numbers, and line-item schedules
                verbatim without guessing missing values.
              </p>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {/* Left: Large Invoice Document Sheet with Live Scan Hairline */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, x: -24 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                className="relative overflow-hidden lg:col-span-5 rounded-xl border border-white/[0.12] bg-[#11130F] p-6 space-y-5 font-mono text-xs"
              >
                {!prefersReducedMotion && (
                  <motion.div
                    aria-hidden="true"
                    animate={{ y: ['0%', '460%', '0%'] }}
                    transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute inset-x-0 top-10 h-12 bg-gradient-to-b from-transparent via-[#D5FF32]/[0.08] to-transparent border-y border-[#D5FF32]/20"
                  />
                )}

                <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
                  <div>
                    <div className="text-[11px] text-[#6E736A]">SUPPLIER ENTITY</div>
                    <div className="text-sm font-semibold text-[#F7F8F5] mt-1">
                      Apex Cloud Infrastructure Pvt Ltd
                    </div>
                    <div className="text-[#A1A69C] mt-0.5">Bandra East, Mumbai 400051</div>
                  </div>
                  <div className="text-right">
                    <span className="inline-block bg-[#D5FF32] text-[#090B08] text-[10px] font-bold px-2 py-0.5 rounded">
                      TAX INVOICE
                    </span>
                    <div className="text-[#F7F8F5] font-semibold mt-1.5 tabular-nums">
                      INV-2026-0842
                    </div>
                    <div className="text-[#A1A69C] tabular-nums">2026-12-02</div>
                  </div>
                </div>

                <div className="p-3 rounded border border-[#D5FF32]/40 bg-[#D5FF32]/[0.05] flex items-center justify-between">
                  <span className="text-[#A1A69C]">GSTIN</span>
                  <span className="text-[#D5FF32] font-semibold tabular-nums">27AABCA1234F1Z5</span>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div className="flex justify-between text-[11px] text-[#6E736A] border-b border-white/[0.06] pb-1.5">
                    <span>DESCRIPTION</span>
                    <span>AMOUNT</span>
                  </div>
                  <div className="flex justify-between text-[#F7F8F5] tabular-nums">
                    <span>4 × GPU Inference Node</span>
                    <span>1,80,000.00</span>
                  </div>
                  <div className="flex justify-between text-[#F7F8F5] tabular-nums">
                    <span>2 × Managed NVMe Storage</span>
                    <span>25,000.00</span>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/[0.08] space-y-1.5 tabular-nums">
                  <div className="flex justify-between text-[#A1A69C]">
                    <span>Subtotal</span>
                    <span>2,05,000.00</span>
                  </div>
                  <div className="flex justify-between text-[#A1A69C]">
                    <span>Discount</span>
                    <span>- 5,000.00</span>
                  </div>
                  <div className="flex justify-between text-[#A1A69C]">
                    <span>CGST (9%) + SGST (9%)</span>
                    <span>36,000.00</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-[#F7F8F5] pt-2 border-t border-white/[0.08]">
                    <span>GRAND TOTAL</span>
                    <span className="text-[#D5FF32]">INR 2,36,000.00</span>
                  </div>
                </div>
              </motion.div>

              {/* Center: Scroll-Linked Animated Connecting SVG Lines */}
              <div className="hidden lg:flex lg:col-span-2 justify-center items-center h-80">
                <svg
                  viewBox="0 0 120 340"
                  className="w-full h-full overflow-visible"
                  aria-hidden="true"
                >
                  <path
                    d="M 0 40 C 55 40, 65 40, 120 40"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M 0 130 C 55 130, 65 130, 120 130"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M 0 215 C 55 215, 65 215, 120 215"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M 0 300 C 55 300, 65 300, 120 300"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="1.5"
                  />

                  <motion.path
                    d="M 0 40 C 55 40, 65 40, 120 40"
                    fill="none"
                    stroke="#D5FF32"
                    strokeWidth="2"
                    style={prefersReducedMotion ? undefined : { pathLength: line1Progress }}
                  />
                  <motion.path
                    d="M 0 130 C 55 130, 65 130, 120 130"
                    fill="none"
                    stroke="#D5FF32"
                    strokeWidth="2"
                    style={prefersReducedMotion ? undefined : { pathLength: line2Progress }}
                  />
                  <motion.path
                    d="M 0 215 C 55 215, 65 215, 120 215"
                    fill="none"
                    stroke="#D5FF32"
                    strokeWidth="2"
                    style={prefersReducedMotion ? undefined : { pathLength: line3Progress }}
                  />
                  <motion.path
                    d="M 0 300 C 55 300, 65 300, 120 300"
                    fill="none"
                    stroke="#D5FF32"
                    strokeWidth="2"
                    style={prefersReducedMotion ? undefined : { pathLength: line4Progress }}
                  />
                </svg>
              </div>

              {/* Right: Sequentially Highlighted Extracted Fields */}
              <div className="lg:col-span-5 space-y-3">
                {INTELLIGENCE_ROWS.map((row, idx) => (
                  <IntelligenceRowItem
                    key={row.key}
                    row={row}
                    index={idx}
                    scrollProgress={intelScroll}
                    prefersReducedMotion={prefersReducedMotion}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: Processing Sequence (UPLOAD -> EXTRACT -> VERIFY -> AUDIT) */}
        <section
          id="pipeline"
          ref={pipelineRef}
          className="border-t border-white/[0.08] bg-[#0D0F0B] py-24 sm:py-32 px-6"
        >
          <div className="max-w-7xl mx-auto">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14"
            >
              <div className="max-w-2xl">
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#D5FF32]">
                  02. Observable Pipeline
                </p>
                <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#F7F8F5] mt-3">
                  Upload. Extract. Verify. Audit.
                </h2>
              </div>
              <p className="text-sm text-[#A1A69C] max-w-md">
                Nine real Server-Sent Event stages stream directly from the backend so every
                compliance gate completes before reporting.
              </p>
            </motion.div>

            {/* Scroll-linked horizontal rail */}
            <div className="relative h-1 bg-white/[0.08] mb-10 rounded-full overflow-hidden">
              <motion.div
                style={prefersReducedMotion ? undefined : { scaleX: pipeRailScale }}
                className="h-full bg-[#D5FF32] origin-left"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {PIPELINE_STEPS.map((step, i) => (
                <motion.div
                  key={step.code}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                  transition={{ duration: 0.65, delay: i * 0.1, ease: [0.16, 1, 0.3, 1] }}
                  className="p-6 rounded-xl border border-white/[0.1] hover:border-[#D5FF32]/40 bg-[#11130F] flex flex-col justify-between gap-6 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#6E736A] tabular-nums">
                      STAGE {step.code}
                    </span>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#D5FF32] text-[#090B08]">
                      {step.stage}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#F7F8F5]">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-xs text-[#A1A69C] leading-relaxed">{step.detail}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: Financial Audit & Validation Interface */}
        <section
          id="validation"
          ref={validationRef}
          className="border-t border-white/[0.08] py-24 sm:py-32 px-6"
        >
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 space-y-5"
            >
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#D5FF32]">
                03. Deterministic Validation
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#F7F8F5]">
                Zero silent rounding. Zero hallucinated totals.
              </h2>
              <p className="text-base text-[#A1A69C] leading-relaxed">
                Deterministic TypeScript checks reconcile every line item, discount, CGST/SGST vs
                IGST tax split, calendar date, and workspace duplicate before approving payment.
              </p>
              <div className="pt-2 space-y-3 text-sm text-[#D4D6D0]">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#D5FF32] shrink-0" aria-hidden="true" />
                  <span>Local 15-character GSTIN format &amp; MOD-36 check digit verification</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#D5FF32] shrink-0" aria-hidden="true" />
                  <span>Inline field editing with instant backend re-validation</span>
                </div>
              </div>
            </motion.div>

            <motion.div
              style={prefersReducedMotion ? undefined : { y: auditCardY }}
              className="lg:col-span-7 rounded-xl border border-white/[0.12] bg-[#11130F] overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between bg-[#0D0F0B]">
                <span className="font-mono text-xs text-[#F7F8F5]">
                  RECONCILIATION MATRIX · INV-2026-0842
                </span>
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-[#D5FF32] text-[#090B08]">
                  PASS · 0/100 RISK
                </span>
              </div>

              <div className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs tabular-nums">
                  <div className="p-3.5 rounded-lg bg-[#090B08] border border-white/[0.08]">
                    <div className="text-[#6E736A]">PRINTED TOTAL</div>
                    <div className="text-base font-bold text-[#F7F8F5] mt-1">INR 2,36,000.00</div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#090B08] border border-white/[0.08]">
                    <div className="text-[#6E736A]">COMPUTED TOTAL</div>
                    <div className="text-base font-bold text-[#F7F8F5] mt-1">INR 2,36,000.00</div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#090B08] border border-[#D5FF32]/40">
                    <div className="text-[#A1A69C]">VARIANCE (Δ)</div>
                    <div className="text-base font-bold text-[#D5FF32] mt-1">INR 0.00</div>
                  </div>
                </div>

                {/* Animated confidence bar */}
                <div className="p-4 rounded-lg bg-[#090B08] border border-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#A1A69C]">Extraction Confidence</span>
                    <span className="text-[#D5FF32] font-semibold tabular-nums">99.2%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                    <motion.div
                      style={prefersReducedMotion ? undefined : { scaleX: auditBarWidth }}
                      className="h-full bg-[#D5FF32] origin-left"
                    />
                  </div>
                </div>

                <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-lg bg-[#090B08] text-xs">
                  {VALIDATION_CHECKLIST.map(([rule, state], i) => (
                    <motion.div
                      key={rule}
                      initial={prefersReducedMotion ? false : { opacity: 0, x: 14 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, amount: 0.4 }}
                      transition={{ duration: 0.5, delay: i * 0.09, ease: [0.16, 1, 0.3, 1] }}
                      className="px-4 py-3 flex items-center justify-between gap-4"
                    >
                      <span className="text-[#D4D6D0]">{rule}</span>
                      <span className="font-mono text-[#D5FF32] font-semibold">{state}</span>
                    </motion.div>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* SECTION 5: Floating Dashboard Composition & Platform Features */}
        <section
          id="platform"
          ref={platformRef}
          className="border-t border-white/[0.08] bg-[#0D0F0B] py-24 sm:py-32 px-6"
        >
          <div className="max-w-7xl mx-auto">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="text-center max-w-2xl mx-auto mb-16"
            >
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#D5FF32]">
                04. Complete Platform
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#F7F8F5] mt-3">
                Built for audit teams, finance ops, and global workflows.
              </h2>
            </motion.div>

            <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Main Floating Dashboard Composition */}
              <motion.div
                style={prefersReducedMotion ? undefined : { y: platMainY }}
                className="lg:col-span-8 rounded-xl border border-white/[0.12] bg-[#11130F] p-6 space-y-6"
              >
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                  <div className="font-display text-sm font-bold text-[#F7F8F5]">
                    Enterprise Workspace Snapshot
                  </div>
                  <span className="font-mono text-xs text-[#D5FF32]">LIVE · ISOLATED DEMO</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-lg bg-[#090B08] border border-white/[0.08]">
                    <div className="text-xs text-[#A1A69C]">Mean Confidence</div>
                    <div className="text-2xl font-bold text-[#D5FF32] mt-1">
                      <AnimatedCounter value={99} suffix="%" startOnView />
                    </div>
                  </div>
                  <div className="p-4 rounded-lg bg-[#090B08] border border-white/[0.08]">
                    <div className="text-xs text-[#A1A69C]">Backend Stages</div>
                    <div className="text-2xl font-bold text-[#F7F8F5] mt-1">
                      <AnimatedCounter value={9} startOnView />
                    </div>
                  </div>
                  <div className="p-4 rounded-lg bg-[#090B08] border border-white/[0.08]">
                    <div className="text-xs text-[#A1A69C]">Doc Formats</div>
                    <div className="text-2xl font-bold text-[#F7F8F5] mt-1">
                      <AnimatedCounter value={8} startOnView />
                    </div>
                  </div>
                  <div className="p-4 rounded-lg bg-[#090B08] border border-white/[0.08]">
                    <div className="text-xs text-[#A1A69C]">Audit Value Tracked</div>
                    <div className="text-2xl font-bold text-[#F7F8F5] mt-1">
                      <AnimatedCounter value={564620} prefix="₹" startOnView />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/[0.08]">
                  <span className="text-xs text-[#A1A69C]">
                    Includes Firebase Auth + Firestore cloud sync, JSON/CSV/PDF exports, and inline
                    re-validation.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#D5FF32] text-[#090B08] text-xs font-bold hover:bg-[#E2FF66] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Open Dashboard</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </motion.div>

              {/* Floating Side Modules: Document Analysis & Live Translation */}
              <motion.div
                style={prefersReducedMotion ? undefined : { y: platFloatY }}
                className="lg:col-span-4 flex flex-col gap-6"
              >
                <motion.button
                  type="button"
                  onClick={() => (onSelectFeature ? onSelectFeature('analyze') : onOpenDashboard())}
                  whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex-1 text-left rounded-xl border border-white/[0.12] hover:border-[#D5FF32]/50 bg-[#11130F] p-6 space-y-3 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-5 h-5 text-[#D5FF32]" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-[#F7F8F5]">
                    Analyze Docs &amp; Files
                  </h3>
                  <p className="text-xs text-[#A1A69C] leading-relaxed">
                    Upload PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) files to
                    summarize key points, extract structured data, and ask grounded questions.
                  </p>
                </motion.button>

                <motion.button
                  type="button"
                  onClick={() => (onSelectFeature ? onSelectFeature('translate') : onOpenDashboard())}
                  whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex-1 text-left rounded-xl border border-white/[0.12] hover:border-[#D5FF32]/50 bg-[#11130F] p-6 space-y-3 transition-colors cursor-pointer"
                >
                  <Languages className="w-5 h-5 text-[#D5FF32]" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-[#F7F8F5]">
                    Live Speech Translation
                  </h3>
                  <p className="text-xs text-[#A1A69C] leading-relaxed">
                    Real-time 16kHz/24kHz PCM voice-to-voice translation across global supplier and
                    finance teams with live input and output transcripts.
                  </p>
                </motion.button>
              </motion.div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] bg-[#090B08]">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6E736A]">
          <span className="font-display font-bold text-[#F7F8F5]">VERIFLOW AI</span>
          <span>Obsidian Financial Audit · Multimodal Extraction · Real-Time Translation</span>
        </div>
      </footer>
    </div>
  );
}
