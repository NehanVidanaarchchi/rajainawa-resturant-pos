import { useId } from "react";

export default function AccessibleCheckbox({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}) {
  const id = useId();

  return (
    <div className="accessible-checkbox">

      <label
        htmlFor={id}
        className="accessible-checkbox-label"
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={
            description
              ? `${id}-description`
              : undefined
          }
          onChange={(event) =>
            onChange(event.target.checked)
          }
        />

        <span>{label}</span>
      </label>

      {description && (
        <p
          id={`${id}-description`}
          className="accessible-checkbox-description"
        >
          {description}
        </p>
      )}

    </div>
  );
}
