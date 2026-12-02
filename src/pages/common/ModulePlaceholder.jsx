import { Construction } from "lucide-react";

export default function ModulePlaceholder({
  title,
}) {
  return (
    <section>
      <div className="page-heading">
        <h1>{title}</h1>

        <p>Restaurant management workspace</p>
      </div>

      <article className="dashboard-panel">
        <div className="module-empty">
          <Construction size={42} />

          <h3>{title}</h3>

          <p>
            This module will be connected
            in the upcoming development phase.
          </p>
        </div>
      </article>
    </section>
  );
}
