import type { Connection } from '../offline/connections';
import { useEffect, useRef, useState } from 'react';
import { explore, takeExploration } from '../lib/exploration';

export type ConnectionProps = {
  nearby: ((text: string) => Connection[]) | null;
  onConnect: (question: string, hit: Connection) => boolean;
};

type Props = ConnectionProps & {
  docId: string;
  context: string;
  question?: string;
  onSave: (idea: string) => boolean;
};

export function Exploration({ docId, context, question, onSave, nearby, onConnect }: Props) {
  const lab = import.meta.env.VITE_READER_LAB === 'true';
  const [collapsed, setCollapsed] = useState(false);
  const [cards, setCards] = useState<{ idea: string; hit?: Connection }[]>([]);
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
      if (lab) {
        const hints = nearby?.(question || context) || [];
        const unique = hints.filter((hit, index) => hints.findIndex(h => h.docId === hit.docId) === index);
        if (!unique.length) throw new Error();
        setCards(unique.slice(0, 3).map(hit => ({ hit, idea: hit.via
          ? '从「' + hit.reason + '」出发，换一个语境还能用这个表达吗？'
          : '对照《' + hit.title + '》，原文省略了什么条件？（' + hit.reason + '）' })));
      } else {
        const ideas = await explore(docId, context, question);
        setCards(ideas.map(idea => ({ idea, hit: nearby?.(idea)[0] })));
      }
    } catch {
      setError(lab ? '暂时没有足够的本地线索，试试选取另一段。' : '未能生成方向，请检查云端连接后重试。');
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
          {busy ? '正在寻找方向…' : lab ? '找可对照的资料' : cards.length ? '换一组' : question === undefined ? '探索文章盲点' : '让 AI 发散'}
        </button>
        {cards.length > 0 && <button onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? '展开方向' : '收起方向'}
        </button>}
        {lab ? <span className="opacity-75">本地对照练习 · 不调用 AI</span> :
        <span className="opacity-75">{question === undefined ? '文章摘录' : '选文与问题'}将发送至云端 · AI 推测，未联网查证</span>}
      </div>
      {error && <p role="status">{error}</p>}
      {!collapsed && cards.map(({ idea, hit }, i) => (
        <article key={i} className="rounded-2xl border border-violet-400/30 bg-violet-400/5 p-3">
          <p className="whitespace-pre-wrap break-words text-sm leading-6">{idea}</p>
          {hit && <div className="my-3 rounded-xl border border-teal-500/25 p-3">
            <b>本机原文 · {hit.title}</b>
            <p className="my-1">{hit.excerpt}</p>
            <button className="font-semibold underline" disabled={saved.includes(idea)}
              onClick={() => {
                if (onConnect(idea, hit)) setSaved(prev => [...prev, idea]);
                else setError('保存失败，请检查本机空间');
              }}>{saved.includes(idea) ? '已保留' : '把问题和原文连起来'}</button>
          </div>}
          {!hit && <p className="mt-2 opacity-70">本机暂未找到可对照的原文</p>}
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
