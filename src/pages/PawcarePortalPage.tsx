import { ExternalLink } from "lucide-react";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

const pawcareUrl = "https://pawcare.supertails.com/";

export function PawcarePortalPage() {
  return <div className="space-y-4">
    <PageHeader
      eyebrow="Pawcare"
      title="Pawcare"
      description="Access the Supertails Pawcare portal inside Bark."
      action={<a href={pawcareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default bg-elevated px-3 text-sm font-medium text-secondary transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ExternalLink size={16} aria-hidden="true" />Open full site</a>}
    />
    <Card className="overflow-hidden p-0">
      <iframe
        title="Supertails Pawcare portal"
        src={pawcareUrl}
        className="h-[calc(100vh-11rem)] min-h-[620px] w-full bg-white"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="clipboard-read; clipboard-write"
      />
    </Card>
    <p className="text-xs text-muted">If the portal sign-in does not work in the embedded view, use Open full site.</p>
  </div>;
}
