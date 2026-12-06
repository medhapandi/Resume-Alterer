import { renderAsync } from 'docx-preview';

/**
 * Renders the modified DOCX into a clean, isolated hidden iframe with @page margin: 0
 * and inWrapper: false so Word's exact page dimensions and margins export 1:1 to PDF
 * without app UI chrome, grey wrappers, or browser title/URL headers.
 */
export async function exportDocxAsExactPdf(buffer: Uint8Array): Promise<void> {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  try {
    iframeDoc.open();
    iframeDoc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title></title>
    <style>
      @page {
        margin: 0 !important;
        size: auto;
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      section.docx {
        margin: 0 auto !important;
        box-shadow: none !important;
        page-break-after: always;
        break-after: page;
      }
      section.docx:last-child {
        page-break-after: auto;
        break-after: auto;
      }
    </style>
  </head>
  <body></body>
</html>`);
    iframeDoc.close();

    const copy = new Uint8Array(buffer);
    await renderAsync(copy.buffer, iframeDoc.body, undefined, {
      className: 'docx',
      inWrapper: false,
      hideWrapperOnPrint: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
    });

    await new Promise((r) => setTimeout(r, 150));
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  } finally {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  }
}
