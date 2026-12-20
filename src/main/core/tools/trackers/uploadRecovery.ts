import { readFile } from 'node:fs/promises'
import bencode from 'bencode'
import { infoHash, type TorrentMeta } from '../torrent/createTorrent'
import {
  ApiKeyRequiredError,
  TrackerRequestError,
  UploadOutcomeUnclearError,
  abortReason,
  type GazelleClient
} from './gazelle'
import { asRecord } from './json'
import type { TrackerUploadFiles, TrackerUploadResult } from './types'

export class TrackerUploadUncertainError extends TrackerRequestError {
  constructor(hash: string, cause: unknown) {
    super(
      `Upload result is unknown. The tracker may have accepted it. Check the tracker before retrying. Info hash: ${hash}`,
      { cause }
    )
    this.name = 'TrackerUploadUncertainError'
  }
}

/**
 * Uploads at most once per call, and never twice for one torrent.
 *
 * The torrent is looked up by info hash first, so a retry after an unclear
 * result returns the earlier upload. After an unclear result it is looked up
 * again; if it still can't be found the result stays unknown, because a
 * negative lookup can race an upload the tracker is still processing.
 */
export async function withUploadRecovery(
  client: GazelleClient,
  files: TrackerUploadFiles,
  send: () => Promise<TrackerUploadResult>,
  signal?: AbortSignal
): Promise<TrackerUploadResult> {
  if (signal?.aborted) throw abortReason(signal)
  const hash = await torrentInfoHash(files.torrentData)

  // OPS refuses hash lookups without an API key; those uploads go without the checks.
  let canLookUp = true
  try {
    const existing = await findUploadedTorrent(client, hash, signal)
    if (existing) return existing
  } catch (cause) {
    if (signal?.aborted) throw abortReason(signal)
    if (!(cause instanceof ApiKeyRequiredError)) {
      const reason = cause instanceof Error ? cause.message : String(cause)
      throw new TrackerRequestError(
        `Could not check for an existing torrent (${reason}). Upload was not sent.`,
        { cause }
      )
    }
    canLookUp = false
  }

  try {
    return await send()
  } catch (cause) {
    if (signal?.aborted) throw abortReason(signal)
    if (!(cause instanceof UploadOutcomeUnclearError)) throw cause
    if (canLookUp) {
      try {
        const uploaded = await findUploadedTorrent(client, hash, signal)
        if (uploaded) return uploaded
      } catch {
        if (signal?.aborted) throw abortReason(signal)
      }
    }
    throw new TrackerUploadUncertainError(hash, cause)
  }
}

async function torrentInfoHash(torrentData: TrackerUploadFiles['torrentData']): Promise<string> {
  const data = torrentData instanceof Blob
    ? new Uint8Array(await torrentData.arrayBuffer())
    : torrentData instanceof ArrayBuffer
      ? new Uint8Array(torrentData)
      : torrentData
  try {
    const meta = bencode.decode(data) as unknown as TorrentMeta
    if (
      !meta?.info || typeof meta.info !== 'object' ||
      Array.isArray(meta.info) || ArrayBuffer.isView(meta.info)
    ) {
      throw new Error('Missing info dictionary')
    }
    return infoHash(meta)
  } catch (cause) {
    throw new TrackerRequestError('Invalid torrent file. Upload was not sent.', { cause })
  }
}

async function findUploadedTorrent(
  client: GazelleClient,
  hash: string,
  signal?: AbortSignal
): Promise<TrackerUploadResult | null> {
  let response: unknown
  try {
    response = await client.apiCall('torrent', { hash: hash.toUpperCase() }, signal)
  } catch (err) {
    // Gazelle's current and older hash lookups answer a valid hash with no
    // torrent this way. Any other error is not proof that nothing was uploaded.
    if (err instanceof TrackerRequestError && /^(bad parameters|bad hash parameter)$/i.test(err.message)) {
      return null
    }
    throw err
  }
  const body = asRecord(response)
  const torrent = asRecord(body.torrent)
  const torrentId = Number(torrent.id)
  const groupId = Number(asRecord(body.group).id)
  if (
    !Number.isSafeInteger(torrentId) || torrentId <= 0 ||
    !Number.isSafeInteger(groupId) || groupId <= 0 ||
    (torrent.infoHash !== undefined && String(torrent.infoHash).toLowerCase() !== hash)
  ) {
    throw new TrackerRequestError('Invalid torrent lookup response')
  }
  return { torrentId, groupId }
}

/**
 * The piece length of the torrent an earlier attempt wrote. A retry reuses it,
 * so the info hash, and with it the duplicate check, stays the same even if
 * the piece size setting changed in between.
 */
export async function previousPieceLength(torrentPath: string | undefined): Promise<number | undefined> {
  if (!torrentPath) return undefined
  try {
    const meta = bencode.decode(await readFile(torrentPath)) as unknown as TorrentMeta
    const pieceLength = meta.info?.['piece length']
    return typeof pieceLength === 'number' && pieceLength > 0 ? pieceLength : undefined
  } catch {
    return undefined
  }
}
