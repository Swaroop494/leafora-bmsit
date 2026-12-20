import { useState, useEffect } from "react";
import { getCurrentLanguage, setCurrentLanguage, type LanguageCode } from "@/lib/i18n";
import { Globe } from "lucide-react";

const OPTIONS: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "kn", label: "ಕನ್ನಡ" },
  { code: "hi", label: "हिन्दी" },
];

/** Compact language switch. Designed for the dark floating nav and mobile menu. */
export function LanguageSelector({ className = "" }: { className?: string }) {
  const [lang, setLang] = useState<LanguageCode>("en");

  useEffect(() => {
    setLang(getCurrentLanguage());
    const handler = () => setLang(getCurrentLanguage());
    window.addEventListener("leafora:lang-update", handler);
    return () => window.removeEventListener("leafora:lang-update", handler);
  }, []);

  return (
    <div
      role="group"
      aria-label="Language"
      className={`flex items-center gap-0.5 rounded-full border border-white/10 bg-white/5 p-0.5 text-xs ${className}`}
    >
      <Globe aria-hidden="true" className="ml-2 mr-0.5 size-3.5 text-ink-foreground/50" />
      {OPTIONS.map((opt) => (
        <button
          key={opt.code}
          type="button"
          aria-pressed={lang === opt.code}
          onClick={() => setCurrentLanguage(opt.code)}
          className={`rounded-full px-2.5 py-1 font-medium transition-colors duration-300 ${
            lang === opt.code
              ? "bg-primary text-primary-foreground"
              : "text-ink-foreground/65 hover:text-ink-foreground"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
