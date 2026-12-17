import {
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";

export default function StatCard({
  title,
  value,
  icon: Icon,
  trend,
  trendLabel,
  description,
  variant = "primary",
}) {
  const positive =
    Number(trend) >= 0;

  return (
    <article className="ui-stat-card">

      <div className="ui-stat-top">

        {Icon && (
          <div
            className={`ui-stat-icon ui-stat-${variant}`}
          >
            <Icon size={22} />
          </div>
        )}

        {trend !== undefined && (
          <span
            className={`ui-stat-trend ${
              positive
                ? "positive"
                : "negative"
            }`}
          >
            {positive ? (
              <ArrowUpRight size={15} />
            ) : (
              <ArrowDownRight size={15} />
            )}

            {Math.abs(trend)}%
          </span>
        )}

      </div>

      <span className="ui-stat-title">
        {title}
      </span>

      <strong className="ui-stat-value">
        {value}
      </strong>

      {(description || trendLabel) && (
        <small className="ui-stat-description">
          {description || trendLabel}
        </small>
      )}

    </article>
  );
}
