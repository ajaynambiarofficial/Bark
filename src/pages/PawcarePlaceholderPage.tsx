import type { LucideIcon } from "lucide-react";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { ComingSoonArtwork } from "../components/ui/ComingSoonArtwork";

interface PawcarePlaceholderPageProps {
  title: string;
  icon: LucideIcon;
}

export function PawcarePlaceholderPage({ title, icon: Icon }: PawcarePlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pawcare" title={title} description={`${title} tools for the Pawcare team.`} />
      {title === "Pharmacy" ? (
        <Card className="grid min-h-72 overflow-hidden border-amber-200 bg-[#fff9ec] sm:grid-cols-[1fr_280px]">
          <div className="flex flex-col justify-center p-7 sm:p-10">
            <span className="grid size-12 place-items-center rounded-full bg-warning-soft text-warning"><Icon size={22} aria-hidden="true" /></span>
            <h2 className="mt-4 text-xl font-semibold text-primary">Pharmacy workspace</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-secondary">We’re building a simpler way to manage pharmacy services. This space will be ready soon.</p>
          </div>
          <div className="flex items-center justify-center bg-[#f5ad3c] p-4 sm:p-5">
            <ComingSoonArtwork imageClassName="w-full max-w-[250px] rounded-2xl shadow-md" />
          </div>
        </Card>
      ) : (
        <Card className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-strong"><Icon size={22} aria-hidden="true" /></span>
          <h2 className="mt-4 text-base font-semibold text-primary">{title} workspace</h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-secondary">This Pawcare section is ready for its upcoming workflow.</p>
        </Card>
      )}
    </div>
  );
}
