import { useState } from "react";
import { UpchronosIcon } from "../../components/icons";
import { GUIDE_STEPS, MANUAL_CHAPTERS, ROADMAP } from "./roadmap";
import { useGuideStore } from "./guideStore";

export function ManualView() {
  const start = useGuideStore((state) => state.start);
  const [expanded, setExpanded] = useState<string | null>(() => MANUAL_CHAPTERS.find((chapter) => chapter.stageIds.includes(useGuideStore.getState().manualSection ?? ""))?.id ?? null);

  return (
    <section className="manual-reference" aria-label="Manual de uso">
      {MANUAL_CHAPTERS.map((section) => {
        const isExpanded = expanded === section.id;
        const groups = section.stageIds.map((id) => ROADMAP.find((stage) => stage.id === id)!);
        return (
          <article key={section.id} className="manual-section">
            <h2 className="manual-section-heading">
              <button
                type="button"
                data-manual-chapter={section.id}
                data-manual-section={groups.length === 1 ? groups[0].id : undefined}
                aria-expanded={isExpanded}
                aria-controls={`manual-${section.id}`}
                onClick={() => setExpanded(isExpanded ? null : section.id)}
              >
                <UpchronosIcon name={section.icon} className="h-5 w-5" />
                <span><strong>{section.title}</strong><small>{section.description}</small></span>
                <span className="manual-section-toggle" aria-hidden="true">{isExpanded ? "−" : "+"}</span>
              </button>
            </h2>
            {isExpanded && (
              <div id={`manual-${section.id}`} className="manual-topics">
                {groups.map((group) => <div key={group.id} className="manual-topic-group">
                {groups.length > 1 && <h3 className="manual-group-heading" tabIndex={-1} data-manual-section={group.id}>{group.title}</h3>}
                {group.steps.map((topic) => (
                  <section key={topic.id} className="manual-topic">
                    <div className="manual-topic-heading">
                      <h4>{topic.title}</h4>
                      <button type="button" className="guide-text-button" onClick={() => start(GUIDE_STEPS.findIndex((step) => step.id === topic.id))} aria-label={`Ver en la aplicación: ${topic.title}`}>
                        Ver en la aplicación <span aria-hidden="true">↗</span>
                      </button>
                    </div>
                    <p>{topic.text}</p>
                    <p className="manual-topic-note">{topic.tip}</p>
                  </section>
                ))}
                </div>)}
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
