import type { CSSProperties } from "react";
import cornerUrl from "../assets/candy-corner.svg";
import crystalUrl from "../assets/heart-crystal.svg";

export default function CosmicWorld({ enabled, cosmic, universe }: { enabled: boolean; cosmic: boolean; universe: number }) {
  return <div className="cosmic-world" aria-hidden="true">
    <div className="aurora-canopy"><span /><span /><span /><span /><span /></div>
    <div className="crystal-curtains">{["left", "right"].map((side) => <div key={side} className={`crystal-garland garland-${side}`}>{Array.from({ length: 6 }, (_, i) => <span key={i} style={{
      left: `${i * 19}px`, height: `${78 + (i * 47) % 125}px`, animationDelay: `${i * -.8}s`, "--crystal-size": `${25 + i % 3 * 7}px`,
    } as CSSProperties}><i /><img src={crystalUrl} alt="" /></span>)}</div>)}</div>
    <div className="sparkle-veil">{Array.from({ length: 32 }, (_, i) => <span key={i} className="prism-glint" style={{
      left: `${(i * 37 + 3) % 98}%`, top: `${(i * 29 + 5) % 97}%`,
      width: `${28 + i % 4 * 13}px`, height: `${28 + i % 4 * 13}px`,
      animationDelay: `${i * -.39}s`, animationDuration: `${3.2 + i % 4 * .65}s`,
    }}><i /></span>)}</div>
    <div className="dream-bubbles">{Array.from({ length: 15 }, (_, i) => <span key={i} className="dream-bubble" style={{
      left: `${(i * 31 + 4) % 97}%`, width: `${25 + i % 5 * 10}px`, height: `${25 + i % 5 * 10}px`,
      animationDelay: `${i * -2.9}s`, animationDuration: `${19 + i % 5 * 4}s`,
      "--bubble-drift": `${(i % 2 ? -1 : 1) * (28 + i % 4 * 18)}px`,
    } as CSSProperties}><i /><b>{i % 3 === 0 ? "✧" : "♡"}</b></span>)}</div>
    <div className="enchanted-frame">
      {["north-west", "north-east", "south-west", "south-east"].map((corner) => <img key={corner} className={`frame-corner ${corner}`} src={cornerUrl} alt="" />)}
      {Array.from({ length: 32 }, (_, i) => {
        const edge = Math.floor(i / 8), along = `${7 + (i % 8) * 12}%`;
        const position = edge === 0 ? { left: along, top: "0" } : edge === 1 ? { right: "0", top: along } : edge === 2 ? { left: along, bottom: "0" } : { left: "0", top: along };
        return <i key={i} className="frame-diamond" style={{ ...position, animationDelay: `${i * -.27}s` }} />;
      })}
    </div>
    {enabled && cosmic && universe > 0 && <div key={universe} className="universe-invocation"><span className="universe-ring ring-a" /><span className="universe-ring ring-b" /><span className="universe-ring ring-c" /><div className="universe-whisper">a whole universe of tiny hugs <i>♡</i></div></div>}
  </div>;
}
