import { ExternalLink } from "lucide-react";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

const vetPmsUrl = "https://vetpms.com/login";

export function VetPmsPage() {
  return <div className="space-y-4">
    <PageHeader
      eyebrow="Pawcare"
      title="VETPMS"
      description="Use your existing VETPMS account inside Bark."
      action={<a href={vetPmsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default bg-elevated px-3 text-sm font-medium text-secondary transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ExternalLink size={16} aria-hidden="true" />Open full site</a>}
    />
    <Card className="overflow-hidden p-0">
      <iframe
        title="VETPMS login and clinic system"
        src={vetPmsUrl}
        className="h-[calc(100vh-11rem)] min-h-[620px] w-full bg-white"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="clipboard-read; clipboard-write"
      />
    </Card>
    <p className="text-xs text-muted">If VETPMS does not keep you signed in here, use Open full site. Embedded sign-in depends on VETPMS cookie settings and browser privacy settings.</p>
  </div>;
}
