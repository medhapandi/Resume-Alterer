import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const POC_DIR = path.dirname(fileURLToPath(import.meta.url));
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

async function createSampleDocx(outPath) {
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
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/portfolio" TargetMode="External"/>
</Relationships>`
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W_NS}">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="TitleStyle">
    <w:name w:val="TitleStyle"/>
    <w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="1F4E79"/></w:rPr>
  </w:style>
</w:styles>`
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="TitleStyle"/></w:pPr>
      <w:r><w:t>Alex Rivera — Software Engineer</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">Portfolio: </w:t></w:r>
      <w:hyperlink r:id="rId2"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t>example.com/portfolio</w:t></w:r></w:hyperlink>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/></w:pPr>
      <w:r><w:rPr><w:color w:val="222222"/></w:rPr><w:t xml:space="preserve">Built </w:t></w:r>
      <w:proofErr w:type="spellStart"/>
      <w:r><w:rPr><w:b/><w:color w:val="222222"/></w:rPr><w:t>React</w:t></w:r>
      <w:proofErr w:type="spellEnd"/>
      <w:r><w:rPr><w:color w:val="222222"/></w:rPr><w:t xml:space="preserve"> dashboards for internal analytics.</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Languages: TypeScript, Python</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Frameworks: React, FastAPI</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`
  );

  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(outPath, buf);
}

function getParagraphText(pNode) {
  const texts = pNode.getElementsByTagNameNS(W_NS, 't');
  let out = '';
  for (let i = 0; i < texts.length; i++) {
    out += texts[i].textContent || '';
  }
  return out;
}

function replaceParagraphTextPreservingFormat(doc, pNode, newText) {
  const runs = [];
  for (let i = 0; i < pNode.childNodes.length; i++) {
    const child = pNode.childNodes[i];
    if (child.namespaceURI === W_NS && child.localName === 'r') {
      runs.push(child);
    }
  }
  if (runs.length === 0) return false;

  // Keep the first run and its <w:rPr>, update its <w:t>
  const firstRun = runs[0];
  let firstT = firstRun.getElementsByTagNameNS(W_NS, 't')[0];
  if (!firstT) {
    firstT = doc.createElementNS(W_NS, 'w:t');
    firstRun.appendChild(firstT);
  }
  firstT.setAttribute('xml:space', 'preserve');
  firstT.textContent = newText;

  // Remove trailing text runs and proofErr markers
  for (let i = 1; i < runs.length; i++) {
    pNode.removeChild(runs[i]);
  }
  const proofErrs = [];
  for (let i = 0; i < pNode.childNodes.length; i++) {
    const child = pNode.childNodes[i];
    if (child.namespaceURI === W_NS && child.localName === 'proofErr') {
      proofErrs.push(child);
    }
  }
  for (const pe of proofErrs) pNode.removeChild(pe);
  return true;
}

async function main() {
  const samplePath = path.join(POC_DIR, 'sample-resume.docx');
  const alteredPath = path.join(POC_DIR, 'altered-resume.docx');

  await createSampleDocx(samplePath);

  // Load working copy and perform run-aware replacement
  const originalBuf = fs.readFileSync(samplePath);
  const zip = await JSZip.loadAsync(originalBuf);
  const stylesBefore = await zip.file('word/styles.xml').async('string');
  const docXml = await zip.file('word/document.xml').async('string');

  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const paragraphs = doc.getElementsByTagNameNS(W_NS, 'p');

  let replaced = false;
  for (let i = 0; i < paragraphs.length; i++) {
    const txt = getParagraphText(paragraphs[i]);
    if (txt.includes('Built React dashboards')) {
      replaced = replaceParagraphTextPreservingFormat(
        doc,
        paragraphs[i],
        'Engineered TypeScript and React analytics dashboards for internal operations.'
      );
      console.log(`Replaced fragmented paragraph [p:${i}]: "${txt}"`);
    }
  }
  if (!replaced) throw new Error('Target fragmented paragraph not found');

  const updatedDocXml = new XMLSerializer().serializeToString(doc);
  zip.file('word/document.xml', updatedDocXml);

  const alteredBuf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(alteredPath, alteredBuf);

  // Verify untouched part is byte-identical
  const verifyZip = await JSZip.loadAsync(alteredBuf);
  const stylesAfter = await verifyZip.file('word/styles.xml').async('string');
  if (stylesBefore !== stylesAfter) {
    throw new Error('word/styles.xml was unexpectedly modified!');
  }
  console.log('Verified word/styles.xml is byte-identical.');

  // Convert both to PDF using LibreOffice headless
  execSync(`libreoffice --headless --convert-to pdf --outdir "${POC_DIR}" "${samplePath}" "${alteredPath}"`, {
    stdio: 'inherit'
  });

  const samplePdf = path.join(POC_DIR, 'sample-resume.pdf');
  const alteredPdf = path.join(POC_DIR, 'altered-resume.pdf');
  if (!fs.existsSync(samplePdf) || !fs.existsSync(alteredPdf)) {
    throw new Error('LibreOffice PDF conversion failed.');
  }
  console.log('PoC SUCCESS:', {
    samplePdfBytes: fs.statSync(samplePdf).size,
    alteredPdfBytes: fs.statSync(alteredPdf).size
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
