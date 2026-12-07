type SegmentedOption = {
  label: string;
  value: string;
};

type SegmentedProps = {
  ariaLabel: string;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  className?: string;
};

export function Segmented({
  ariaLabel,
  options,
  value,
  onChange,
  compact = false,
  className = "",
}: SegmentedProps) {
  return (
    <div
      className={`segmented${compact ? " compact-segment" : ""}${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <button
          key={option.value}
          className={`segment${option.value === value ? " selected" : ""}`}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
