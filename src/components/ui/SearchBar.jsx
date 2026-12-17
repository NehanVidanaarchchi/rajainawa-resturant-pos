import { Search, X } from "lucide-react";

import { useRef } from "react";
import Input from "./Input";

export default function SearchBar({
  value = "",
  onChange,
  placeholder = "Search...",
  className = "",
}) {
  const inputRef = useRef(null);
  return (
    <Input
      ref={inputRef}
      type="search"
      value={value}
      placeholder={placeholder}
      className={className}
      icon={Search}
      aria-label={placeholder}
      onChange={(event) =>
        onChange(event.target.value)
      }
      rightElement={
        value ? (
          <button
            type="button"
            className="ui-input-action"
            aria-label="Clear search"
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null
      }
    />
  );
}
