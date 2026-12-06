import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import type { DocNode } from '@resume-alterer/shared-schemas';

export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
export const MAX_COMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_XML_PART_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_ZIP_ENTRIES = 500;

export interface DocxParseResult {
  nodes: DocNode[];
  warnings: string[];
  rawText: string;
}

export interface DocxPatchInput {
  docNodeId: string;
  newText: string;
}

export interface DocxApplyResult {
  buffer: Uint8Array;
  appliedCount: number;
  missedIds: string[];
}

export class DocxSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocxSecurityError';
  }
}

function assertZipMagicBytes(bytes: Uint8Array): void {
  if (
    bytes.length < 4 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 0x03 ||
    bytes[3] !== 0x04
  ) {
    throw new DocxSecurityError('Invalid DOCX file: missing ZIP magic header.');
  }
}

function assertSafeXmlString(xml: string, partName: string): void {
  if (/<!DOCTYPE\b/i.test(xml) || /<!ENTITY\b/i.test(xml)) {
    throw new DocxSecurityError(`Unsafe XML declaration detected in ${partName}.`);
  }
}

export async function loadValidatedDocxZip(buffer: ArrayBuffer | Uint8Array): Promise<JSZip> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength > MAX_COMPRESSED_BYTES) {
    throw new DocxSecurityError(
      `DOCX file exceeds maximum allowed size of ${MAX_COMPRESSED_BYTES / (1024 * 1024)} MB.`
    );
  }
  assertZipMagicBytes(bytes);

  const zip = await JSZip.loadAsync(bytes);
  const entryNames = Object.keys(zip.files);
  if (entryNames.length > MAX_ZIP_ENTRIES) {
    throw new DocxSecurityError(`DOCX archive exceeds ${MAX_ZIP_ENTRIES} entries.`);
  }

  let totalUncompressed = 0;
  for (const name of entryNames) {
    const file = zip.files[name];
    if (file.dir) continue;
    const dataMeta = (file as unknown as { _data?: { uncompressedSize?: number } })._data;
    const estSize = dataMeta?.uncompressedSize ?? 0;
    if (estSize > MAX_XML_PART_BYTES && name.endsWith('.xml')) {
      throw new DocxSecurityError(`XML part ${name} exceeds ${MAX_XML_PART_BYTES} bytes.`);
    }
    totalUncompressed += estSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new DocxSecurityError('DOCX uncompressed size exceeds 50 MB safety limit.');
    }
  }

  if (!zip.file('word/document.xml')) {
    throw new DocxSecurityError('Invalid DOCX package: missing word/document.xml.');
  }

  return zip;
}

function getDirectChildrenByNS(parent: Node, ns: string, localName: string): Element[] {
  const result: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (
      child.nodeType === 1 &&
      (child as Element).namespaceURI === ns &&
      (child as Element).localName === localName
    ) {
      result.push(child as Element);
    }
  }
  return result;
}

function isSkippableContainer(el: Element): boolean {
  if (el.namespaceURI === MC_NS && el.localName === 'Fallback') return true;
  if (
    el.namespaceURI === W_NS &&
    (el.localName === 'del' ||
      el.localName === 'delText' ||
      el.localName === 'rPr' ||
      el.localName === 'pPr' ||
      el.localName === 'txbxContent')
  ) {
    return true;
  }
  return false;
}

/**
 * Collects own <w:t> elements inside a paragraph without crossing into nested
 * <w:txbxContent>, <mc:Fallback>, <w:del>, or nested <w:p> boundaries.
 */
function collectOwnTextNodes(pNode: Element): Element[] {
  const nodes: Element[] = [];
  function walk(node: Node): void {
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (el !== pNode && el.namespaceURI === W_NS && el.localName === 'p') return;
    if (isSkippableContainer(el)) return;
    if (el.namespaceURI === W_NS && el.localName === 't') {
      nodes.push(el);
      return;
    }
    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i]);
    }
  }
  walk(pNode);
  return nodes;
}

