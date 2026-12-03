import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  href?: string;
}

export function BrandLogo({ size = "md", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 22 : 26;
  const wordmarkCls =
    size === "sm"
      ? "font-display text-[17px] tracking-tight text-[#F3EFE6]"
      : "font-display text-[20px] tracking-tight text-[#F3EFE6]";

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
        <path
          d="M14 3L23.5 8.5V19.5L14 25L4.5 19.5V8.5L14 3Z"
          stroke="#C9A461"
          strokeWidth="1.5"
        />
        <path
          d="M9.5 14.5C9.5 11.8 11.7 9.5 14.5 9.5H18V13C18 15.8 15.8 18 13 18H9.5V14.5Z"
          stroke="#F3EFE6"
          strokeWidth="1.35"
        />
      </svg>
      <span className={wordmarkCls}>RescueByte</span>
    </Link>
  );
}
