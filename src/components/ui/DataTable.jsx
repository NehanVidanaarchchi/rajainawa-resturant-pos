import EmptyState from "./EmptyState";
import LoadingSpinner from "./LoadingSpinner";

export default function DataTable({
  columns = [],
  rows = [],
  loading = false,
  emptyTitle = "No records found",
  emptyDescription,
  rowKey = "id",
  onRowClick,
}) {
  if (loading) {
    return (
      <LoadingSpinner message="Loading records..." />
    );
  }

  if (!rows.length) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <div className="ui-table-container">

      <table className="ui-table">

        <thead>
          <tr>

            {columns.map((column) => (
              <th
                key={column.key}
                style={{
                  width: column.width,
                  textAlign: column.align || "left",
                }}
              >
                {column.label}
              </th>
            ))}

          </tr>
        </thead>

        <tbody>

          {rows.map((row) => (
            <tr key={row[rowKey]}>

              {columns.map((column, index) => (
                <td
                  key={column.key}
                  style={{
                    textAlign: column.align || "left",
                  }}
                >
                  {column.render ? (
                    column.render(row)
                  ) : index === 0 && onRowClick ? (
                    <button
                      type="button"
                      className="ui-table-link"
                      onClick={() => onRowClick(row)}
                    >
                      {row[column.key] ?? "—"}
                    </button>
                  ) : (
                    row[column.key] ?? "—"
                  )}
                </td>
              ))}

            </tr>
          ))}

        </tbody>

      </table>

      <footer className="ui-table-footer">

        Showing {rows.length} records

      </footer>

    </div>
  );
}
