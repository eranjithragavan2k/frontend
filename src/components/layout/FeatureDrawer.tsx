"use client";

import Icon from "@/components/ui/Icon";
import { features, type FeatureId } from "@/lib/features";

interface Props {
  open: boolean;
  active: FeatureId;
  onNavigate: (feature: FeatureId) => void;
  onClose: () => void;
}

export default function FeatureDrawer({
  open,
  active,
  onNavigate,
  onClose,
}: Props) {
  if (!open) return null;

  const drawerFeatures = features.filter(
    (feature) => feature.id !== "chat" && feature.id !== "reminders",
  );
  const sections = [...new Set(drawerFeatures.map((feature) => feature.section))];

  return (
    <div className="drawer-backdrop" onMouseDown={onClose}>
      <aside
        className="feature-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="FRIDAY features"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="drawer-heading">
          <div>
            <div className="drawer-wordmark">FRIDAY</div>
            <div className="drawer-caption">PERSONAL ASSISTANT</div>
          </div>
          <button className="icon-button" aria-label="Close menu" onClick={onClose}>
            <Icon name="close" size={19} />
          </button>
        </div>

        <nav className="drawer-navigation">
          {sections.map((section) => (
            <div className="drawer-section" key={section}>
              <p>{section}</p>
              {drawerFeatures
                .filter((feature) => feature.section === section)
                .map((feature) => (
                  <button
                    key={feature.id}
                    className={`drawer-link ${active === feature.id ? "active" : ""}`}
                    onClick={() => onNavigate(feature.id)}
                  >
                    <Icon name={feature.icon} size={17} />
                    <span>{feature.label}</span>
                    {active === feature.id && <span className="drawer-active-dot" />}
                  </button>
                ))}
            </div>
          ))}
        </nav>

        <div className="drawer-footer">
          <span className="status-dot" />
          <span>FRIDAY is ready</span>
        </div>
      </aside>
    </div>
  );
}
