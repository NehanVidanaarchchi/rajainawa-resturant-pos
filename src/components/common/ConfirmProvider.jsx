import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Modal } from "../ui";
import { ConfirmContext } from "../../hooks/useConfirm";

export default function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback((options) => {
    if (resolver.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      resolver.current = resolve;
      setDialog(options);
    });
  }, []);

  function finish(accepted) {
    const resolve = resolver.current;
    resolver.current = null;
    setDialog(null);
    resolve?.(accepted);
  }

  useEffect(() => () => {
    resolver.current?.(false);
    resolver.current = null;
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <Modal open size="sm" title={dialog.title} description={dialog.message}
          onClose={() => finish(false)}
          footer={
            <>
              <Button variant="secondary" autoFocus onClick={() => finish(false)}>
                {dialog.cancelText ?? "Cancel"}
              </Button>
              <Button variant={dialog.type === "danger" ? "danger" : "primary"}
                onClick={() => finish(true)}>
                {dialog.confirmText ?? "Confirm"}
              </Button>
            </>
          }
        />
      )}
    </ConfirmContext.Provider>
  );
}
