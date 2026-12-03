import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  tone?: "dark" | "light";
  href?: string;
}

export function BrandLogo({ size = "md", tone = "dark", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 24 : 28;
  const textColor = tone === "light" ? "text-[#F8F9F8]" : "text-[#141917]";

  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-2.5 ${textColor} hover:opacity-85`}
    >
      <img
        src="/images/rescuebyte-logo.png"
        alt="RescueByte mark"
        width={iconPx}
        height={iconPx}
        className={
          tone === "light"
            ? "shrink-0 rounded-md bg-white object-contain p-0.5"
            : "shrink-0 rounded-md object-contain"
        }
        style={{ width: iconPx, height: iconPx }}
      />
      <span
        className={
          size === "sm"
            ? "font-display font-bold text-[17px] tracking-[-0.025em]"
            : "font-display font-bold text-[20px] tracking-[-0.025em]"
        }
      >
        RescueByte
      </span>
    </Link>
  );
}
