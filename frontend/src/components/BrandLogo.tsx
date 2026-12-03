import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  tone?: "dark" | "light";
  href?: string;
}

export function BrandLogo({ size = "md", tone = "dark", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 30 : 38;
  const wordColor = tone === "light" ? "text-[#FFFFFF]" : "text-[#10281B]";
  const subColor = tone === "light" ? "text-[#9AB5A4]" : "text-[#48504B]";
  const badgeClass =
    tone === "light"
      ? "shrink-0 rounded-[9px] bg-[#FFFFFF] object-contain p-[2px] ring-1 ring-inset ring-white/20"
      : "shrink-0 rounded-[9px] object-contain ring-1 ring-inset ring-black/10";

  return (
    <Link
      href={href}
      className="group inline-flex shrink-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#134E32] focus-visible:ring-offset-2"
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
              ? `font-display text-[20px] font-bold leading-none tracking-[-0.03em] ${wordColor}`
              : `font-display text-[24px] font-bold leading-none tracking-[-0.035em] sm:text-[26px] ${wordColor}`
          }
        >
          RescueByte
        </span>
        {size === "md" && (
          <span className={`mt-1 text-xs font-medium leading-none tracking-[0.04em] uppercase ${subColor}`}>
            5 km Surplus Rescue
          </span>
        )}
      </span>
    </Link>
  );
}
