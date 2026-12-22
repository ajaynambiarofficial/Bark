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
    <Card className="flex min-h-[360px] flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand-strong"><ExternalLink size={21} aria-hidden="true" /></span>
      <h2 className="text-lg font-semibold text-primary">Open the secure VETPMS login</h2>
      <p className="max-w-xl text-sm leading-6 text-secondary">VETPMS signs you in in its own browser tab, where its login session can work correctly. Your Bark session stays open here.</p>
      <a href={vetPmsUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ExternalLink size={16} aria-hidden="true" />Continue to VETPMS</a>
    </Card>
  </div>;
}