function getParagraphText(pNode: Element): string {
  let out = '';
  function walk(node: Node): void {
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (el !== pNode && el.namespaceURI === W_NS && el.localName === 'p') return;
    if (isSkippableContainer(el)) return;

    if (el.namespaceURI === W_NS) {
      if (el.localName === 't') {
        out += el.textContent ?? '';
        return;
      }
      if (el.localName === 'tab') {
        out += '\t';
        return;
      }
      if (el.localName === 'br' || el.localName === 'cr') {
        out += '\n';
        return;
      }
    }
    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i]);
    }
  }
  walk(pNode);
  return out;
}

function getParagraphStyleId(pNode: Element): string | null {
  const pPr = getDirectChildrenByNS(pNode, W_NS, 'pPr')[0];
  if (!pPr) return null;
  const pStyle = getDirectChildrenByNS(pPr, W_NS, 'pStyle')[0];
  if (!pStyle) return null;
  return pStyle.getAttributeNS(W_NS, 'val') || pStyle.getAttribute('w:val') || null;
}

function isParagraphListItem(pNode: Element): boolean {
  const pPr = getDirectChildrenByNS(pNode, W_NS, 'pPr')[0];
  if (!pPr) return false;
  return getDirectChildrenByNS(pPr, W_NS, 'numPr').length > 0;
}

interface IndexedParagraph {
  docNodeId: string;
  element: Element;
  inTable: boolean;
}

function collectBodyParagraphs(doc: Document): IndexedParagraph[] {
  const body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
  if (!body) return [];

  const result: IndexedParagraph[] = [];
  let pCounter = 0;
  let tblCounter = 0;
  let txbxCounter = 0;

  function scanForTextboxes(node: Element): void {
    for (let i = 0; i < node.childNodes.length; i++) {
      const child = node.childNodes[i];
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      if (el.namespaceURI === MC_NS && el.localName === 'Fallback') continue;
      if (el.namespaceURI === W_NS && el.localName === 'txbxContent') {
        const boxId = `txbx:${txbxCounter++}`;
        let boxP = 0;
        for (let j = 0; j < el.childNodes.length; j++) {
          const bChild = el.childNodes[j];
          if (
            bChild.nodeType === 1 &&
            (bChild as Element).namespaceURI === W_NS &&
            (bChild as Element).localName === 'p'
          ) {
            result.push({
              docNodeId: `${boxId}/p:${boxP++}`,
              element: bChild as Element,
              inTable: false,
            });
          }
        }
        continue;
      }
      scanForTextboxes(el);
    }
  }

  function walkTable(tblEl: Element, tblPrefix: string): void {
    const rows = getDirectChildrenByNS(tblEl, W_NS, 'tr');
    rows.forEach((tr, rIdx) => {
      const cells = getDirectChildrenByNS(tr, W_NS, 'tc');
      cells.forEach((tc, cIdx) => {
        let cellP = 0;
        let nestedTbl = 0;
        function walkCell(container: Element): void {
          for (let j = 0; j < container.childNodes.length; j++) {
            const cellChild = container.childNodes[j];
            if (cellChild.nodeType !== 1) continue;
            const el = cellChild as Element;
            if (el.namespaceURI === MC_NS && el.localName === 'Fallback') continue;
            if (el.namespaceURI !== W_NS) continue;
            if (el.localName === 'p') {
              result.push({
                docNodeId: `${tblPrefix}/tr:${rIdx}/tc:${cIdx}/p:${cellP++}`,
                element: el,
                inTable: true,
              });
              scanForTextboxes(el);
            } else if (el.localName === 'tbl') {
              walkTable(el, `${tblPrefix}/tr:${rIdx}/tc:${cIdx}/tbl:${nestedTbl++}`);
            } else if (el.localName === 'sdt') {
              const sdtContent = getDirectChildrenByNS(el, W_NS, 'sdtContent')[0];
              if (sdtContent) walkCell(sdtContent);
            }
          }
        }
        walkCell(tc);
      });
    });
  }

  function walkContainer(container: Element, prefix: string, inTable: boolean): void {
    for (let i = 0; i < container.childNodes.length; i++) {
      const child = container.childNodes[i];
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      if (el.namespaceURI === MC_NS && el.localName === 'Fallback') continue;
      if (el.namespaceURI !== W_NS) continue;

      if (el.localName === 'p') {
        const id = prefix ? `${prefix}/p:${pCounter++}` : `p:${pCounter++}`;
        result.push({ docNodeId: id, element: el, inTable });
        scanForTextboxes(el);
      } else if (el.localName === 'tbl') {
        walkTable(el, `tbl:${tblCounter++}`);
      } else if (el.localName === 'sdt') {
        const sdtContent = getDirectChildrenByNS(el, W_NS, 'sdtContent')[0];
        if (sdtContent) {
          walkContainer(sdtContent, prefix, inTable);
        }
      }
    }
  }

  walkContainer(body, '', false);
  return result;
}

