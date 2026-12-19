import Link from "next/link";

type LogoSize = "sm" | "md" | "lg";

export function BrandMark({ size = "md" }: { size?: LogoSize }) {
  return (
    <svg
      className={`brand-mark-svg brand-mark-${size}`}
      viewBox="0 0 44 44"
      role="img"
      aria-label="FlowForge logo"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="44" height="44" rx="12" fill="currentColor" />
      <path d="M13 11.5V32.5" stroke="#F5F2EA" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M13 12H30" stroke="#F5F2EA" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M13 22H24.5" stroke="#F5F2EA" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="30.5" cy="12" r="3.4" fill="#F5F2EA" />
      <circle cx="24.5" cy="22" r="3.4" fill="#F5F2EA" />
      <circle cx="13" cy="32.5" r="3.4" fill="#F5F2EA" />
    </svg>
  );
}

export function BrandLogo({
  size = "md",
  variant = "dark",
  href,
  showTagline = true,
  className = ""
}: {
  size?: LogoSize;
  variant?: "light" | "dark";
  href?: string;
  showTagline?: boolean;
  className?: string;
}) {
  const content = (
    <span className={`brand-lockup brand-lockup-${variant} brand-lockup-${size} ${className}`.trim()}>
      <BrandMark size={size} />
      <span className="brand-wordmark-wrap">
        <span className="brand-wordmark">
          Flow<span className="brand-wordmark-accent">Forge</span>
        </span>
        {showTagline && <span className="brand-tagline">Business Automation</span>}
      </span>
    </span>
  );
  return href ? <Link href={href} className="brand-lockup-link" aria-label="FlowForge home">{content}</Link> : content;
}
