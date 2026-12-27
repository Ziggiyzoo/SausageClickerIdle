// A figure shown through `format` (WCAG 1.3.1). A screen reader reads `1.23e45` letter by letter, so when the words differ from
// the written form the written form is hidden from it and the words are read instead, visually hidden. When they are the same
// (Named, a plain number) it is just text.
export function Num({ visual, spoken }: { readonly visual: string; readonly spoken: string }) {
  if (visual === spoken) return <>{visual}</>
  return (
    <>
      <span aria-hidden="true">{visual}</span>
      <span class="visually-hidden">{spoken}</span>
    </>
  )
}
