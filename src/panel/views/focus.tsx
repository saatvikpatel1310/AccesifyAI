import type { LiveState } from '../../shared/messages';
import { COMMAND_HELP } from '../../shared/voice-commands';
import { Group, Switch } from '../components/controls';
import { IconHash, IconMic } from '../components/icons';
import { send, type SettingsApi, type TabInfo } from '../lib/chrome';

export function FocusView({ api, tab, live, toast }: { api: SettingsApi; tab: TabInfo; live: LiveState; toast: (m: string) => void }) {
  const { settings: s, update } = api;

  const toggleVoice = async () => {
    try {
      const r = await send(tab.id, { type: 'voice', on: !live.voice.listening });
      if (!r.ok && r.error) toast(r.error);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      <Group title="Quiet the page">
        <Switch
          label="Stop motion"
          hint="End animations, freeze GIFs, stop video that plays on its own"
          checked={s.stopMotion}
          onChange={(stopMotion) => update({ stopMotion })}
        />
        <Switch
          label="Declutter"
          hint="Hide ads and cookie walls, unpin sticky bars"
          checked={s.hideClutter}
          onChange={(hideClutter) => update({ hideClutter })}
        />
        <Switch
          label="Spotlight"
          hint="Dim everything except the paragraph you’re on"
          checked={s.spotlight}
          onChange={(spotlight) => update({ spotlight })}
        />
      </Group>

      <section class="group" aria-labelledby="hands-title">
        <h2 class="section-title" id="hands-title">
          Hands-free
        </h2>
        <div class="actions">
          <button
            type="button"
            class="action"
            aria-pressed={live.hints}
            onClick={() => send(tab.id, { type: 'hints', on: !live.hints }).catch((e: Error) => toast(e.message))}
          >
            <b>
              <IconHash /> Click hints
            </b>
            <span>
              Number every control; type one to click.{' '}
              <span style={{ whiteSpace: 'nowrap' }}>
                <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd>
              </span>
            </span>
          </button>
          <button type="button" class="action" aria-pressed={live.voice.listening} onClick={toggleVoice}>
            <b>
              <IconMic /> {live.voice.listening ? 'Listening…' : 'Voice control'}
            </b>
            <span>{live.voice.listening ? (live.voice.heard ? `Heard “${live.voice.heard}”` : 'Say “help” for commands') : 'Browse by speaking'}</span>
          </button>
        </div>
        {live.voice.error && (
          <p class="note bad" role="alert" style={{ marginTop: '8px' }}>
            <span>
              <strong>{live.voice.error}.</strong> Allow the microphone for this site from the icon in the address bar, then try again.
            </span>
          </p>
        )}
      </section>

      <section class="group" aria-labelledby="cmds-title">
        <h2 class="section-title" id="cmds-title">
          Things you can say
        </h2>
        <div class="card">
          <dl class="voice-cmds">
            {COMMAND_HELP.map(([phrase, effect]) => (
              <div key={phrase}>
                <dt>“{phrase}”</dt>
                <dd>{effect}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
