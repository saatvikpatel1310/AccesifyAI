import { useEffect, useState } from 'preact/hooks';
import type { LiveState } from '../../shared/messages';
import { LIMITS, type FontChoice, type RulerMode } from '../../shared/settings';
import { Group, Row, Segmented, Slider, Switch } from '../components/controls';
import { IconBook, IconPause, IconPlay, IconStop } from '../components/icons';
import { send, type SettingsApi, type TabInfo } from '../lib/chrome';

const FONTS: { value: FontChoice; label: string; title: string; style?: Record<string, string> }[] = [
  { value: 'site', label: 'Site', title: 'Keep the site’s typeface' },
  { value: 'atkinson', label: 'Atkinson', title: 'Atkinson Hyperlegible: designed for low vision', style: { fontFamily: "'Atkinson Next'" } },
  { value: 'lexend', label: 'Lexend', title: 'Lexend: wide letterforms shown to reduce visual stress', style: { fontFamily: "'Lexend Preview'" } },
  { value: 'opendyslexic', label: 'OpenDyslexic', title: 'OpenDyslexic: weighted bottoms keep letters from flipping', style: { fontFamily: "'OpenDyslexic Preview'", fontSize: '13px' } },
];

const RULER: { value: RulerMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'line', label: 'Ruler' },
  { value: 'mask', label: 'Mask' },
];

function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => speechSynthesis.getVoices());
  useEffect(() => {
    const update = () => setVoices(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', update);
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);
  return voices;
}

export function ReadView({ api, tab, live, toast }: { api: SettingsApi; tab: TabInfo; live: LiveState; toast: (m: string) => void }) {
  const { settings: s, update } = api;
  const voices = useVoices();
  const lang = (navigator.language || 'en').split('-')[0]!;
  const sorted = [...voices].sort(
    (a, b) => Number(b.lang.startsWith(lang)) - Number(a.lang.startsWith(lang)) || Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name),
  );
  const wcag = s.letterSpacing === 0.12 && s.wordSpacing === 0.16 && s.lineHeight === 1.5;

  const act = (fn: () => Promise<unknown>) => fn().catch((e: Error) => toast(e.message));

  return (
    <>
      <section class="group" aria-label="Reader and read aloud">
        <div class="actions">
          <button
            type="button"
            class="action"
            aria-pressed={live.readerOpen}
            onClick={() => act(() => send(tab.id, { type: 'reader', open: !live.readerOpen }))}
          >
            <b>
              <IconBook /> Reader view
            </b>
            <span>Just the article, calm and adjustable</span>
          </button>
          <button
            type="button"
            class="action"
            aria-pressed={live.speaking === 'playing'}
            onClick={() => act(() => send(tab.id, { type: 'speak', action: 'toggle' }))}
          >
            <b>
              {live.speaking === 'playing' ? <IconPause /> : <IconPlay />}{' '}
              {live.speaking === 'playing' ? 'Pause' : live.speaking === 'paused' ? 'Resume' : 'Read aloud'}
            </b>
            <span>Follow along word by word</span>
          </button>
        </div>
        {live.speaking !== 'idle' && (
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button type="button" class="btn small" onClick={() => act(() => send(tab.id, { type: 'speak', action: 'prev' }))}>
              ◀ Previous
            </button>
            <button type="button" class="btn small" onClick={() => act(() => send(tab.id, { type: 'speak', action: 'next' }))}>
              Next ▶
            </button>
            <button type="button" class="btn small quiet" onClick={() => act(() => send(tab.id, { type: 'speak', action: 'stop' }))}>
              <IconStop /> Stop
            </button>
          </div>
        )}
      </section>

      <Group title="Typeface">
        <Segmented label="Font" hint="Bundled with Accesify, so it works on every site" value={s.font} options={FONTS} className="fonts" onChange={(font) => update({ font })} />
        <Switch label="Ragged right" hint="Replace justified text, whose uneven gaps make rivers" checked={s.alignLeft} onChange={(alignLeft) => update({ alignLeft })} />
        <Switch label="Fixation anchors" hint="Bold the start of each word to guide the eye" checked={s.fixation} onChange={(fixation) => update({ fixation })} />
      </Group>

      <Group title="Spacing">
        <Row label="WCAG text spacing" hint="Letter 0.12 · word 0.16 · line 1.5, the 1.4.12 benchmark">
          <button
            type="button"
            class="btn small"
            aria-pressed={wcag}
            onClick={() => update(wcag ? { letterSpacing: 0, wordSpacing: 0, lineHeight: 0 } : { letterSpacing: 0.12, wordSpacing: 0.16, lineHeight: 1.5 })}
          >
            {wcag ? 'Applied' : 'Apply'}
          </button>
        </Row>
        <Slider
          label="Letter spacing"
          value={s.letterSpacing}
          min={0}
          max={LIMITS.letterSpacing[1]}
          step={0.01}
          format={(v) => (v === 0 ? 'Site' : `${v.toFixed(2)}em`)}
          onChange={(letterSpacing) => update({ letterSpacing })}
        />
        <Slider
          label="Word spacing"
          value={s.wordSpacing}
          min={0}
          max={LIMITS.wordSpacing[1]}
          step={0.02}
          format={(v) => (v === 0 ? 'Site' : `${v.toFixed(2)}em`)}
          onChange={(wordSpacing) => update({ wordSpacing })}
        />
        <Slider
          label="Line height"
          value={s.lineHeight || 1}
          min={1}
          max={LIMITS.lineHeight[1]}
          step={0.05}
          format={(v) => (v <= 1 ? 'Site' : `×${v.toFixed(2)}`)}
          onChange={(v) => update({ lineHeight: v <= 1 ? 0 : Math.round(v * 100) / 100 })}
        />
      </Group>

      <Group title="Reading guide">
        <Segmented label="Guide" hint="A band that follows your pointer and keyboard" value={s.ruler} options={RULER} onChange={(ruler) => update({ ruler })} />
        {s.ruler !== 'off' && (
          <Slider
            label="Guide height"
            value={s.rulerHeight}
            min={LIMITS.rulerHeight[0]}
            max={LIMITS.rulerHeight[1]}
            step={4}
            format={(v) => `${v}px`}
            onChange={(rulerHeight) => update({ rulerHeight })}
          />
        )}
      </Group>

      <Group title="Voice">
        <Row label="Voice" hint="Local voices highlight word by word" stack>
          <select class="select" value={s.speechVoice} aria-label="Voice" onChange={(e) => update({ speechVoice: (e.target as HTMLSelectElement).value })}>
            <option value="">Best available for the page</option>
            {sorted.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} · {v.lang}
                {v.localService ? '' : ' · online'}
              </option>
            ))}
          </select>
        </Row>
        <Slider
          label="Speed"
          value={s.speechRate}
          min={LIMITS.speechRate[0]}
          max={LIMITS.speechRate[1]}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          ticks={['Slow', 'Fast']}
          onChange={(speechRate) => update({ speechRate })}
        />
      </Group>
    </>
  );
}
