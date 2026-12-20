import { For, Show, createMemo, createSignal } from 'solid-js'
import type { Config } from '@shared/types/config'
import type { CrosspostPreview, CrosspostResult } from '@shared/types/crosspost'
import type { UploadTrackerId } from '@shared/trackers'
import { trackerName } from '@shared/trackers'
import { enabledTrackerOptions } from '@shared/config/trackers'
import { releaseTypesFor } from '@shared/upload/releaseTypes'
import { Badge, Button, Callout, Card, ContentFrame, Field, Icon, Input, Select, Toggle } from '../../ui'
import { BbcodeDescriptionField } from '../upload/steps/UploadStep'

const NEW_GROUP = 'new'

/** Repost an existing upload from one tracker to another. */
export function CrosspostScreen(props: { config: Config }) {
  const trackers = createMemo(() => enabledTrackerOptions(props.config))
  const [source, setSource] = createSignal<UploadTrackerId | ''>(trackers()[0] ?? '')
  const [target, setTarget] = createSignal<UploadTrackerId | ''>(trackers()[1] ?? '')
  const [input, setInput] = createSignal('')
  const [loading, setLoading] = createSignal(false)
  const [fetchError, setFetchError] = createSignal('')
  const [preview, setPreview] = createSignal<CrosspostPreview | null>(null)
  const [releaseTypeId, setReleaseTypeId] = createSignal(0)
  const [description, setDescription] = createSignal('')
  const [group, setGroup] = createSignal(NEW_GROUP)
  const [rehostCover, setRehostCover] = createSignal(true)
  const [addToClient, setAddToClient] = createSignal(false)
  const [submitting, setSubmitting] = createSignal(false)
  const [result, setResult] = createSignal<CrosspostResult | null>(null)

  // A preview belongs to one pair of trackers: release-type numbers differ
  // between them, so changing either drops it.
  const choose = (setter: (id: UploadTrackerId) => void) => (id: string): void => {
    setter(id as UploadTrackerId)
    setPreview(null)
    setResult(null)
  }
  const releaseTypes = createMemo(() => {
    const id = preview()?.targetTrackerId
    return id ? releaseTypesFor(id) : {}
  })
  const releaseTypeName = (): string =>
    Object.entries(releaseTypes()).find(([, id]) => id === releaseTypeId())?.[0] ?? 'Unknown'
  const canFetch = (): boolean =>
    source() !== '' && target() !== '' && source() !== target() && input().trim() !== '' && !loading()

  const fetchSource = async (): Promise<void> => {
    const src = source()
    const tgt = target()
    if (src === '' || tgt === '') return
    setLoading(true)
    setFetchError('')
    setPreview(null)
    setResult(null)
    try {
      const next = await window.gravlax.crosspost.preview(src, tgt, input().trim())
      setPreview(next)
      setReleaseTypeId(next.releaseTypeId)
      setDescription(next.releaseDescription)
      setGroup(next.suggestedGroupId ? String(next.suggestedGroupId) : NEW_GROUP)
      setAddToClient(props.config.torrentClient.enabled && next.seedSavePath !== null)
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  const submit = async (): Promise<void> => {
    const current = preview()
    if (!current) return
    setSubmitting(true)
    setResult(null)
    try {
      setResult(await window.gravlax.crosspost.submit({
        sourceTrackerId: current.sourceTrackerId,
        targetTrackerId: current.targetTrackerId,
        sourceTorrentId: current.sourceTorrentId,
        releaseTypeId: releaseTypeId(),
        releaseDescription: description(),
        groupId: group() === NEW_GROUP ? null : Number(group()),
        rehostCover: rehostCover(),
        addToClient: addToClient()
      }))
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : String(err) })
    } finally {
      setSubmitting(false)
    }
  }

  const open = (url: string): void => void window.gravlax.shell.openExternal(url)

  return (
    <div class="flex-1 overflow-auto p-4">
      <ContentFrame class="flex flex-col gap-4">
        <div>
          <div class="font-bold text-xl">Crosspost</div>
          <div class="text-fg-secondary mt-1">Repost an existing upload from one tracker to another.</div>
        </div>

        <Show
          when={trackers().length >= 2}
          fallback={<Callout tone="warning">Enable at least two trackers in Settings to crosspost between them.</Callout>}
        >
          <Card class="flex flex-wrap items-end gap-3">
            <Field label="From">
              <Select value={source()} options={trackers()} labelFor={(id) => trackerName(id as UploadTrackerId)} onChange={choose(setSource)} minWidth />
            </Field>
            <Icon name="chevron-right" size={16} />
            <Field label="To">
              <Select value={target()} options={trackers()} labelFor={(id) => trackerName(id as UploadTrackerId)} onChange={choose(setTarget)} minWidth />
            </Field>
            <Field label="Source torrent link or ID" for="crosspost-source" class="flex-1 min-w-56">
              <Input
                id="crosspost-source"
                placeholder="torrents.php?torrentid=12345"
                value={input()}
                onInput={(event) => setInput(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && canFetch()) void fetchSource()
                }}
              />
            </Field>
            <Button variant="primary" disabled={!canFetch()} loading={loading()} onClick={() => void fetchSource()}>
              <Icon name="search" size={14} /> Fetch
            </Button>
          </Card>
        </Show>

        <Show when={source() !== '' && source() === target()}>
          <Callout tone="warning">Pick two different trackers.</Callout>
        </Show>
        <Show when={fetchError()}>
          <Callout tone="error">{fetchError()}</Callout>
        </Show>

        <Show when={preview()}>
          {(p) => (
            <div class="flex flex-col gap-4">
              <Card class="flex gap-4 items-start">
                <Show when={p().coverUrl}>
                  <img src={p().coverUrl} alt="" class="size-30 shrink-0 rounded-sm border border-border object-cover" />
                </Show>
                <div class="min-w-0 flex-1 flex flex-col gap-1.5">
                  <div class="font-bold text-lg">{p().title || 'Untitled'}</div>
                  <div class="text-fg-secondary">{p().artists.map((artist) => artist.name).join(', ')}</div>
                  <div class="flex flex-wrap gap-1.5">
                    <Badge>{String(p().year || '—')}</Badge>
                    <Badge>{`${p().format} ${p().bitrate}`}</Badge>
                    <Badge>{p().media}</Badge>
                    <Show when={p().hasLog}><Badge>Log</Badge></Show>
                    <Show when={p().scene}><Badge>Scene</Badge></Show>
                  </div>
                  <div class="text-fg-muted text-sm">{p().tags}</div>
                  <div class="text-fg-muted text-sm">Uploaded by {p().sourceUploader || 'unknown'}</div>
                </div>
              </Card>

              <Show
                when={p().seedSavePath}
                fallback={
                  <Callout tone="warning">
                    The release files were not found in qBittorrent or the seeding folders. You need them to
                    seed on {trackerName(p().targetTrackerId)}.
                  </Callout>
                }
              >
                {(path) => <Callout tone="info">Files found in <span class="font-mono">{path()}</span></Callout>}
              </Show>

              <Card class="grid gap-4 @lg:grid-cols-2">
                <Field label={`Group on ${trackerName(p().targetTrackerId)}`}>
                  <div class="flex items-center gap-2">
                    <Select
                      class="flex-1"
                      value={group()}
                      options={[NEW_GROUP, ...p().targetGroups.map((g) => String(g.groupId))]}
                      labelFor={(value) => {
                        const found = p().targetGroups.find((g) => String(g.groupId) === value)
                        return found ? `${found.artist} – ${found.groupName}${found.year ? ` (${found.year})` : ''}` : 'New group'
                      }}
                      onChange={setGroup}
                    />
                    <Show when={group() !== NEW_GROUP}>
                      <Button
                        variant="ghost"
                        onClick={() => open(p().targetGroups.find((g) => String(g.groupId) === group())?.url ?? '')}
                      >
                        <Icon name="external-link" size={14} /> Open
                      </Button>
                    </Show>
                  </div>
                </Field>
                <Field label={`Release type on ${trackerName(p().targetTrackerId)}`}>
                  <Select
                    value={releaseTypeName()}
                    options={Object.keys(releaseTypes())}
                    onChange={(name) => setReleaseTypeId(releaseTypes()[name] ?? releaseTypeId())}
                  />
                </Field>
                <BbcodeDescriptionField
                  label="Release description"
                  description="A crosspost credit and the Avaroha line are added above it."
                  value={description()}
                  rows={8}
                  onChange={setDescription}
                />
                <div class="col-span-full flex flex-col gap-3">
                  <label class="flex items-center gap-3">
                    <Toggle on={rehostCover()} onChange={setRehostCover} label="Re-host the cover" />
                    <span>Re-host the cover on {trackerName(p().targetTrackerId)}'s cover image host</span>
                  </label>
                  <label class="flex items-center gap-3">
                    <Toggle
                      on={addToClient()}
                      onChange={setAddToClient}
                      disabled={!props.config.torrentClient.enabled || !p().seedSavePath}
                      label="Add to qBittorrent"
                    />
                    <span>Add to qBittorrent and seed from the files found</span>
                  </label>
                </div>
              </Card>

              <div>
                <Button variant="primary" loading={submitting()} disabled={submitting()} onClick={() => void submit()}>
                  <Icon name="upload" size={14} /> Upload to {trackerName(p().targetTrackerId)}
                </Button>
              </div>
            </div>
          )}
        </Show>

        <Show when={result()}>
          {(r) => {
            const value = r()
            return value.ok ? (
              <Callout tone="info">
                <div class="flex flex-col gap-2">
                  <div class="font-semibold">Uploaded as torrent {value.torrentId}.</div>
                  <div class="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => open(value.torrentUrl)}>Open torrent</Button>
                    <Button size="sm" variant="secondary" onClick={() => open(value.groupUrl)}>Open group</Button>
                  </div>
                  <Show when={value.savedTorrentPath}>
                    <div class="text-sm">Saved <span class="font-mono">{value.savedTorrentPath}</span></div>
                  </Show>
                  <div class="text-sm">{value.seeded ? 'Seeding in qBittorrent.' : 'Not added to qBittorrent.'}</div>
                  <For each={value.warnings}>{(warning) => <div class="text-sm text-warning">{warning}</div>}</For>
                </div>
              </Callout>
            ) : (
              <Callout tone="error">{value.error}</Callout>
            )
          }}
        </Show>
      </ContentFrame>
    </div>
  )
}
