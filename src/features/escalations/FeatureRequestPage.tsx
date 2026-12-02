import { ArrowLeft, Send } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../auth/AuthContext";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { dataSources } from "../../config/data-sources";
import { escalationService } from "./escalation.service";
import { canCreateEscalation } from "./escalation.permissions";
import type { EscalationCategory } from "./escalation.types";
import { fieldClass, labelClass } from "./EscalationUi";
import { selectableCategories } from "./escalation.config";

interface SalesAgent { email: string; displayName: string }

export function FeatureRequestPage() {
  const { employee } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<EscalationCategory>("clinicsales");
  const [agents, setAgents] = useState<SalesAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState("");
  const [agentInvolved, setAgentInvolved] = useState("");
  const [otherAgentName, setOtherAgentName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${dataSources.internalApi.baseUrl}/dashboard/leaderboard-agents`, { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the agent list.");
        return await response.json() as { data?: SalesAgent[] };
      })
      .then((result) => { setAgents(result.data ?? []); setAgentsError(""); })
      .catch((cause) => { if (!controller.signal.aborted) setAgentsError(cause instanceof Error ? cause.message : "Could not load the agent list."); })
      .finally(() => { if (!controller.signal.aborted) setAgentsLoading(false); });
    return () => controller.abort();
  }, []);

  if (!employee) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (agentInvolved === "__other__" && !otherAgentName.trim()) {
      setError("Enter the agent name or details for Other.");
      return;
    }
    setPending(true);
    try {
      const selectedAgentName = agentInvolved === "__other__"
        ? otherAgentName.trim()
        : agents.find((agent) => agent.email === agentInvolved)?.displayName;
      const agentNote = selectedAgentName ? `Agent: ${selectedAgentName}\n\n` : "";
      const created = await escalationService.createEscalation({ issueType: "standard", referenceType: "internal", title: title.trim(), description: `${agentNote}${description.trim()}`, category, issueSubtype: "Feature Request", attachments: [] }, employee);
      navigate(`/escalations/${created.id}`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not submit the feature request."); }
    finally { setPending(false); }
  };

  return <div className="mx-auto max-w-2xl space-y-5">
    <div><Link to="/escalations" className="inline-flex items-center gap-2 text-sm font-semibold text-secondary"><ArrowLeft size={16} />Back to Team</Link><h1 className="mt-3 text-2xl font-semibold text-primary">Feature Request</h1><p className="mt-1 text-sm text-secondary">Share a product or workflow improvement idea with the team.</p></div>
    <Card className="p-5 sm:p-6"><form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className={labelClass}>Team or product area</span><select required value={category} onChange={(event) => setCategory(event.target.value as EscalationCategory)} className={fieldClass}>{selectableCategories.map((id) => <option key={id} value={id}>{id === "clinicsales" ? "Clinic Sales" : "Clinic Ops"}</option>)}</select></label>
        <label className="block"><span className={labelClass}>Agent involved</span><select value={agentInvolved} onChange={(event) => { setAgentInvolved(event.target.value); if (event.target.value !== "__other__") setOtherAgentName(""); }} className={fieldClass}><option value="">Select agent (optional)</option>{agents.map((agent) => <option key={agent.email} value={agent.email}>{agent.displayName}</option>)}<option value="__other__">Other</option></select>{agentsLoading && <span className="mt-1 block text-xs text-muted">Loading agents…</span>}{agentsError && <span role="status" className="mt-1 block text-xs text-warning">{agentsError}</span>}</label>
      </div>
      {agentInvolved === "__other__" && <label className="block"><span className={labelClass}>Agent name or details</span><input required value={otherAgentName} onChange={(event) => setOtherAgentName(event.target.value)} className={fieldClass} placeholder="Enter a name or describe who was involved" /></label>}
      <label className="block"><span className={labelClass}>Title</span><input required minLength={3} maxLength={220} value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} placeholder="A short summary of the idea" /></label>
      <label className="block"><span className={labelClass}>Description</span><textarea required minLength={10} maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} className={`${fieldClass} min-h-32 resize-y py-3`} placeholder="What should change and why would it help?" /></label>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex justify-end"><Button type="submit" disabled={pending || !canCreateEscalation(employee)} icon={<Send size={15} />}>{pending ? "Sending…" : "Send"}</Button></div>
    </form></Card>
  </div>;
}
