export type DiagnosticsProps = {
  // Set when the clipboard refused, so the text can be copied by hand.
  readonly shown: string | null
  readonly notice: string | null
  readonly onCopy: () => void
}

export function Diagnostics(_props: DiagnosticsProps) {
  return null
}
