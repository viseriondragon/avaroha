import { For, Show, createMemo, createSignal } from 'solid-js'
import type { Config } from '@shared/types/config'
import type { NotifyPayload } from '@shared/types'
import type { CrosspostPreview, CrosspostResult } from '@shared/types/crosspost'
import type { UploadTrackerId } from '@shared/trackers'
import { trackerName } from '@shared/trackers'
import { enabledTrackerOptions } from '@shared/config/trackers'
import { releaseTypesFor } from '@shared/upload/releaseTypes'
import { Select } from '../../components/Select'
import { Toggle } from '../../components/Toggle'
import { TrackerIcon } from '../../components/TrackerIcon'
import { Button, Callout, Icon, Spinner } from '../../ui'

export function CrosspostScreen(props: { config: Config; onNotify: (payload: NotifyPayload) => void }) {
  const trackers = createMemo(() => enabledTrackerOptions(props.config))

  const [source, setSource] = createSignal<UploadTrackerId | ''>(trackers()[0] ?? '')
  const [target, setTarget] = createSignal<UploadTrackerId | ''>(trackers()[1] ?? '')
  const [input, setInput] = createSignal('')
  const [loading, setLoading] = createSignal(false)
  const [preview, setPreview] = createSignal<CrosspostPreview | null>(null)

  const [releaseTypeId, setReleaseTypeId] = createSignal(0)
  const [description, setDescription] = createSignal('')
  const [rehostCover, setRehostCover] = createSignal(false)
  const [addToClient, setAddToClient] = createSignal(false)

  const [submitting, setSubmitting] = createSignal(false)
  const [result, setResult] = createSignal<CrosspostResult | null>(null)

  const inputStyle = {
    padding: '7px 10px',
    'font-size': 'var(--text-sm)',
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    'border-radius': 'var(--radius-sm)',
    color: 'var(--fg-primary)'
  } as const

  // Changing either selector makes the current preview stale: the release-type
  // dropdown follows the live target's id space, but submission uses the
  // preview's target. Trackers number release types differently (e.g. id 17 is
  // Demo on DesiGaane but DJ Mix on Orpheus), so a stale preview could submit a
  // type meant for one tracker against another. Drop the preview and require a
  // fresh fetch so both always agree on the target.
  const invalidatePreview = (): void => {
    setPreview(null)
    setResult(null)
  }
  const changeSource = (id: UploadTrackerId): void => {
    if (id === source()) return
    setSource(id)
    invalidatePreview()
  }
  const changeTarget = (id: UploadTrackerId): void => {
    if (id === target()) return
    setTarget(id)
    invalidatePreview()
  }

  // Bind the release-type options to the *preview's* target, not the live
  // selector, so the id space shown always matches the target that submission
  // actually uses. (Invalidation above keeps them equal; this makes it
  // structural rather than timing-dependent.)
  const releaseTypeMap = createMemo(() => {
    const t = preview()?.targetTrackerId ?? target()
    return t ? releaseTypesFor(t) : {}
  })
  const releaseTypeName = (): string => {
    const entry = Object.entries(releaseTypeMap()).find(([, id]) => id === releaseTypeId())
    return entry?.[0] ?? 'Unknown'
  }

  const canFetch = (): boolean =>
    source() !== '' && target() !== '' && source() !== target() && input().trim() !== '' && !loading()

  const fetchSource = async (): Promise<void> => {
    const src = source()
    const tgt = target()
    if (src === '' || tgt === '') return
    setLoading(true)
    setResult(null)
    setPreview(null)
    try {
      const p = await window.avaroha.crosspost.fetchSource(src, tgt, input().trim())
      setPreview(p)
      setReleaseTypeId(p.releaseTypeId)
      setDescription(p.releaseDescription)
      setRehostCover(tgt === 'desigaane')
      setAddToClient(props.config.torrentClient.enabled && p.locatedFolder !== null)
    } catch (err) {
      props.onNotify({ level: 'error', message: `Fetch failed: ${String(err)}` })
    } finally {
      setLoading(false)
    }
  }

  const submit = async (): Promise<void> => {
    const p = preview()
    if (!p) return
    setSubmitting(true)
    setResult(null)
    try {
      const res = await window.avaroha.crosspost.submit({
        sourceTrackerId: p.sourceTrackerId,
        targetTrackerId: p.targetTrackerId,
        sourceTorrentId: p.sourceTorrentId,
        releaseTypeId: releaseTypeId(),
        releaseDescription: description(),
        rehostCover: rehostCover(),
        addToClient: addToClient()
      })
      setResult(res)
      if (res.ok) {
        props.onNotify({ level: 'success', message: `Crossposted to ${trackerName(p.targetTrackerId)}` })
      } else {
        props.onNotify({ level: 'error', message: res.error })
      }
    } catch (err) {
      props.onNotify({ level: 'error', message: `Crosspost failed: ${String(err)}` })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div class="upload-start-screen">
      <header class="upload-start-header">
        <div>
          <h1 class="upload-start-title">Crosspost</h1>
          <p class="upload-start-subtitle">Repost an existing upload from one tracker to another.</p>
        </div>
      </header>

      <div class="upload-start-body">
        <div class="content-frame upload-start-content" style={{ gap: '16px' }}>
          <div style={{ display: 'flex', 'align-items': 'flex-end', gap: '12px', 'flex-wrap': 'wrap' }}>
            <TrackerPicker label="From" value={source()} options={trackers()} onChange={changeSource} />
            <Icon name="chevron-right" size={18} />
            <TrackerPicker label="To" value={target()} options={trackers()} onChange={changeTarget} />
            <div style={{ flex: 1, 'min-width': '220px' }}>
              <FieldLabel>Source torrent link or id</FieldLabel>
              <input
                style={{ ...inputStyle, width: '100%' }}
                placeholder="https://…/torrents.php?torrentid=12345"
                value={input()}
                onInput={(e) => setInput(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && canFetch() && void fetchSource()}
              />
            </div>
            <Button variant="primary" disabled={!canFetch()} onClick={() => void fetchSource()}>
              <Show when={loading()} fallback={<><Icon name="search" size={14} /> Fetch</>}>
                <Spinner /> Fetching…
              </Show>
            </Button>
          </div>

          <Show when={source() !== '' && target() !== '' && source() === target()}>
            <Callout tone="warning">Pick two different trackers.</Callout>
          </Show>
          <Show when={trackers().length < 2}>
            <Callout tone="warning">
              Enable at least two trackers in Settings to crosspost between them.
            </Callout>
          </Show>

          <Show when={preview()}>
            {(p) => (
              <div class="upload-start-section" style={{ display: 'flex', 'flex-direction': 'column', gap: '14px' }}>
                <Show when={p().alreadyOnTarget}>
                  <Callout tone="warning">
                    The source description already mentions {trackerName(p().targetTrackerId)}. This may
                    already be crossposted — double-check before continuing.
                  </Callout>
                </Show>
                <Show
                  when={p().locatedFolder}
                  fallback={
                    <Callout tone="warning">
                      Release files not found locally. A rewritten source .torrent will be uploaded — you
                      must have the data to seed on {trackerName(p().targetTrackerId)}.
                    </Callout>
                  }
                >
                  {(folder) => <Callout tone="info">Files located: <span class="mono">{folder()}</span></Callout>}
                </Show>

                <div style={{ display: 'flex', gap: '16px', 'align-items': 'flex-start' }}>
                  <Show when={p().coverUrl}>
                    <img
                      src={p().coverUrl}
                      alt=""
                      style={{ width: '120px', height: '120px', 'object-fit': 'cover', 'border-radius': 'var(--radius-sm)', border: '1px solid var(--border)' }}
                    />
                  </Show>
                  <div style={{ flex: 1, 'min-width': 0 }}>
                    <div style={{ 'font-weight': 700, 'font-size': '16px' }}>{p().title || '(untitled)'}</div>
                    <div style={{ color: 'var(--fg-secondary)', 'margin-top': '2px' }}>
                      {p().artists.map((a) => a.name).join(', ')}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', 'flex-wrap': 'wrap', 'margin-top': '8px', color: 'var(--fg-secondary)', 'font-size': '13px' }}>
                      <span>{p().year || '—'}</span>
                      <span>·</span>
                      <span>{p().format} / {p().bitrate}</span>
                      <span>·</span>
                      <span>{p().media}</span>
                      <Show when={p().hasLog}><span>·</span><span>Has log</span></Show>
                      <Show when={p().scene}><span>·</span><span>Scene</span></Show>
                    </div>
                    <div style={{ color: 'var(--fg-tertiary)', 'font-size': '12px', 'margin-top': '6px' }}>
                      {p().tags.join(', ')}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '16px', 'flex-wrap': 'wrap', 'align-items': 'flex-end' }}>
                  <div style={{ 'min-width': '200px' }}>
                    <FieldLabel>Release type ({trackerName(p().targetTrackerId)})</FieldLabel>
                    <Select
                      value={releaseTypeName()}
                      options={Object.keys(releaseTypeMap())}
                      onChange={(name) => setReleaseTypeId(releaseTypeMap()[name] ?? 0)}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel>Release description (a Avaroha cross-post credit is added above this)</FieldLabel>
                  <textarea
                    style={{ ...inputStyle, width: '100%', 'min-height': '120px', 'font-family': 'var(--font-mono)', resize: 'vertical' }}
                    value={description()}
                    onInput={(e) => setDescription(e.currentTarget.value)}
                  />
                </div>

                <div style={{ display: 'flex', gap: '20px', 'flex-wrap': 'wrap' }}>
                  <ToggleRow
                    on={rehostCover()}
                    onChange={setRehostCover}
                    label="Re-host cover on ImgBB"
                    hint={p().targetTrackerId === 'desigaane' ? 'recommended for DesiGaane' : undefined}
                  />
                  <ToggleRow
                    on={addToClient()}
                    onChange={setAddToClient}
                    label="Add to qBittorrent"
                    hint={!props.config.torrentClient.enabled ? 'qBittorrent disabled' : undefined}
                  />
                </div>

                <div>
                  <Button variant="primary" disabled={submitting() || releaseTypeId() === 0} onClick={() => void submit()}>
                    <Show when={submitting()} fallback={<><Icon name="upload" size={14} /> Crosspost to {trackerName(p().targetTrackerId)}</>}>
                      <Spinner /> Crossposting…
                    </Show>
                  </Button>
                </div>
              </div>
            )}
          </Show>

          <Show when={result()}>
            {(res) => (
              <Show
                when={res().ok}
                fallback={<Callout tone="error">{(res() as { ok: false; error: string }).error}</Callout>}
              >
                {(() => {
                  const ok = res() as Extract<CrosspostResult, { ok: true }>
                  return (
                    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '8px' }}>
                      <Callout tone="info">
                        Crossposted.{' '}
                        <a href="#" onClick={(e) => { e.preventDefault(); void window.avaroha.shell.openExternal(ok.torrentUrl) }}>
                          Open the new torrent
                        </a>
                        {ok.seeded ? ' · added to qBittorrent' : ''}
                      </Callout>
                      <For each={ok.warnings}>{(w) => <Callout tone="warning">{w}</Callout>}</For>
                    </div>
                  )
                })()}
              </Show>
            )}
          </Show>
        </div>
      </div>
    </div>
  )
}

