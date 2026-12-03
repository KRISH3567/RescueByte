import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  href?: string;
}

export function BrandLogo({ size = "md", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 24 : size === "lg" ? 44 : 28;
  const wordmarkCls =
    size === "sm"
      ? "font-display text-[17px] tracking-tight text-[#F3EFE6]"
      : size === "lg"
        ? "font-display text-2xl tracking-tight text-[#F3EFE6]"
        : "font-display text-[20px] tracking-tight text-[#F3EFE6]";

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 text-[#F3EFE6] hover:opacity-90"
    >
      <img
        src="/images/rescuebyte-logo.png"
        alt="RescueByte logo"
        width={iconPx}
        height={iconPx}
        className="shrink-0 rounded-md object-cover ring-1 ring-inset ring-white/10"
        style={{ width: iconPx, height: iconPx }}
      />
      <span className={wordmarkCls}>RescueByte</span>
    </Link>
  );
}
