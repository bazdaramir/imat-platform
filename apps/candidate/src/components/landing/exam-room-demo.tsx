import { AnimatePresence, motion, useInView } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Check, Flag, Wifi } from 'lucide-react';
import { Eyebrow, Reveal, SplitHeading } from './motion-kit';
import type { SiteContent } from '@imat/shared';
import { t } from '@imat/ui';

const QUESTIONS = [
  {
    subject: 'Chemistry',
    n: 37,
    stem: (
      <>
        In the reaction <b className="font-semibold">2H₂ + O₂ → 2H₂O</b>, how many moles of water
        form from 3 mol of O₂ (H₂ in excess)?
      </>
    ),
    options: ['1.5', '3', '4.5', '6', '9'],
    answer: 3,
  },
  {
    subject: 'Biology',
    n: 12,
    stem: <>Which organelle produces most of a eukaryotic cell's ATP?</>,
    options: ['Ribosome', 'Golgi apparatus', 'Mitochondrion', 'Lysosome', 'Nucleus'],
    answer: 2,
  },
  {
    subject: 'Mathematics',
    n: 52,
    stem: (
      <>
        If <i>f</i>(<i>x</i>) = <i>x</i>² + 5<i>x</i>, what is <i>f</i>(−2)?
      </>
    ),
    options: ['−14', '−6', '6', '14', '−2'],
    answer: 1,
  },
];
const LABELS = ['A', 'B', 'C', 'D', 'E'];

type Save = 'idle' | 'saving' | 'saved';

