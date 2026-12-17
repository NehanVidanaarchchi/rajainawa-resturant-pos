import { createContext, useContext } from "react";

export const ConfirmContext = createContext(null);

export default function useConfirm() {
  return useContext(ConfirmContext);
}
