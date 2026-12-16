import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { createDocument, importLinkDocument } from '../api/documents';
import { deriveTextDocumentTitle } from '../lib/document-category';
import { sharedUrl } from '../lib/sharedUrl';
import { enqueuePendingLinkImport, enqueuePendingTextDraft } from '../offline/uploadQueue';
import { queuePendingVectorSync } from '../offline/pendingVectorSync';
import { useAppStore } from '../store/useAppStore';

type Share = { title?: string; text: string };
const receiver = registerPlugin<{
  addListener(name: 'share', handle: (share: Share) => void): Promise<PluginListenerHandle>;
}>('PageSailShare');

export function ShareInbox() {
  const lab = import.meta.env.VITE_READER_LAB === 'true';
  const [items, setItems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (lab) {
      const simulate = async () => {
        const { shareExample } = await import('../lib/labShares');
        setItems(previous => [...previous, shareExample]);
      };
      window.addEventListener('pagesail:share-example', simulate);
      return () => window.removeEventListener('pagesail:share-example', simulate);
    }
    if (Capacitor.getPlatform() !== 'android') return;
    const listener = receiver.addListener('share', ({ text, title }) => {
      if (!text.trim()) return;
      const draft = title && !text.includes(title) ? title + '\n\n' + text : text;
      setItems(previous => [...previous, draft]);
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, []);
  if (!items.length) return null;
  const text = items[0];
  const url = sharedUrl(text);
  const close = () => {
    setItems(previous => previous.slice(1));
    setMessage('');
    setSaved(false);
  };
  async function save(link: string | null) {
    if (busy || !text.trim()) return;
    setBusy(true);
    const draft = { title: deriveTextDocumentTitle(text), raw_content: text.trim() };
    try {
      if (lab) {
        (await import('../lib/labShares')).saveLabShare(draft);
        await useAppStore.getState().fetchDocuments({ silent: true });
        setMessage('已存入当前浏览器。去读价格案例，试试查找「补一行日志」。');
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
        {!saved && <>
          <textarea className="h-32 w-full rounded-xl bg-slate-50 p-3" value={text} disabled={busy}
            onChange={e => setItems([e.target.value, ...items.slice(1)])} />
          <p>{lab ? '模拟安卓分享 · 示例链接，仅存于此浏览器。' : '可补充关键词，方便以后联想。保存会同步到云端，不会下载视频。'}</p>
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
