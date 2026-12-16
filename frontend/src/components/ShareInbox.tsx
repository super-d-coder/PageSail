import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { createDocument, importLinkDocument } from '../api/documents';
import { deriveTextDocumentTitle } from '../lib/document-category';
import { sharedUrl } from '../lib/sharedUrl';
import { readShareFile, sharedExtension, type Chunk } from '../lib/shareFile';
import { enqueuePendingFileUpload, enqueuePendingLinkImport, enqueuePendingTextDraft } from '../offline/uploadQueue';
import { queuePendingVectorSync } from '../offline/pendingVectorSync';
import { useAppStore } from '../store/useAppStore';

type Share = { title?: string; text?: string; token?: string; mime?: string; error?: string; example?: boolean };
const receiver = registerPlugin<{
  readChunk(args: {token: string}): Promise<Chunk>;
  release(args: {token: string}): Promise<void>;
  addListener(name: 'share', handle: (share: Share) => void): Promise<PluginListenerHandle>;
}>('PageSailShare');

export function ShareInbox() {
  const lab = import.meta.env.VITE_READER_LAB === 'true';
  const [items, setItems] = useState<Share[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const quick = () => setItems(previous => [...previous, {text: ''}]);
    window.addEventListener('pagesail:quick-text', quick);
    return () => window.removeEventListener('pagesail:quick-text', quick);
  }, []);
  useEffect(() => {
    if (lab) {
      const simulate = async () => {
        const { shareExample } = await import('../lib/labShares');
        setItems(previous => [...previous, {text:shareExample, example:true}]);
      };
      window.addEventListener('pagesail:share-example', simulate);
      return () => window.removeEventListener('pagesail:share-example', simulate);
    }
    if (Capacitor.getPlatform() !== 'android') return;
    const listener = receiver.addListener('share', (item) => {
      if (item.token || item.error) {
        setItems(previous => [...previous, item]);
        return;
      }
      const {text = '', title} = item;
      if (!text.trim()) return;
      const draft = title && !text.includes(title) ? title + '\n\n' + text : text;
      setItems(previous => [...previous, {text:draft}]);
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, []);
  if (!items.length) return null;
  const {text = '', token, mime, error, example} = items[0];
  const extension = sharedExtension(mime);
  const url = sharedUrl(text);
  const close = () => {
    if (token) void receiver.release({token}).catch(() => {});
    setItems(previous => previous.slice(1));
    setMessage('');
    setSaved(false);
  };
  async function saveFile() {
    if (!token || !mime || busy) return;
    setBusy(true);
    try {
      const file = await readShareFile(mime, () => receiver.readChunk({token}));
      await enqueuePendingFileUpload(file);
      useAppStore.getState().refreshPendingUploadCount();
      setSaved(true);
      setMessage('已加入本机队列。联网后回到书架查看上传和解析进度。');
    } catch (e) {
      setMessage(e instanceof Error && e.message === 'oversize' ? '文件超过 25 MB。' : '无法暂存，请检查空间或从原应用重新分享。');
    } finally {
      setBusy(false);
    }
  }
  async function save(link: string | null) {
    if (busy || !text.trim()) return;
    setBusy(true);
    const draft = { title: deriveTextDocumentTitle(text), raw_content: text.trim() };
    try {
      if (lab) {
        (await import('../lib/labShares')).saveLabShare(draft);
        await useAppStore.getState().fetchDocuments({ silent: true });
        setMessage(example ? '已存入当前浏览器。去读价格案例，试试查找「补一行日志」。' : '已存入当前浏览器的体验书架。');
      } else if (!navigator.onLine) {
        if (link) enqueuePendingLinkImport({ url: link });
        else enqueuePendingTextDraft(draft);
        useAppStore.getState().refreshPendingUploadCount();
        setMessage('已加入本机待同步队列，联网后可在书架同步。');
      } else {
        const result = link ? await importLinkDocument({ url: link }) : await createDocument(draft);
        setMessage('已存入书架');
        // Cache the full text even if the user never opens the shared item.
        void (async () => {
          queuePendingVectorSync([result.doc_id]);
          const store = useAppStore.getState();
          await store.fetchDocuments({ silent: true });
          await store.ensureDocumentDetail(result.doc_id);
        })().catch(() => { /* Cloud save succeeded. Normal library sync can retry. */ });
      }
      setSaved(true);
    } catch {
      setMessage(link ? '提取失败，可以只保存分享文字和链接。' : '保存失败，内容还在这里，请检查网络后重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-[200] grid place-items-center bg-black/40 p-5">
      <section role="dialog" aria-modal="true" aria-label="分享至 PageSail"
        className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 text-sm text-slate-800 shadow-xl">
        <h2 className="text-lg font-bold">保存到 PageSail</h2>
        {!saved && error && <p>{error === 'full' ? '请先处理已收到的文件，再重新分享。' : '无法读取分享内容，请从原应用重新分享或在书架选择文件。'}</p>}
        {!saved && token && (extension ? <>
          <p>收到一份 {extension.toUpperCase()} 文件。确认后暂存至本机并在联网时上传到云端解析，最大 25 MB。</p>
          <button disabled={busy} onClick={() => void saveFile()} className="w-full rounded-xl bg-violet-700 p-3 text-white">加入导入队列</button>
        </> : <p>暂不支持该文件类型。</p>)}
        {!saved && !error && !token && <>
          <textarea aria-label="分享内容" placeholder="粘贴链接、摘录或笔记…" className="h-32 w-full rounded-xl bg-slate-50 p-3" value={text} disabled={busy}
            onChange={e => setItems([{...items[0], text:e.target.value}, ...items.slice(1)])} />
          <p>{lab ? '体验模式 · 仅存于此浏览器。' : '可补充关键词，方便以后联想。保存会同步到云端，不会下载视频。'}</p>
          <button disabled={busy || !text.trim()} onClick={() => void save(null)}
            className="w-full rounded-xl bg-violet-700 p-3 text-white">保存分享内容</button>
          {!lab && url && <button disabled={busy} className="w-full text-violet-700" onClick={() => void save(url)}>
            仅提取网页正文 · {new URL(url).hostname}
          </button>}
        </>}
        <p role="status">{busy ? '正在保存…' : message}</p>
        <button className="w-full" disabled={busy} onClick={close}>{saved ? '完成' : '取消'}</button>
      </section>
    </div>
  );
}
