interface BrandMarkProps {
  festive?: boolean;
  size?: 'sm' | 'md';
  tone?: 'light' | 'dark';
}

export function BrandMark({ festive = true, size = 'md', tone = 'light' }: BrandMarkProps) {
  const iconBox = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const textClass = size === 'sm' ? 'text-[17px]' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <span className={`relative inline-flex ${iconBox} items-center justify-center shrink-0`}>
        {/* SafeMap AI Shield Crest */}
        <svg
          viewBox="0 0 36 36"
          className="h-full w-full drop-shadow-[0_4px_10px_rgba(26,79,214,0.28)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="smShieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1D56E0" />
              <stop offset="55%" stopColor="#1644B8" />
              <stop offset="100%" stopColor="#0F7659" />
            </linearGradient>
          </defs>
          <path
            d="M18 3.5L6.5 8v8.4c0 7.7 4.9 13.7 11.5 16.1 6.6-2.4 11.5-8.4 11.5-16.1V8L18 3.5z"
            fill="url(#smShieldGrad)"
            stroke={tone === 'dark' ? '#08142B' : '#FFFFFF'}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="15.5" r="3.2" fill="#FFFFFF" />
          <path
            d="M18 24.5c0 0 5.4-5.2 5.4-9a5.4 5.4 0 1 0-10.8 0c0 3.8 5.4 9 5.4 9z"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.7"
            strokeLinejoin="round"
            opacity="0.92"
          />
        </svg>

        {/* Tasteful New Year Santa Hat perched gently over top-left corner */}
        {festive && (
          <svg
            viewBox="0 0 32 24"
            className="pointer-events-none absolute -top-2.5 -left-2 h-[22px] w-[28px] -rotate-[18deg] drop-shadow-[0_2px_3px_rgba(15,29,50,0.25)]"
            aria-hidden="true"
          >
            <path
              d="M5 17C5.8 9.2 11.2 4.2 18.6 3.5c3.5-.3 7.2 1.2 8.7 4.8-2.2-.8-4.5-.9-6.6 1.2-1.9 1.9-2.8 4.8-3.2 7.5H5z"
              fill="#C81E3A"
            />
            <path
              d="M9.5 14.5c.8-4.8 4.3-8.1 9.1-8.7"
              stroke="#F87171"
              strokeWidth="1.4"
              strokeLinecap="round"
              fill="none"
              opacity="0.55"
            />
            <circle cx="27.2" cy="8.7" r="2.7" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.6" />
            <rect
              x="2.8"
              y="15.4"
              width="17.2"
              height="4.8"
              rx="2.4"
              fill="#FFFFFF"
              stroke="#E2E8F0"
              strokeWidth="0.6"
            />
          </svg>
        )}
      </span>

      <span
        className={`${textClass} font-display font-semibold tracking-[-0.01em] ${
          tone === 'dark' ? 'text-white' : 'text-[#08142B]'
        }`}
      >
        SafeMap <span className={tone === 'dark' ? 'text-[#5FE3D2]' : 'text-[#0E8F80]'}>AI</span>
      </span>
    </span>
  );
}
