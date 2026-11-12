/**
 * Product display URLs for job outputs.
 * Only signed object-store keys are product-preview URLs.
 * Never surface upstream temporary URLs — missing objectKey or sign
 * failure ⇒ undefined (UI shows queued / running / failed state).
 */
export function resolvePersistedOutputUrls(args: {
  objectKey: string | null | undefined
  thumbObjectKey: string | null | undefined
  signedOriginal: string | null | undefined
  signedThumb: string | null | undefined
}): { url: string | undefined; thumbUrl: string | undefined } {
  const url = args.objectKey
    ? (args.signedOriginal ?? undefined)
    : undefined

  let thumbUrl: string | undefined
  if (args.thumbObjectKey) {
    thumbUrl = args.signedThumb ?? url
  } else {
    thumbUrl = url
  }
  return { url, thumbUrl }
}
