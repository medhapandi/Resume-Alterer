import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { SegmentedControl, SurfaceCard } from './ui';

interface DocxPreviewPaneProps {
  buffer: Uint8Array | null;
  label: string;
}

export function DocxPreviewPane({ buffer, label }: DocxPreviewPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [rendering, setRendering] = useState(false);
  const [zoom, setZoom] = useState<'100' | '115' | '130'>('115');

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !buffer) return;
    let cancelled = false;
    setRendering(true);

    // Render into an isolated off-DOM container and swap atomically to prevent race overwrites
    const temp = document.createElement('div');
    const copy = new Uint8Array(buffer);

    renderAsync(copy.buffer, temp, undefined, {
      className: 'docx-preview-doc',
      inWrapper: true,
      hideWrapperOnPrint: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
    })
      .then(() => {
        if (cancelled || !containerRef.current) return;
        containerRef.current.replaceChildren(...Array.from(temp.childNodes));
        setRendering(false);
      })
      .catch(() => {
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML =
          '<p class="text-sm text-rose-700 p-8 text-center">Unable to render document preview.</p>';
        setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buffer]);

  const zoomScale = zoom === '130' ? 1.3 : zoom === '115' ? 1.15 : 1;

  return (
    <SurfaceCard className="overflow-hidden">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 bg-zinc-50/80 px-6 py-4 text-base">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-zinc-900">{label}</span>
          {rendering && (
            <span className="text-sm font-medium text-blue-600">Rendering...</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-zinc-500">Zoom</span>
          <SegmentedControl
            items={[
              { id: '100', label: '100%' },
              { id: '115', label: '115%' },
              { id: '130', label: '130%' },
            ]}
            value={zoom}
            onChange={setZoom}
          />
        </div>
      </div>
      <div className="print-container max-h-[82vh] overflow-auto bg-zinc-100/90 p-8 text-zinc-900">
        <div
          ref={containerRef}
          style={{
            transform: `scale(${zoomScale})`,
            transformOrigin: 'top center',
            marginBottom: `${(zoomScale - 1) * 400}px`,
          }}
        />
      </div>
    </SurfaceCard>
  );
}