/** A looping, self-playing mock of the exam room: cursor picks an answer, it saves, the navigator fills. */
export function ExamRoomDemo({ content }: { content: SiteContent['examRoom'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-20% 0px' });
  const [q, setQ] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [save, setSave] = useState<Save>('idle');
  const [done, setDone] = useState<number[]>([3, 4, 5, 8, 9, 11, 14, 15, 16, 20, 21]);
  const [secs, setSecs] = useState(98 * 60 + 12);

  // timer ticks only while visible
  useEffect(() => {
    if (!inView) return;
    const timer = setInterval(() => setSecs((s) => (s > 0 ? s - 1 : 100 * 60)), 1000);
    return () => clearInterval(timer);
  }, [inView]);

  // scripted loop
  useEffect(() => {
    if (!inView) return;
    const item = QUESTIONS[q]!;
    const ts: number[] = [];
    setCursor(null);
    setPicked(null);
    setSave('idle');
    ts.push(window.setTimeout(() => setCursor(item.answer), 900));
    ts.push(
      window.setTimeout(() => {
        setPicked(item.answer);
        setSave('saving');
      }, 1900),
    );
    ts.push(
      window.setTimeout(() => {
        setSave('saved');
        setDone((d) => (d.includes(item.n - 1) ? d : [...d, item.n - 1]));
      }, 2600),
    );
    ts.push(window.setTimeout(() => setQ((v) => (v + 1) % QUESTIONS.length), 4600));
    return () => ts.forEach(clearTimeout);
  }, [q, inView]);

  const item = QUESTIONS[q]!;
  const h = Math.floor(secs / 3600),
    m = Math.floor((secs % 3600) / 60),
    s = secs % 60;
  const time = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  return (
    <section
      id="exam-room"
      className="relative scroll-mt-24 overflow-hidden px-5 py-28 md:px-10 md:py-36"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[0.85fr_1.15fr]">
        <div>
          <Reveal>
            <Eyebrow>{content.eyebrow}</Eyebrow>
          </Reveal>
          <SplitHeading
            text={content.title}
            accent={content.accent ? content.accent.split(' ') : []}
            className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
          />
          <Reveal delay={0.15}>
            <ul className="mb-0 mt-8 flex list-none flex-col gap-4 p-0 text-fg/70">
              {(
                [
                  'landing.room.point1',
                  'landing.room.point2',
                  'landing.room.point3',
                  'landing.room.point4',
                ] as const
              ).map((point) => (
                <li key={point} className="flex gap-3">
                  <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok/15">
                    <Check className="h-3 w-3 text-ok" />
                  </span>
                  {t(point)}
                </li>
              ))}
            </ul>
          </Reveal>
        </div>

        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: 60, rotateX: 18 }}
          whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
          viewport={{ once: true, margin: '-10% 0px' }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformPerspective: 1200 }}
          className="relative"
          aria-label={t('landing.room.preview')}
          role="img"
        >
          {/* soft glow: a gradient, not a blur filter (a blur is repainted on every frame of the 3D entrance) */}
          <div
            aria-hidden
            className="absolute -inset-8 rounded-[3rem]"
            style={{
              background:
                'radial-gradient(closest-side, color-mix(in srgb, var(--ea-accent) 14%, transparent), transparent)',
            }}
          />
          <div
            aria-hidden
            dir="ltr"
            lang="en"
            className="relative overflow-hidden rounded-3xl border border-fg/10 bg-[#F7F3EA] text-[#14201B] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]"
          >
            {/* top bar */}
            <div className="flex items-center justify-between border-b border-black/5 bg-white px-5 py-3">
              <div className="text-sm font-semibold">
                IMAT Mock · <span className="text-[#0E7C5A]">{item.subject}</span>
              </div>
              <div className="flex items-center gap-2">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={save}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${save === 'saved' ? 'bg-[#0E7C5A]/10 text-[#0E7C5A]' : 'bg-black/5 text-black/60'}`}
                  >
                    {save === 'saving' ? (
                      <>
                        <motion.span
                          animate={{ rotate: 360 }}
                          transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                          className="inline-block h-3 w-3 rounded-full border-2 border-black/20 border-t-black/60"
                        />
                        Saving…
                      </>
                    ) : save === 'saved' ? (
                      <>
                        <Check className="h-3 w-3" />
                        Saved
                      </>
                    ) : (
                      <>
                        <Wifi className="h-3 w-3" />
                        Online
                      </>
                    )}
                  </motion.span>
                </AnimatePresence>
                <span
                  className={`rounded-full px-3 py-1 font-mono text-sm font-semibold ${secs < 600 ? 'bg-red-100 text-red-700' : 'bg-[#14201B] text-white'}`}
                >
                  {time}
                </span>
              </div>
            </div>

            <div className="grid gap-5 p-5 md:grid-cols-[1fr_190px]">
              {/* question */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-black/45">
                  <span>Question {item.n} of 60</span>
                  <span className="inline-flex items-center gap-1">
                    <Flag className="h-3 w-3" /> Flag
                  </span>
                </div>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={q}
                    initial={{ opacity: 0, x: 30 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -30 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <p className="m-0 text-[15px] leading-relaxed md:text-base">{item.stem}</p>
                    <div className="relative mt-4 flex flex-col gap-2">
                      {item.options.map((o, i) => (
                        <motion.div
                          key={o}
                          animate={picked === i ? { scale: [1, 0.97, 1] } : { scale: 1 }}
                          transition={{ duration: 0.3 }}
                          className={`relative flex items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 text-sm transition-colors ${picked === i ? 'border-[#0E7C5A] bg-[#0E7C5A]/8' : 'border-black/10 bg-white'}`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${picked === i ? 'border-[#0E7C5A] bg-[#0E7C5A] text-white' : 'border-black/20'}`}
                          >
                            {LABELS[i]}
                          </span>
                          {o}
                          {picked === i && (
                            <motion.span
                              className="absolute left-6 top-1/2 h-10 w-10 -translate-y-1/2 rounded-full bg-[#0E7C5A]/25"
                              initial={{ scale: 0, opacity: 1 }}
                              animate={{ scale: 6, opacity: 0 }}
                              transition={{ duration: 0.7 }}
                            />
                          )}
                        </motion.div>
                      ))}
                      {/* fake cursor */}
                      <motion.svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        className="absolute z-10 drop-shadow"
                        initial={false}
                        animate={
                          cursor === null
                            ? { left: '88%', top: '110%', opacity: 0 }
                            : {
                                left: '62%',
                                top: `${(cursor + 0.5) * 20}%`,
                                opacity: 1,
                                scale: picked === cursor ? [1, 0.8, 1] : 1,
                              }
                        }
                        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <path
                          d="M3 2l7 19 2.5-7.5L20 11z"
                          fill="#14201B"
                          stroke="#fff"
                          strokeWidth="1.5"
                          strokeLinejoin="round"
                        />
                      </motion.svg>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* navigator */}
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-black/45">
                  Navigator
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {Array.from({ length: 60 }, (_, i) => {
                    const answered = done.includes(i);
                    const current = i === item.n - 1;
                    const flagged = i === 6 || i === 27;
                    return (
                      <motion.div
                        key={i}
                        animate={answered && current ? { scale: [1, 1.25, 1] } : {}}
                        className={`flex aspect-square items-center justify-center rounded-md text-[9px] font-semibold ${current ? 'ring-2 ring-[#0E7C5A]' : ''} ${answered ? 'bg-[#14201B] text-white' : flagged ? 'bg-accent text-black' : 'bg-black/5 text-black/40'}`}
                      >
                        {i + 1}
                      </motion.div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-black/50">
                  <span className="inline-flex items-center gap-1">
                    <i className="h-2 w-2 rounded-sm bg-[#14201B]" />
                    Answered
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <i className="h-2 w-2 rounded-sm bg-accent" />
                    Flagged
                  </span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
