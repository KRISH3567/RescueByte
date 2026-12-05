import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  tone?: "dark" | "light";
  href?: string;
}

export function BrandLogo({ size = "md", tone = "dark", href = "/" }: BrandLogoProps) {
  const iconPx = size === "sm" ? 30 : 36;
  const wordColor = tone === "light" ? "text-[#FFFFFF]" : "text-[#10281B]";
  const subColor = tone === "light" ? "text-[#9AB5A4]" : "text-[#48504B]";
  const markBg = tone === "light" ? "#1E6B46" : "#134E32";
  const markStroke = tone === "light" ? "#DDF3E6" : "#F4F5F4";

  return (
    <Link
      href={href}
      className="group inline-flex shrink-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#134E32] focus-visible:ring-offset-2"
    >
      <svg
        width={iconPx}
        height={iconPx}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 transition-transform duration-150 group-hover:scale-[1.03]"
      >
        <rect width="36" height="36" rx="9" fill={markBg} />
        <path
          d="M10 15.5H26L24.5 25.5C24.3 26.6 23.4 27.5 22.2 27.5H13.8C12.6 27.5 11.7 26.6 11.5 25.5L10 15.5Z"
          stroke={markStroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M18 15.5V9.5C18 9.5 22.5 9.2 24 12.2C22.2 14.3 19.6 14.8 18 15.5Z"
          fill="#E59F3E"
        />
        <path
          d="M14.5 21.5L17 24L22 19"
          stroke={markStroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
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
          <span className={`hidden sm:block mt-1 text-xs font-medium leading-none tracking-[0.04em] uppercase ${subColor}`}>
            0–40% Surplus & NGO Rescue
          </span>
        )}
      </span>
    </Link>
  );
}