export async function parseDocxNodes(buffer: ArrayBuffer | Uint8Array): Promise<DocxParseResult> {
  const zip = await loadValidatedDocxZip(buffer);
  const docXml = await zip.file('word/document.xml')!.async('string');
  if (docXml.length > MAX_XML_PART_BYTES) {
    throw new DocxSecurityError('word/document.xml exceeds maximum XML size limit.');
  }
  assertSafeXmlString(docXml, 'word/document.xml');

  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const warnings: string[] = [];

  if (doc.getElementsByTagNameNS(W_NS, 'del').length > 0 || doc.getElementsByTagNameNS(W_NS, 'ins').length > 0) {
    warnings.push('Document contains Word Tracked Changes; accept or reject them before final submission.');
  }

  const indexed = collectBodyParagraphs(doc);
  const nodes: DocNode[] = indexed.map(({ docNodeId, element, inTable }) => {
    const text = getParagraphText(element);
    return {
      docNodeId,
      text,
      styleId: getParagraphStyleId(element),
      isListItem: isParagraphListItem(element),
      inTable,
      hasHyperlink: element.getElementsByTagNameNS(W_NS, 'hyperlink').length > 0,
      charLength: text.length,
    };
  });

  const rawText = nodes
    .map((n) => n.text.trim())
    .filter(Boolean)
    .join('\n');

  return { nodes, warnings, rawText };
}

function isRunBold(tNode: Element): boolean {
  const run = tNode.parentNode as Element | null;
  if (!run || run.namespaceURI !== W_NS || run.localName !== 'r') return false;
  const rPr = getDirectChildrenByNS(run, W_NS, 'rPr')[0];
  if (!rPr) return false;
  const b = getDirectChildrenByNS(rPr, W_NS, 'b')[0];
  if (!b) return false;
  const val = b.getAttributeNS(W_NS, 'val') || b.getAttribute('w:val');
  return val !== '0' && val !== 'false';
}

/**
 * Surgically updates <w:t> elements owned by a paragraph (including runs inside
 * <w:hyperlink>, <w:ins>, <w:sdtContent>, or <w:smartTag>) while keeping <w:pPr>,
 * <w:rPr>, bold label prefixes, images (<w:drawing>/<w:pict>), symbols (<w:sym>),
 * tabs, and nested textboxes intact.
 */
