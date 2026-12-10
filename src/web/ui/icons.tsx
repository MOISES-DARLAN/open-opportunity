interface IconProps {
  size?: number;
}

function Stroke({ size = 20, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const BackIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M15 18l-6-6 6-6" />
  </Stroke>
);

export const SearchIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </Stroke>
);

export const PixIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 3l9 9-9 9-9-9z" />
  </Stroke>
);

export const ChatIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5.2A8 8 0 1 1 21 12z" />
  </Stroke>
);

export const BellIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10 21h4" />
  </Stroke>
);

export const CheckIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M5 12l5 5L20 7" />
  </Stroke>
);

export const CloseIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Stroke>
);

export const UpIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 15l6-6 6 6" />
  </Stroke>
);

export const DownIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 9l6 6 6-6" />
  </Stroke>
);

export const PrintIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 9V3h12v6" />
    <rect x="4" y="9" width="16" height="8" rx="2" />
    <path d="M7 14h10v7H7z" />
  </Stroke>
);

export const CartIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M3 4h2l2.4 10.2a1.5 1.5 0 0 0 1.5 1.1h8.3a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.2" />
    <circle cx="9.5" cy="19.5" r="1.3" />
    <circle cx="17" cy="19.5" r="1.3" />
  </Stroke>
);

export const DishIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 16h16" />
    <path d="M5.5 16a6.5 6.5 0 0 1 13 0" />
    <path d="M12 9.5V8" />
    <path d="M3 19h18" />
  </Stroke>
);

export const ClockIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Stroke>
);

export const UploadIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
  </Stroke>
);

export const DownloadIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />
  </Stroke>
);

export const ListIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </Stroke>
);

export const ChartIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Stroke>
);

export const MoreIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Stroke>
);

export const ReceiptIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 2h12v20l-3-2-3 2-3-2-3 2z" />
    <path d="M9 7h6M9 11h6M9 15h4" />
  </Stroke>
);
