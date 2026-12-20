/** Oversized footer wordmark, cropped at the bottom edge for an editorial finish. */
export default function GradientWordmark() {
  return (
    <div
      aria-hidden="true"
      className="relative z-10 mt-6 select-none overflow-hidden px-2 md:mt-10"
    >
      <p
        className="translate-y-[14%] whitespace-nowrap text-center font-display leading-[0.8] tracking-tighter"
        style={{
          fontSize: "clamp(6rem, 27vw, 26rem)",
          backgroundImage:
            "linear-gradient(180deg, oklch(0.94 0.015 110 / 0.9) 0%, oklch(0.94 0.015 110 / 0.04) 78%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
        }}
      >
        Leafora
      </p>
    </div>
  );
}
