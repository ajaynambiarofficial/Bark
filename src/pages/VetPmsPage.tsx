import { ExternalLink } from "lucide-react";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

const vetPmsUrl = "https://vetpms.com/login";

export function VetPmsPage() {
  return <div className="space-y-5">
    <PageHeader
      eyebrow="Pawcare"
      title="VETPMS"
      description="Access the VETPMS clinic practice management system. Sign in with your VETPMS account."
      action={<a href={vetPmsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default bg-elevated px-3 text-sm font-medium text-secondary transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ExternalLink size={16} aria-hidden="true" />Open VETPMS</a>}
    />
    <Card className="overflow-hidden p-0">
      <iframe
        title="VETPMS clinic login"
        src={vetPmsUrl}
        className="h-[calc(100vh-11rem)] min-h-[620px] w-full bg-white"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="clipboard-read; clipboard-write"
      />
    </Card>
    <p className="text-xs text-muted">If VETPMS sign-in does not work inside Bark, open it in a new tab. Your VETPMS account and session are managed by VETPMS.</p>
  </div>;
}
