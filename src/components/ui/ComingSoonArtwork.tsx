interface ComingSoonArtworkProps {
  className?: string;
  imageClassName?: string;
}

export function ComingSoonArtwork({ className = "", imageClassName = "" }: ComingSoonArtworkProps) {
  return (
    <img
      src="/coming-soon.png"
      alt="A dog and cat in safety helmets beside a Coming Soon sign"
      className={`coming-soon-float block object-contain ${imageClassName} ${className}`}
    />
  );
}
