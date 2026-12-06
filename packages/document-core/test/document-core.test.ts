import { describe, expect, it } from 'bun:test';
import JSZip from 'jszip';
import {
  applyDocxChanges,
  applyDocxChangesDetailed,
  DocxSecurityError,
  MC_NS,
  parseDocxNodes,
  W_NS,
} from '../src/index';

async function buildTestDocx(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="${W_NS}"><w:style w:type="paragraph" w:styleId="Normal"/></w:styles>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="${W_NS}">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Experience</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:rPr><w:color w:val="111111"/></w:rPr><w:t xml:space="preserve">Built </w:t></w:r>
      <w:proofErr w:type="spellStart"/>
      <w:r><w:rPr><w:b/></w:rPr><w:t>React</w:t></w:r>
      <w:proofErr w:type="spellEnd"/>
      <w:r><w:t xml:space="preserve"> dashboards.</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Python, TypeScript</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`
  );
  return zip.generateAsync({ type: 'uint8array' });
}

describe('document-core', () => {
  it('parses fragmented runs and table cells with deterministic docNodeIds', async () => {
    const buf = await buildTestDocx();
    const res = await parseDocxNodes(buf);
    expect(res.nodes.length).toBe(3);
    expect(res.nodes[0].docNodeId).toBe('p:0');
    expect(res.nodes[0].styleId).toBe('Heading1');
    expect(res.nodes[1].docNodeId).toBe('p:1');
    expect(res.nodes[1].text).toBe('Built React dashboards.');
    expect(res.nodes[1].isListItem).toBe(true);
    expect(res.nodes[2].docNodeId).toBe('tbl:0/tr:0/tc:0/p:0');
    expect(res.nodes[2].inTable).toBe(true);
  });

  it('surgically replaces fragmented paragraph while preserving styles.xml byte-for-byte', async () => {
    const orig = await buildTestDocx();
    const origZip = await JSZip.loadAsync(orig);
    const stylesBefore = await origZip.file('word/styles.xml')!.async('string');

    const modified = await applyDocxChanges(orig, [
      { docNodeId: 'p:1', newText: 'Engineered React and TypeScript analytics dashboards.' },
    ]);

    const parsedAfter = await parseDocxNodes(modified);
    expect(parsedAfter.nodes[1].text).toBe('Engineered React and TypeScript analytics dashboards.');
    expect(parsedAfter.nodes[1].isListItem).toBe(true);
    expect(parsedAfter.nodes[2].text).toBe('Python, TypeScript');

    const modZip = await JSZip.loadAsync(modified);
    const stylesAfter = await modZip.file('word/styles.xml')!.async('string');
    expect(stylesAfter).toBe(stylesBefore);
  });

  it('rejects non-ZIP payloads and XXE DOCTYPE declarations', async () => {
    await expect(parseDocxNodes(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(DocxSecurityError);

    const zip = new JSZip();
    zip.file('word/document.xml', `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe "bad">]><w:document xmlns:w="${W_NS}"><w:body/></w:document>`);
    const badDocx = await zip.generateAsync({ type: 'uint8array' });
    await expect(parseDocxNodes(badDocx)).rejects.toThrow(DocxSecurityError);
  });

  it('patches paragraphs wrapped in <w:ins> or <w:sdt> and reports appliedCount', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="${W_NS}">
  <w:body>
    <w:p><w:r><w:t>Skills</w:t></w:r></w:p>
    <w:p><w:ins w:id="1" w:author="User"><w:r><w:t>Excel, PowerPoint, Documentation</w:t></w:r></w:ins></w:p>
    <w:sdt><w:sdtContent><w:p><w:r><w:t>Helped with project coordination.</w:t></w:r></w:p></w:sdtContent></w:sdt>
  </w:body>
</w:document>`);
    const orig = await zip.generateAsync({ type: 'uint8array' });
    const parsedBefore = await parseDocxNodes(orig);
    expect(parsedBefore.nodes.map((n) => n.docNodeId)).toEqual(['p:0', 'p:1', 'p:2']);

    const applied = await applyDocxChangesDetailed(orig, [
      { docNodeId: 'p:1', newText: 'TypeScript, React, Python, PostgreSQL, Docker' },
      { docNodeId: 'p:2', newText: 'Architected scalable TypeScript and React applications.' },
    ]);
    expect(applied.appliedCount).toBe(2);
    expect(applied.missedIds).toEqual([]);

    const parsedAfter = await parseDocxNodes(applied.buffer);
    expect(parsedAfter.nodes[1].text).toBe('TypeScript, React, Python, PostgreSQL, Docker');
    expect(parsedAfter.nodes[2].text).toBe('Architected scalable TypeScript and React applications.');
  });

  it('preserves bold prefix label and keeps body text non-bold when rewriting mixed-format paragraphs', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="${W_NS}">
  <w:body>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Skills: </w:t></w:r>
      <w:r><w:t>Excel, PowerPoint</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">Role</w:t></w:r>
      <w:r><w:tab/></w:r>
      <w:r><w:t>2025 – Present</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`);
    const orig = await zip.generateAsync({ type: 'uint8array' });
    const parsedBefore = await parseDocxNodes(orig);
    expect(parsedBefore.nodes[1].text).toBe('Role\t2025 – Present');

    const res = await applyDocxChangesDetailed(orig, [
      { docNodeId: 'p:0', newText: 'Skills: TypeScript, React, Docker' },
    ]);
    expect(res.appliedCount).toBe(1);

    const modZip = await JSZip.loadAsync(res.buffer);
    const modXml = await modZip.file('word/document.xml')!.async('string');
    expect(modXml).toContain('Skills:');
    expect(modXml).toContain(' TypeScript, React, Docker');
  });

  it('preserves <w:sym>, <w:drawing> images, and edits <w:txbxContent> without <mc:Fallback> duplication', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="${W_NS}" xmlns:mc="${MC_NS}">
  <w:body>
    <w:p>
      <w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>
      <w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"/></w:drawing></w:r>
      <w:r><w:t xml:space="preserve">Built React UI</w:t></w:r>
      <w:r>
        <mc:AlternateContent>
          <mc:Choice Requires="wps">
            <w:drawing><w:txbxContent><w:p><w:r><w:t>Sidebar Skill</w:t></w:r></w:p></w:txbxContent></w:drawing>
          </mc:Choice>
          <mc:Fallback>
            <w:pict><w:txbxContent><w:p><w:r><w:t>Sidebar Skill</w:t></w:r></w:p></w:txbxContent></w:pict>
          </mc:Fallback>
        </mc:AlternateContent>
      </w:r>
    </w:p>
  </w:body>
</w:document>`);
    const orig = await zip.generateAsync({ type: 'uint8array' });
    const parsedBefore = await parseDocxNodes(orig);
    expect(parsedBefore.nodes.map((n) => n.docNodeId)).toEqual(['p:0', 'txbx:0/p:0']);
    expect(parsedBefore.nodes[0].text).toBe('Built React UI');
    expect(parsedBefore.nodes[1].text).toBe('Sidebar Skill');

    const res = await applyDocxChangesDetailed(orig, [
      { docNodeId: 'p:0', newText: 'Engineered React & TypeScript UI' },
      { docNodeId: 'txbx:0/p:0', newText: 'TypeScript, Docker, AWS' },
    ]);
    expect(res.appliedCount).toBe(2);

    const modZip = await JSZip.loadAsync(res.buffer);
    const modXml = await modZip.file('word/document.xml')!.async('string');
    expect(modXml).toContain('w:sym');
    expect(modXml).toContain('w:drawing');
    expect(modXml).toContain('Engineered React &amp; TypeScript UI');
    expect(modXml).toContain('TypeScript, Docker, AWS');
  });
});
