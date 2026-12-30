import type { Page } from '@playwright/test'

// Adds style rules the way a user's own style sheet or a test probe would, for a page served with the production CSP
// (public/_headers, mirrored by `vite preview`). Its style-src has no 'unsafe-inline', so a <style> element, which
// page.addStyleTag inserts, is blocked; a constructed sheet goes in through the CSSOM, which the policy allows. A user's
// real style sheet or extension is outside the page's CSP altogether. Adopted sheets come after the document's own in the
// cascade, as a <style> appended to <head> did.
export const addStyle = (page: Page, css: string) =>
  page.evaluate((text) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(text)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }, css)
