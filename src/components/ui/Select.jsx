import { useId } from "react";
import { ChevronDown } from "lucide-react";

export default function Select({
  label,
  options = [],
  placeholder,
  error,
  id,
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className="ui-field">

      {label && (
        <label
          htmlFor={inputId}
          className="ui-label"
        >
          {label}
        </label>
      )}

      <div
        className={`ui-select-wrapper ${
          error ? "ui-input-error" : ""
        }`}
      >

        <select
          {...props}
          id={inputId}
          className="ui-select"
          aria-invalid={Boolean(error)}
        >

          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}

          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </option>
          ))}

        </select>

        <ChevronDown
          size={17}
          className="ui-select-icon"
        />

      </div>

      {error && (
        <small className="ui-field-error">
          {error}
        </small>
      )}

    </div>
  );
}
