import { AnimatePresence, motion } from "motion/react";

/* Мягкие цветные пятна, которые медленно плывут на фоне */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="bg-blob b1" />
      <div className="bg-blob b2" />
      <div className="bg-blob b3" />
    </div>
  );
}

const MicIcon = () => (
  <svg viewBox="0 0 24 24" className="size-20 drop-shadow" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="white" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
  </svg>
);

function Bars({ wild }) {
  // Эквалайзер: «wild» — когда слушаем (неровно), иначе — когда говорим (ритмично)
  const base = wild ? [0.5, 0.9, 0.6, 1, 0.7] : [0.45, 0.8, 1, 0.8, 0.45];
  return (
    <div className="flex h-20 items-center gap-2">
      {base.map((h, i) => (
        <motion.span
          key={i}
          className="w-3 rounded-full bg-white shadow"
          style={{ height: "100%", originY: 0.5 }}
          initial={{ scaleY: 0.2 }}
          animate={{ scaleY: [0.25, h, 0.35, h * 0.8, 0.25] }}
          transition={{ duration: wild ? 0.9 + i * 0.13 : 1.1, repeat: Infinity, delay: i * 0.09, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

function Dots() {
  return (
    <div className="flex gap-3">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-5 rounded-full bg-white shadow"
          animate={{ y: [0, -14, 0], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

const ICONS = {
  idle: <MicIcon />,
  disabled: <MicIcon />,
  listening: <Bars wild />,
  thinking: <Dots />,
  speaking: <Bars />,
};

/* Главный шар: idle → listening → thinking → speaking */
export function Orb({ state, onPress, label }) {
  const disabled = state === "disabled";
  return (
    <div className="relative grid size-64 place-items-center">
      {/* Расходящиеся волны, пока слушаем */}
      <AnimatePresence>
        {state === "listening" &&
          [0, 1, 2].map((i) => (
            <motion.span
              key={`ring${i}`}
              className="absolute size-48 rounded-full border-4"
              style={{ borderColor: "var(--orb-a)" }}
              initial={{ scale: 1, opacity: 0.7 }}
              animate={{ scale: 1.55, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2, repeat: Infinity, delay: i * 0.66, ease: "easeOut" }}
            />
          ))}
      </AnimatePresence>

      {/* Мягкое свечение */}
      <motion.span
        aria-hidden
        className="absolute size-52 rounded-full blur-2xl"
        style={{ background: "radial-gradient(circle, var(--orb-a), transparent 70%)" }}
        animate={{
          opacity: disabled ? 0 : state === "speaking" ? [0.5, 0.9, 0.5] : [0.35, 0.6, 0.35],
          scale: state === "speaking" ? [1, 1.15, 1] : [1, 1.06, 1],
        }}
        transition={{ duration: state === "speaking" ? 1.2 : 4, repeat: Infinity, ease: "easeInOut" }}
      />

      <motion.button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onPress}
        className={`orb-core relative grid size-48 place-items-center rounded-full shadow-[0_20px_50px_-12px_oklch(0.45_0.12_230/0.55)] outline-none focus-visible:ring-4 focus-visible:ring-[var(--focus)] ${
          state === "thinking" ? "fast" : ""
        } ${disabled ? "cursor-not-allowed opacity-45 grayscale" : "cursor-pointer"}`}
        animate={{ scale: state === "listening" ? 1.08 : state === "idle" ? [1, 1.035, 1] : 1 }}
        transition={state === "idle" ? { duration: 3.5, repeat: Infinity, ease: "easeInOut" } : { type: "spring", stiffness: 260, damping: 18 }}
        whileTap={disabled ? undefined : { scale: 0.92 }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={state === "disabled" ? "idle" : state}
            className="grid place-items-center"
            initial={{ opacity: 0, scale: 0.6, rotate: -10 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.6, rotate: 10 }}
            transition={{ type: "spring", stiffness: 380, damping: 24 }}
          >
            {ICONS[state]}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </div>
  );
}

/* Текст, который появляется слово за словом */
export function WordReveal({ text, className }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <p className={className} aria-label={text}>
      {words.map((w, i) => (
        <motion.span
          key={`${i}-${w}`}
          aria-hidden
          className="inline-block"
          initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 0.35, delay: Math.min(i * 0.045, 2) }}
        >
          {w}
          {i < words.length - 1 ? " " : ""}
        </motion.span>
      ))}
    </p>
  );
}

/* Плавная смена подписи под шаром */
export function SwapText({ children, className }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.p
        key={typeof children === "string" ? children : undefined}
        className={className}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.25 }}
      >
        {children}
      </motion.p>
    </AnimatePresence>
  );
}

export function weatherEmoji(text = "") {
  const t = text.toLowerCase();
  if (t.includes("гроз")) return "⛈️";
  if (t.includes("снег") || t.includes("крупа")) return "❄️";
  if (t.includes("дожд") || t.includes("ливень") || t.includes("морось")) return "🌧️";
  if (t.includes("туман")) return "🌫️";
  if (t.includes("пасмурно")) return "☁️";
  if (t.includes("облач")) return "⛅";
  return "☀️";
}