function TrackerPicker(props: {
  label: string
  value: UploadTrackerId | ''
  options: UploadTrackerId[]
  onChange: (id: UploadTrackerId) => void
}) {
  return (
    <div style={{ 'min-width': '150px' }}>
      <FieldLabel>{props.label}</FieldLabel>
      <div style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
        <Show when={props.value !== ''}>
          <TrackerIcon trackerId={props.value as UploadTrackerId} size={18} />
        </Show>
        <Select
          value={props.value}
          options={props.options}
          labelFor={(id) => (id ? trackerName(id as UploadTrackerId) : 'Select…')}
          onChange={(id) => props.onChange(id as UploadTrackerId)}
          style={{ flex: 1 }}
        />
      </div>
    </div>
  )
}

function FieldLabel(props: { children: unknown }) {
  return (
    <div style={{ 'font-size': '12px', color: 'var(--fg-secondary)', 'margin-bottom': '4px', 'font-weight': 600 }}>
      {props.children as never}
    </div>
  )
}

function ToggleRow(props: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string }) {
  return (
    <div style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
      <Toggle on={props.on} onChange={props.onChange} label={props.label} />
      <span>{props.label}</span>
      <Show when={props.hint}>
        <span style={{ color: 'var(--fg-tertiary)', 'font-size': '12px' }}>({props.hint})</span>
      </Show>
    </div>
  )
}
