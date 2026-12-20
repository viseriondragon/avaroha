import { For, Show } from 'solid-js'
import { SCAN_EXTENSIONS } from '@shared/upload/scans'
import { Button, Card, Icon, IconButton } from '../../../ui'

/** CD scans: a `scans` folder is picked up automatically; more can be added here. */
export function ScansSection(props: { paths: readonly string[] }) {
  let picker!: HTMLInputElement
  const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path

  const addFiles = (list: FileList | null): void => {
    const paths = Array.from(list ?? [])
      .map((file) => window.gravlax.files.getPathForFile(file))
      .filter((path) => path !== '')
    if (paths.length > 0) void window.gravlax.upload.addScanFiles(paths)
  }

  return (
    <Card class="flex flex-col gap-3">
      <div>
        <div class="text-sm font-medium text-fg-secondary mb-1">CD scans</div>
        <div class="text-sm text-fg-muted">
          Scans are hosted and added to the release description at submit. Images in a{' '}
          <span class="font-mono">scans</span> folder in the release are included automatically.
        </div>
      </div>
      <input
        ref={picker}
        class="hidden"
        type="file"
        accept={SCAN_EXTENSIONS.join(',')}
        multiple
        onChange={(event) => {
          addFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }}
      />
      <div>
        <Button size="sm" onClick={() => picker.click()}>
          <Icon name="plus" size={14} /> Add scans
        </Button>
      </div>
      <Show when={props.paths.length > 0}>
        <ul class="flex flex-col gap-1">
          <For each={props.paths}>
            {(path) => (
              <li class="flex items-center gap-2 rounded-sm border border-border px-2 py-1 text-sm">
                <Icon name="image" size={14} />
                <span class="min-w-0 flex-1 truncate font-mono" title={path}>{baseName(path)}</span>
                <IconButton
                  icon="x"
                  size="sm"
                  label={`Remove ${baseName(path)}`}
                  onClick={() => void window.gravlax.upload.removeScanFile(path)}
                />
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Card>
  )
}
