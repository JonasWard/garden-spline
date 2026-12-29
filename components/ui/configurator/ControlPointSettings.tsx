import { type HandleMode, useR3FStore } from '@/store/r3f-store';
import { CheckboxHelper } from '../shared/CheckboxHelper';
import { Select } from '../shared/Select';

const handleOptions: { value: HandleMode; label: string }[] = [
  { value: 'off', label: 'None' },
  { value: 'guides', label: 'Guides: edges and crown' },
  { value: 'points', label: 'Every control point' }
];

export const ControlPointSettings: React.FC = () => {
  const { handles, setHandles, mirrorGuides, setMirrorGuides } = useR3FStore();

  return (
    <section className="configurator-panel section" aria-label="Handle settings">
      <header className="configurator-panel-content-header">
        <h2 className="text-base font-semibold text-white/90">Handles</h2>
      </header>

      <Select label="Drag" options={handleOptions} value={handles} onChange={(v) => setHandles(v as HandleMode)} />
      {handles === 'guides' && (
        <>
          <CheckboxHelper
            label="Mirror left and right"
            checked={mirrorGuides}
            onChange={() => setMirrorGuides(!mirrorGuides)}
          />
          <p className="m-0 text-xs text-white/70">Every two divisions along add a row of guides, up to five rows.</p>
        </>
      )}
    </section>
  );
};
