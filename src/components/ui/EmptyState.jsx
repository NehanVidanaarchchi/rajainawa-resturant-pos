import { Inbox } from "lucide-react";

export default function EmptyState({
  title = "No records found",
  description = "Your records will appear here.",
  icon: Icon = Inbox,
  action,
}) {
  return (
    <div className="ui-empty-state">

      <div className="ui-empty-icon">
        <Icon size={32} />
      </div>

      <h3>{title}</h3>

      <p>{description}</p>

      {action}

    </div>
  );
}
