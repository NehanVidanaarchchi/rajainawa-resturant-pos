import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export default function Modal({
  open, title, description, children, footer, onClose,
  size = "md", busy = false,
}) {
  const dialog = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    element.showModal();
    return () => element.close();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialog}
      className={`ui-modal ui-modal-${size}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose?.();
      }}
    >
      <header className="ui-modal-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          {description && <p id={descriptionId}>{description}</p>}
        </div>
        <button type="button" className="ui-icon-button" disabled={busy}
          aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      {children && <div className="ui-modal-body">{children}</div>}
      {footer && <footer className="ui-modal-footer">{footer}</footer>}
    </dialog>
  );
}
