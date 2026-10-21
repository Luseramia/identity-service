import { useId, useMemo } from "react";
import bearMarkup from "../assets/pink-bear.svg?raw";

/** Inline our own SVG so its eyes, ears and bow can move independently. */
export default function LivingBear({ className = "" }: { className?: string }) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const markup = useMemo(() => bearMarkup
    .replace(/id="([^"]+)"/g, (_, id: string) => `id="teddy-${prefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#teddy-${prefix}-${id})`), [prefix]);
  return <div className={`living-bear ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />;
}
