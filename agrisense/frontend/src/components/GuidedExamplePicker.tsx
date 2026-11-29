import { Sparkles } from 'lucide-react';
import { api } from '../api';
import { useAsync } from '../hooks';
import { Note } from './ui';
import type { DemoExample } from '../types';

export function GuidedExamplePicker({
  onSelect,
  disabled = false,
}: {
  onSelect: (example: DemoExample) => void;
  disabled?: boolean;
}) {
  const demo = useAsync(api.demoExamples);

  if (demo.loading) {
    return <p className="text-xs text-forest-800/60">Loading real dataset examples…</p>;
  }

  if (demo.error || !demo.data) {
    return (
      <Note kind="warn">
        Guided examples are unavailable right now. You can still use the example button below.
      </Note>
    );
  }

  // The walkthrough reuses one row for two steps; show each distinct input once.
  const seen = new Set<string>();
  const examples = demo.data.examples.filter((example) => {
    const signature = JSON.stringify(example.features);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-forest-800/60">
        Start from a real dataset row
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {examples.map((example) => (
          <button
            key={example.key}
            type="button"
            className="btn-ghost"
            title={example.tooltip}
            disabled={disabled}
            onClick={() => onSelect(example)}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {example.title}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-forest-800/60">
        Real rows from {String(demo.data.dataset_source.name)}. Hover an example for its meaning,
        then adjust any measurement below.
      </p>
    </div>
  );
}
