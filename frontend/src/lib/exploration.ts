import { askReaderQaLocalFirst } from '../api/readerQa';

export function splitDirections(answer: string): string[] {
  const body = answer.split(/\n\s*[*#\s]*来源\s*[：:]/)[0].trim();
  if (!body) throw new Error('没有生成探索方向，请重试');
  const parts = body.split(/(?:^|\n)\s*(?:[-•]|\d+[.、）)]|方向[一二三123][：:])\s*/);
  return (parts.length > 1 ? parts.slice(1) : parts).map(item => item.trim()).filter(Boolean).slice(0, 3);
}

export function articleSample(context: string) {
  const text = context.replace(/\s+/g, ' ').trim();
  if (text.length <= 420) return text;
  const mid = Math.floor(text.length / 2);
  return [text.slice(0, 158), text.slice(mid - 63, mid + 63), text.slice(-126)].join(' … ');
}

export async function explore(docId: string, context: string, question = '') {
  const result = await askReaderQaLocalFirst({
    current_doc_id: docId, current_paragraph_id: 'explore',
    current_paragraph_text: articleSample(context),
    neighbor_paragraphs: [], rag_hits: [],
    question: '基于材料发散出三个值得查证的方向，分别关注隐含前提、反例和跨领域应用。每行用 1. 2. 3. 开头，提出具体问题、简述为什么值得查并给检索词。不虚构出处。' +
      (question ? '重点关注：' + question.slice(0, 130) : ''),
    answer_length: 'detailed',
  });
  return splitDirections(result.answer);
}

// Only an explicit save with the checkbox enabled schedules a request.
let pending: string | null = null;
export function scheduleExploration(docId: string) { pending = docId; }
export function takeExploration(docId: string) {
  if (pending !== docId) return false;
  pending = null;
  return true;
}
