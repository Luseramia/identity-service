import { useEffect, useRef, useState } from "react";
import LivingBear from "./LivingBear";

export default function HugCelebration({ enabled, celebration }: { enabled: boolean; celebration: number }) {
  const [visible, setVisible] = useState(false);
  const lastCelebration = useRef(0);
  useEffect(() => {
    if (!enabled) { lastCelebration.current = celebration; setVisible(false); return; }
    if (!celebration || celebration === lastCelebration.current) return;
    lastCelebration.current = celebration;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 5600);
    return () => clearTimeout(timer);
  }, [enabled, celebration]);

  if (!visible || !enabled) return null;
  // Decorative only: the existing success notice announces the actual result.
  return <div key={celebration} className="hug-celebration" aria-hidden="true">
    <div className="hug-aura" />
    <div className="hug-portal portal-first" /><div className="hug-portal portal-second" /><div className="hug-portal portal-third" />
    <div className="hug-visitor"><div className="hug-bubble"><span>✦ WELCOME TO THE CLUB ✦</span><strong>เข้ามาเลย คนพิเศษ ♡</strong></div><LivingBear className="celebration-bear" /><span className="hug-signature">one big hug, just for you.</span></div>
    <div className="hug-hearts">{Array.from({ length: 14 }, (_, i) => <span key={i} style={{ left: `${12 + (i * 29) % 78}%`, top: `${15 + (i * 17) % 60}%`, animationDelay: `${(i % 5) * .12}s`, fontSize: `${18 + i % 4 * 9}px` }}>{i % 3 === 0 ? "✦" : "♡"}</span>)}</div>
  </div>;
}
