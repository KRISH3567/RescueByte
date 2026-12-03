import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  href?: string;
}

export function BrandLogo({ size = "md", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 24 : size === "lg" ? 44 : 28;
  const wordmarkCls =
    size === "sm"
      ? "font-display text-[17px] tracking-tight text-[#0F172A]"
      : size === "lg"
        ? "font-display text-2xl tracking-tight text-[#0F172A]"
        : "font-display text-[20px] tracking-tight text-[#0F172A]";

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 text-[#0F172A] hover:opacity-90"
    >
      <img
        src="/images/rescuebyte-logo.png"
        alt="RescueByte logo"
        width={iconPx}
        height={iconPx}
        className="shrink-0 object-contain"
        style={{ width: iconPx, height: iconPx }}
      />
      <span className={wordmarkCls}>RescueByte</span>
    </Link>
  );
}
