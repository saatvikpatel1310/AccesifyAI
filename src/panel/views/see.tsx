import type { ColorVision, ContrastMode } from '../../shared/settings';
import { LIMITS } from '../../shared/settings';
import { Group, Segmented, Slider, Switch } from '../components/controls';
import type { SettingsApi } from '../lib/chrome';

const pct = (v: number) => `${Math.round(v * 100)}%`;

const CONTRAST: { value: ContrastMode; label: string; title: string }[] = [
  { value: 'off', label: 'Site', title: 'The site’s own colours' },
  { value: 'dark', label: 'Dark', title: 'Smart dark mode: light pages only, photos kept natural' },
  { value: 'high-dark', label: 'HC dark', title: 'High contrast: white and yellow on black' },
  { value: 'high-light', label: 'HC light', title: 'High contrast: black and blue on white' },
  { value: 'invert', label: 'Invert', title: 'Invert everything, including images' },
];

const CORRECT: { value: ColorVision; label: string; title: string }[] = [
  { value: 'off', label: 'Off', title: 'No correction' },
  { value: 'protan', label: 'Protan', title: 'Red-weak: reds look dark and blend with greens' },
  { value: 'deutan', label: 'Deutan', title: 'Green-weak: the most common type of colour blindness' },
  { value: 'tritan', label: 'Tritan', title: 'Blue-yellow: blues and greens blend' },
];

const SIMULATE: { value: ColorVision; label: string; title: string }[] = [
  { value: 'off', label: 'Off', title: 'No simulation' },
  { value: 'sim-protan', label: 'Protan', title: 'See the page as someone with protanopia' },
  { value: 'sim-deutan', label: 'Deutan', title: 'See the page as someone with deuteranopia' },
  { value: 'sim-tritan', label: 'Tritan', title: 'See the page as someone with tritanopia' },
  { value: 'grayscale', label: 'Mono', title: 'Greyscale: check nothing relies on colour alone' },
];

export function SeeView({ api }: { api: SettingsApi }) {
  const { settings: s, update } = api;
  const correcting = CORRECT.some((o) => o.value === s.colorVision && o.value !== 'off');
  const simulating = SIMULATE.some((o) => o.value === s.colorVision && o.value !== 'off');

  return (
    <>
      <Group title="Text">
        <Slider
          label="Text size"
          hint="Enlarges text only, so layouts don’t spill sideways"
          value={s.textScale}
          min={LIMITS.textScale[0]}
          max={LIMITS.textScale[1]}
          step={0.05}
          format={pct}
          ticks={['80%', '250%']}
          onChange={(v) => update({ textScale: Math.round(v * 100) / 100 })}
        />
        <Slider
          label="Minimum size"
          hint="Raise any tiny print to at least this size"
          value={s.minFontSize}
          min={0}
          max={28}
          step={1}
          format={(v) => (v === 0 ? 'Off' : `${v}px`)}
          onChange={(v) => update({ minFontSize: v })}
        />
      </Group>

      <Group title="Contrast & light">
        <Segmented label="Colours" value={s.contrast} options={CONTRAST} onChange={(contrast) => update({ contrast })} />
        <Slider
          label="Saturation"
          hint="Calm loud colours down, or bring washed-out ones up"
          value={s.saturation}
          min={LIMITS.saturation[0]}
          max={LIMITS.saturation[1]}
          step={0.05}
          format={pct}
          ticks={['Grey', 'Vivid']}
          onChange={(v) => update({ saturation: Math.round(v * 100) / 100 })}
        />
        <Slider
          label="Night light"
          hint="Warm the screen and cut blue light"
          value={s.warmth}
          min={0}
          max={LIMITS.warmth[1]}
          step={0.05}
          format={(v) => (v === 0 ? 'Off' : pct(v))}
          onChange={(v) => update({ warmth: Math.round(v * 100) / 100 })}
        />
      </Group>

      <Group title="Colour vision">
        <Segmented
          label="Correct for"
          hint="Re-maps colours you can’t tell apart into ones you can"
          value={correcting ? s.colorVision : 'off'}
          options={CORRECT}
          onChange={(colorVision) => update({ colorVision })}
        />
        <Segmented
          label="Preview as"
          hint="For designers: see the page through another person’s eyes"
          value={simulating ? s.colorVision : 'off'}
          options={SIMULATE}
          onChange={(colorVision) => update({ colorVision })}
        />
      </Group>

      <Group title="Pointer & focus">
        <Switch label="Large cursor" hint="Bigger pointer that turns orange over things you can click" checked={s.bigCursor} onChange={(bigCursor) => update({ bigCursor })} />
        <Switch label="Strong focus ring" hint="Always see where the keyboard is" checked={s.focusRing} onChange={(focusRing) => update({ focusRing })} />
        <Switch label="Highlight links" hint="Underline and mark every link" checked={s.highlightLinks} onChange={(highlightLinks) => update({ highlightLinks })} />
        <Switch label="Text lens" hint="Hover any text to see it large beside the pointer" checked={s.textLens} onChange={(textLens) => update({ textLens })} />
      </Group>
    </>
  );
}
