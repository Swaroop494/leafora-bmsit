import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useId, useRef } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { USN_HINT, parseUsn } from "@/lib/usn";

gsap.registerPlugin(useGSAP);

interface UsnFieldProps {
  registration: UseFormRegisterReturn;
  value: string;
  error?: string | undefined;
}

/**
 * Free-text USN input. Once the typed USN is valid, a single quiet line confirms what it decodes
 * to (branch and batch), so a typo shows up before the form is submitted.
 */
export function UsnField({ registration, value, error }: UsnFieldProps) {
  const scope = useRef<HTMLDivElement>(null);
  const wasValid = useRef(false);
  const id = useId();
  const parsed = parseUsn(value);

  // Plays once each time the USN becomes valid, never per keystroke.
  useGSAP(
    () => {
      const valid = parsed !== null;
      if (valid && !wasValid.current) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        gsap.fromTo(
          "[data-usn-decoded]",
          reduce ? { opacity: 0 } : { clipPath: "inset(0 100% 0 0)" },
          reduce
            ? { opacity: 1, duration: 0.2, clearProps: "opacity" }
            : {
                clipPath: "inset(0 0% 0 0)",
                duration: 0.45,
                ease: "expo.out",
                clearProps: "clipPath",
              },
        );
      }
      wasValid.current = valid;
    },
    { scope, dependencies: [parsed !== null] },
  );

  return (
    <div ref={scope}>
      <label htmlFor={id} className="text-sm font-medium">
        USN
      </label>
      <input
        id={id}
        type="text"
        autoComplete="username"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        maxLength={16}
        placeholder={USN_HINT}
        aria-invalid={!!error}
        aria-describedby={`${id}-note`}
        {...registration}
        className={`auth-input mt-1.5 font-mono uppercase tracking-[0.14em] placeholder:tracking-[0.14em] ${
          error ? "border-destructive" : ""
        }`}
      />
      <p id={`${id}-note`} aria-live="polite" className="mt-1.5 min-h-5 text-xs">
        {error ? (
          <span key="error" className="text-destructive">
            {error}
          </span>
        ) : parsed ? (
          <span key="decoded" data-usn-decoded className="inline-block text-healthy">
            {parsed.branchName} · batch of {parsed.batchYear}
          </span>
        ) : (
          <span key="hint" className="text-muted-foreground">
            Type it as printed, e.g. <span className="font-mono">{USN_HINT}</span>
          </span>
        )}
      </p>
    </div>
  );
}