function replaceParagraphTextPreservingFormat(doc: Document, pNode: Element, newText: string): boolean {
  const textNodes = collectOwnTextNodes(pNode);

  // If single-line replacement replaces a <w:br/> multi-line paragraph, remove own stale <w:br/> nodes
  if (!newText.includes('\n')) {
    const brs = pNode.getElementsByTagNameNS(W_NS, 'br');
    const brList: Element[] = [];
    for (let i = 0; i < brs.length; i++) {
      // Only remove <w:br> directly belonging to this paragraph (not inside nested txbxContent)
      let cur: Node | null = brs[i].parentNode;
      let belongs = true;
      while (cur && cur !== pNode) {
        if (
          cur.nodeType === 1 &&
          (cur as Element).namespaceURI === W_NS &&
          ((cur as Element).localName === 'p' || (cur as Element).localName === 'txbxContent')
        ) {
          belongs = false;
          break;
        }
        cur = cur.parentNode;
      }
      if (belongs) brList.push(brs[i]);
    }
    for (const br of brList) {
      if (br.parentNode) br.parentNode.removeChild(br);
    }
  }

  if (textNodes.length > 0) {
    const colonIdx = newText.indexOf(':');
    const firstIsBold = isRunBold(textNodes[0]);
    const nonBoldIndices = textNodes
      .map((t, idx) => ({ idx, bold: isRunBold(t), len: (t.textContent ?? '').length }))
      .filter((x) => !x.bold);

    if (
      firstIsBold &&
      nonBoldIndices.length > 0 &&
      colonIdx > 0 &&
      colonIdx < 40 &&
      (textNodes[0].textContent ?? '').includes(':')
    ) {
      const bodyIdx = nonBoldIndices[0].idx;
      textNodes[0].setAttribute('xml:space', 'preserve');
      textNodes[0].textContent = newText.slice(0, colonIdx + 1);
      textNodes[bodyIdx].setAttribute('xml:space', 'preserve');
      textNodes[bodyIdx].textContent = newText.slice(colonIdx + 1);
      for (let i = 0; i < textNodes.length; i++) {
        if (i !== 0 && i !== bodyIdx) textNodes[i].textContent = '';
      }
    } else {
      let primaryIdx = 0;
      if (nonBoldIndices.length > 0) {
        nonBoldIndices.sort((a, b) => b.len - a.len);
        primaryIdx = nonBoldIndices[0].idx;
      } else {
        for (let i = 0; i < textNodes.length; i++) {
          if ((textNodes[i].textContent ?? '').length > 0) {
            primaryIdx = i;
            break;
          }
        }
      }

      const primaryT = textNodes[primaryIdx];
      primaryT.setAttribute('xml:space', 'preserve');
      primaryT.textContent = newText;

      for (let i = 0; i < textNodes.length; i++) {
        if (i !== primaryIdx) {
          textNodes[i].textContent = '';
        }
      }
    }
  } else {
    const existingRuns = getDirectChildrenByNS(pNode, W_NS, 'r');
    const targetRun = existingRuns.length > 0 ? existingRuns[0] : doc.createElementNS(W_NS, 'w:r');
    if (existingRuns.length === 0) {
      pNode.appendChild(targetRun);
    }
    const t = doc.createElementNS(W_NS, 'w:t');
    t.setAttribute('xml:space', 'preserve');
    t.textContent = newText;
    targetRun.appendChild(t);
  }

  const proofErrs = getDirectChildrenByNS(pNode, W_NS, 'proofErr');
  for (const pe of proofErrs) {
    pNode.removeChild(pe);
  }

  return true;
}

export async function applyDocxChangesDetailed(
  originalBuffer: ArrayBuffer | Uint8Array,
  patches: DocxPatchInput[]
): Promise<DocxApplyResult> {
  const zip = await loadValidatedDocxZip(originalBuffer);
  const docXml = await zip.file('word/document.xml')!.async('string');
  assertSafeXmlString(docXml, 'word/document.xml');

  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const indexed = collectBodyParagraphs(doc);
  const byId = new Map(indexed.map((item) => [item.docNodeId, item.element]));

  let appliedCount = 0;
  const missedIds: string[] = [];

  for (const patch of patches) {
    const pNode = byId.get(patch.docNodeId);
    if (!pNode) {
      missedIds.push(patch.docNodeId);
      continue;
    }
    if (replaceParagraphTextPreservingFormat(doc, pNode, patch.newText)) {
      appliedCount++;
    } else {
      missedIds.push(patch.docNodeId);
    }
  }

  const serialized = new XMLSerializer().serializeToString(doc);
  zip.file('word/document.xml', serialized);

  const buffer = await zip.generateAsync({ type: 'uint8array' });
  return { buffer, appliedCount, missedIds };
}

export async function applyDocxChanges(
  originalBuffer: ArrayBuffer | Uint8Array,
  patches: DocxPatchInput[]
): Promise<Uint8Array> {
  const res = await applyDocxChangesDetailed(originalBuffer, patches);
  return res.buffer;
}
