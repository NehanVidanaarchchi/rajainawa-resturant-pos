export default function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
}) {
  return (
    <header className="ui-page-header">

      <div>

        {breadcrumb && (
          <div className="ui-breadcrumb">
            {breadcrumb}
          </div>
        )}

        <h1>{title}</h1>

        {description && (
          <p>{description}</p>
        )}

      </div>

      {actions && (
        <div className="ui-page-actions">
          {actions}
        </div>
      )}

    </header>
  );
}
