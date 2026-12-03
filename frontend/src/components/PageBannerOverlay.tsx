import React from "react";

interface PageBannerOverlayProps {
  imageSrc: string;
  imageAlt?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  rightSlot?: React.ReactNode;
}

export function PageBannerOverlay({
  imageSrc,
  imageAlt = "",
  eyebrow,
  title,
  subtitle,
  rightSlot,
}: PageBannerOverlayProps) {
  return (
    <section className="relative w-full overflow-hidden border-b border-white/10 bg-[#0E2218] text-[#F4F6F4]">
      <img
        src={imageSrc}
        alt={imageAlt}
        aria-hidden={imageAlt === "" ? true : undefined}
        className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(100deg, rgba(11, 29, 20, 0.96) 0%, rgba(14, 38, 26, 0.89) 55%, rgba(12, 32, 22, 0.82) 100%)",
        }}
      />
      <div className="relative mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-10 lg:px-8">
        <div className="max-w-2xl space-y-2">
          <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
            {eyebrow}
          </p>
          <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.025em] text-white sm:text-4xl">
            {title}
          </h1>
          <p className="text-sm leading-relaxed text-[#D8E3DC]">{subtitle}</p>
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </section>
  );
}
