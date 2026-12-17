import { forwardRef, useId } from "react";

const Input = forwardRef(function Input(
  {
    label,
    error,
    hint,
    icon: Icon,
    rightElement,
    className = "",
    id,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className={`ui-field ${className}`}>

      {label && (
        <label
          className="ui-label"
          htmlFor={inputId}
        >
          {label}

          {props.required && (
            <span className="ui-required"> *</span>
          )}
        </label>
      )}

      <div
        className={[
          "ui-input-wrapper",
          error ? "ui-input-error" : "",
        ].join(" ")}
      >

        {Icon && (
          <Icon
            size={18}
            className="ui-input-icon"
          />
        )}

        <input
          {...props}
          ref={ref}
          id={inputId}
          className="ui-input"
          aria-invalid={Boolean(error)}
          aria-describedby={
            error || hint
              ? `${inputId}-description`
              : undefined
          }
        />

        {rightElement}

      </div>

      {(error || hint) && (
        <small
          id={`${inputId}-description`}
          className={
            error
              ? "ui-field-error"
              : "ui-field-hint"
          }
        >
          {error || hint}
        </small>
      )}

    </div>
  );
});

export default Input;
