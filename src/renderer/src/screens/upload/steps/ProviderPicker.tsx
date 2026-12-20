import { Show, createSignal } from 'solid-js'
import { UPLOAD_PROVIDER_OPTIONS } from '@shared/upload/namingTokens'
import { Card, Input, Select } from '../../../ui'

const CUSTOM = 'Custom'
const PRESETS: readonly string[] = UPLOAD_PROVIDER_OPTIONS

/** The store or streaming service, for the `{provider}` folder-name field. */
export function ProviderPicker(props: { provider: string }) {
  const [custom, setCustom] = createSignal(props.provider !== '' && !PRESETS.includes(props.provider))
  const selected = (): string => (custom() ? CUSTOM : props.provider)
  const save = (provider: string): void => void window.gravlax.upload.setProvider(provider)

  const choose = (value: string): void => {
    setCustom(value === CUSTOM)
    if (value !== CUSTOM) save(value)
  }

  return (
    <Card class="flex items-center justify-between gap-4">
      <div class="min-w-0">
        <div class="text-sm font-medium text-fg-secondary mb-1">Provider</div>
        <div class="text-sm text-fg-secondary">
          Where the files came from. Fills <span class="font-mono">{'{provider}'}</span> in the release folder name.
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Select
          value={selected()}
          options={['', ...PRESETS, CUSTOM]}
          labelFor={(value) => value || 'None'}
          onChange={choose}
          minWidth
        />
        <Show when={custom()}>
          <Input
            class="w-40"
            fullWidth={false}
            placeholder="Provider name"
            maxlength={100}
            value={PRESETS.includes(props.provider) ? '' : props.provider}
            onInput={(event) => save(event.currentTarget.value)}
          />
        </Show>
      </div>
    </Card>
  )
}
