import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  tone?: "dark" | "light";
  href?: string;
}

export function BrandLogo({ size = "md", tone = "dark", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 30 : 36;
  const wordColor = tone === "light" ? "text-[#F7F9F8]" : "text-[#10281B]";
  const subColor = tone === "light" ? "text-[#9AB5A4]" : "text-[#58635C]";
  const badgeClass =
    tone === "light"
      ? "shrink-0 rounded-[9px] bg-[#FFFFFF] object-contain p-[2px] ring-1 ring-inset ring-white/25"
      : "shrink-0 rounded-[9px] object-contain ring-1 ring-inset ring-black/10";

  return (
    <Link
      href={href}
      className="group inline-flex shrink-0 items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#134E32] focus-visible:ring-offset-2 rounded-lg"
    >
      <img
        src="/images/rescuebyte-logo.png"
        alt="RescueByte mark"
        width={iconPx}
        height={iconPx}
        className={badgeClass}
        style={{ width: iconPx, height: iconPx }}
      />
      <span className="flex flex-col justify-center">
        <span
          className={
            size === "sm"
              ? `font-display text-[19px] font-bold leading-none tracking-[-0.03em] ${wordColor}`
              : `font-display text-[23px] font-bold leading-none tracking-[-0.035em] sm:text-[25px] ${wordColor}`
          }
        >
          RescueByte
          <span
            aria-hidden="true"
            className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-[#E59F3E] align-baseline"
          />
        </span>
        {size === "md" && (
          <span className={`mt-1 text-[11px] font-medium leading-none tracking-[0.04em] uppercase ${subColor}`}>
            5 km Surplus Rescue
          </span>
        )}
      </span>
    </Link>
  );
}
