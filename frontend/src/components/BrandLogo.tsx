import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  tone?: "dark" | "light";
  href?: string;
}

export function BrandLogo({ size = "md", tone = "dark", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 30 : 40;
  const rescueColor = tone === "light" ? "text-[#FFFFFF]" : "text-[#141715]";
  const byteColor = tone === "light" ? "text-[#86EFAC]" : "text-[#16462F]";

  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-3 hover:opacity-90"
    >
      <img
        src="/images/rescuebyte-logo.png"
        alt="RescueByte mark"
        width={iconPx}
        height={iconPx}
        className={
          tone === "light"
            ? "shrink-0 rounded-lg bg-[#F7F3EA] object-contain p-0.5"
            : "shrink-0 rounded-lg object-contain mix-blend-multiply"
        }
        style={{ width: iconPx, height: iconPx }}
      />
      <span
        className={
          size === "sm"
            ? `font-display text-[20px] font-bold leading-none tracking-[-0.03em] ${rescueColor}`
            : `font-display text-[26px] font-bold leading-none tracking-[-0.035em] sm:text-[28px] ${rescueColor}`
        }
      >
        Rescue<span className={byteColor}>Byte</span>
      </span>
    </Link>
  );
}
