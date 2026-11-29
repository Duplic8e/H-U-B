import { copyText } from '../ai/chatPrompt';
import { Icon, Sheet } from '../ui/kit';
import { useState } from 'preact/hooks';

/** The text copied for another AI: shown so it can be checked, copied again or shared. */
export function CopySheet({ text, copied, onClose }: { text: string; copied: boolean; onClose: () => void }) {
  const [done, setDone] = useState(copied);
  const share = typeof navigator !== 'undefined' && 'share' in navigator;
  return (
    <Sheet title={done ? 'Copied to clipboard' : 'Copy this text'} onClose={onClose}>
      <p class="muted" style={{ marginTop: 0 }}>{done ? 'Paste it into ChatGPT, Claude, Gemini or any AI chat to get recipes.' : 'Copying was blocked. Tap Copy, or select the text below.'}</p>
      <textarea class="input" readOnly rows={12} aria-label="Pantry for another AI" value={text} onFocus={(e) => e.currentTarget.select()} />
      <div class="sheet-actions" style={{ marginTop: 12 }}>
        <button type="button" class="btn primary block" onClick={async () => setDone(await copyText(text))}><Icon name="check" />{done ? 'Copy again' : 'Copy'}</button>
        {share && <button type="button" class="btn block" onClick={() => void navigator.share({ text }).catch(() => undefined)}>Share…</button>}
      </div>
    </Sheet>
  );
}
