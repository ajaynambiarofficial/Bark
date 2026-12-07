import { ArrowLeft, ExternalLink } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "../components/ui/Button";

const games = [
  { id: "pacman", label: "Pac-Man", src: "/arcade/pacman/index.html", source: "https://github.com/hammadshakeelai/pacman" },
  { id: "pinball", label: "Pinball", src: "/arcade/pinball/index.html", source: "https://github.com/pemmyz/js_flipper" },
] as const;

export function PacmanPage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<(typeof games)[number]>(games[0]);
  return <main className="mx-auto max-w-5xl space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate(-1)}>Back to Bark</Button>
      <a href={selected.source} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default bg-surface px-3 text-sm font-semibold text-secondary hover:bg-hover">Game source <ExternalLink size={15}/></a>
    </div>
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Arcade games">
      {games.map((game) => <button key={game.id} type="button" role="tab" aria-selected={selected.id === game.id} onClick={() => setSelected(game)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${selected.id === game.id ? "bg-brand text-white" : "border border-default bg-surface text-secondary hover:bg-hover"}`}>{game.label}</button>)}
    </div>
    <section className="overflow-hidden rounded-2xl border border-default bg-[#091126] shadow-lg" aria-label={`${selected.label} game`}>
      <iframe key={selected.id} title={selected.label} src={selected.src} className="block h-[min(78vh,850px)] min-h-[560px] w-full border-0" allow="fullscreen; autoplay" />
    </section>
    <p className="text-center text-xs text-muted">Games are included locally from open-source projects. Their MIT license and attribution are preserved with the game files.</p>
  </main>;
}
