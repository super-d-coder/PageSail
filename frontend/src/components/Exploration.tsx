import { useEffect, useRef, useState } from 'react';
import { explore, takeExploration } from '../lib/exploration';

type Props = {
  docId: string;
  context: string;
  question?: string;
  onSave: (idea: string) => boolean;
};

export function Exploration({ docId, context, question, onSave }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [cards, setCards] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const requested = useRef(false);
  async function run() {
    if (requested.current || !context.trim()) return;
    requested.current = true;
    setCollapsed(false);
    setBusy(true);
    setError('');
    try {
      setCards(await explore(docId, context, question));
    } catch {
      setError('未能生成方向，请检查云端连接。离线测试书架仅支持本地查找。');
    } finally {
      requested.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (question === undefined && context.trim() && takeExploration(docId)) void run();
  }, [docId, context, question]);
  return (
    <section className="my-3 space-y-2 font-sans text-xs leading-5 tracking-normal" onPointerUp={e => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => void run()}
          className="rounded-full bg-violet-100 px-4 py-2 font-semibold text-violet-800">
          {busy ? '正在寻找方向…' : cards.length ? '换一组' : question === undefined ? '探索文章盲点' : '让 AI 发散'}
        </button>
        {cards.length > 0 && <button onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? '展开方向' : '收起方向'}
        </button>}
        <span className="opacity-75">{question === undefined ? '文章摘录' : '选文与问题'}将发送至云端 · AI 推测，未联网查证</span>
      </div>
      {error && <p role="status">{error}</p>}
      {!collapsed && cards.map((idea, i) => (
        <article key={i} className="rounded-2xl border border-violet-400/30 bg-violet-400/5 p-3">
          <p className="whitespace-pre-wrap break-words text-sm leading-6">{idea}</p>
          <div className="mt-2 flex gap-5 font-semibold">
            <button disabled={saved.includes(idea)} onClick={() => {
              if (onSave(idea)) setSaved(previous => [...previous, idea]);
              else setError('保存失败，请检查批注数量及本机空间');
            }}>{saved.includes(idea) ? '已留在原段' : '保留方向'}</button>
            <button onClick={() => setCards(cards.filter((_, index) => index !== i))}>略过</button>
          </div>
        </article>
      ))}
    </section>
  );
}
