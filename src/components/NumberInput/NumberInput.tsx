import type { ComponentPropsWithoutRef } from "react";
import "./NumberInput.css";

type NumberInputProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "value" | "onChange" | "defaultValue"> & {
  value: number | string;
  // Preserve an empty field while editing. The caller decides when to parse and validate it.
  onChange: (value: string) => void;
};

export const NumberInput = ({ className, onChange, ...props }: NumberInputProps) => (
  <input
    {...props}
    type="number"
    className={className ? `number-input ${className}` : "number-input"}
    onChange={(event) => onChange(event.currentTarget.value)}
  />
);
