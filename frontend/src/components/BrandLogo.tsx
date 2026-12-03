import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  href?: string;
}

export function BrandLogo({ size = "md", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 24 : 28;
  const wordmarkCls =
    size === "sm"
      ? "font-display text-[17px] tracking-tight text-[#F3EFE6]"
      : "font-display text-[19px] tracking-tight text-[#F3EFE6]";

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 text-[#F3EFE6] hover:opacity-90"
    >
      <svg
        width={iconPx}
        height={iconPx}
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <polygon
          points="14,2.5 24,8.25 24,19.75 14,25.5 4,19.75 4,8.25"
          stroke="#C9A461"
          strokeWidth="1.25"
        />
        <polygon
          points="14,6.5 20.5,10.25 20.5,17.75 14,21.5 7.5,17.75 7.5,10.25"
          stroke="rgba(243, 239, 230, 0.24)"
          strokeWidth="1"
        />
        <path
          d="M11 14H17M14 11V17"
          stroke="#F3EFE6"
          strokeWidth="1.25"
          strokeLinecap="square"
        />
      </svg>
      <span className={wordmarkCls}>RescueByte</span>
    </Link>
  );
}
