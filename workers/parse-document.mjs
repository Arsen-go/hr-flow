import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import mammoth from 'mammoth';

const MAX_INPUT = 10 * 1024 * 1024;
const MAX_TEXT = 2_000_000;
const [mode, mimeType] = process.argv.slice(2);

try {
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT) throw new Error('Document exceeds the processing limit.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  let text = '';
  if (mimeType === 'application/pdf') {
    const task = getDocument({ data: new Uint8Array(bytes), stopAtErrors: true, verbosity: 0 });
    try {
      const document = await task.promise;
      if (document.numPages < 1) throw new Error('Invalid PDF document.');
      if (mode === 'extract') {
        const pages = [];
        for (let index = 1; index <= document.numPages; index += 1) {
          const page = await document.getPage(index);
          const content = await page.getTextContent();
          const pageText = content.items.map(item => 'str' in item ? item.str : '').join(' ');
          text += pageText.length > 0 ? (pages.length ? '\n\n' : '') + pageText : '';
          if (text.length > MAX_TEXT) throw new Error('Extracted text exceeds the processing limit.');
          pages.push(index);
          page.cleanup();
        }
      }
    } finally { await task.destroy(); }
  } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const result = await mammoth.extractRawText({ buffer: bytes });
    if (mode === 'extract') text = result.value;
  } else throw new Error('Unsupported document type.');
  if (mode === 'extract') {
    text = text.replace(/\r\n/g, '\n').trim();
    if (!text) throw new Error('No extractable text was found. OCR is not supported yet.');
    if (text.length > MAX_TEXT) throw new Error('Extracted text exceeds the processing limit.');
    process.stdout.write(text);
  }
} catch (error) {
  const message = error?.name === 'PasswordException' ? 'Encrypted documents are not supported.' :
    error?.message === 'No extractable text was found. OCR is not supported yet.' ? error.message :
    error?.message === 'Extracted text exceeds the processing limit.' ? error.message :
    error?.message === 'Document exceeds the processing limit.' ? error.message :
    'Unable to parse this document.';
  process.stderr.write(message);
  process.exitCode = 1;
}
