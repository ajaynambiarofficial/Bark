import type { LucideIcon } from "lucide-react";
import { NavLink } from "react-router";

interface SidebarItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  collapsed: boolean;
  onNavigate?: () => void;
  tourId?: string;
  external?: boolean;
}

export function SidebarItem({ to, label, icon: Icon, collapsed, onNavigate, tourId, external = false }: SidebarItemProps) {
  const className = `group relative flex min-h-11 items-center rounded-[var(--radius-control)] text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
    collapsed ? "justify-center px-0" : "gap-3 px-3"
  } text-sidebar-muted hover:bg-hover hover:text-primary`;

  if (external) {
    return <a href={to} target="_blank" rel="noopener noreferrer" data-tour={tourId} onClick={onNavigate} aria-label={collapsed ? label : undefined} title={collapsed ? label : undefined} className={className}>
      <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
      {!collapsed && <span>{label}</span>}
    </a>;
  }

  return (
    <NavLink
      to={to}
      data-tour={tourId}
      onClick={onNavigate}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={({ isActive }) => `${className} ${isActive ? "bg-active text-brand-strong" : ""}`}
    >
      <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
      {!collapsed && <span>{label}</span>}
    </NavLink>
  );
}
