const extensions: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'text/markdown': 'md',
  'text/html': 'html',
};

export type Chunk = {chunk?: string; done: boolean};
export const sharedExtension = (mime = '') => Object.hasOwn(extensions, mime) ? extensions[mime] : '';

export async function readShareFile(mime: string, read: () => Promise<Chunk>) {
  const ext = sharedExtension(mime);
  if (!ext) throw new Error('unsupported');
  const parts: BlobPart[] = [];
  let size = 0;
  for (;;) {
    const {chunk, done} = await read();
    if (done) break;
    if (!chunk) throw new Error('unreadable');
    const bytes = Uint8Array.from(atob(chunk), ch => ch.charCodeAt(0));
    size += bytes.length;
    if (size > 25 * 1024 * 1024) throw new Error('oversize');
    parts.push(bytes);
  }
  if (!size) throw new Error('empty');
  return new File(parts, '分享文件-' + Date.now() + '.' + ext, {type: mime});
}
