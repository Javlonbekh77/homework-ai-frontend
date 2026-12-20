import * as RS from "@radix-ui/react-slider";

export function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
}) {
  return (
    <RS.Root
      className="relative flex h-11 w-full touch-none select-none items-center"
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={(v) => onChange(v[0])}
    >
      <RS.Track className="relative h-3 grow overflow-hidden rounded-full bg-surface-2">
        <RS.Range className="absolute h-full rounded-full bg-fire" />
      </RS.Track>
      <RS.Thumb
        aria-label={label}
        className="block size-8 rounded-full border-4 border-surface bg-primary shadow-soft-lg outline-none transition-transform focus-visible:ring-4 focus-visible:ring-primary/30 active:scale-110"
      />
    </RS.Root>
  );
}
