// 지어낸 집: 앱의 세션 파일, 살아 있는 프로세스 파일, 대화 기록을 임시 폴더에 만든다. 진짜 기록은 쓰지 않는다
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createReader } from '../sessions.mjs';

let clock = 0;
const stamp = (at) => new Date(at ?? 1_800_000_000_000 + ++clock * 1000).toISOString();

export async function fakeHome() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ao-ai-office-'));
  const appDir = path.join(dir, 'app'), claudeDir = path.join(dir, 'claude');
  const sessions = path.join(appDir, 'claude-code-sessions', 'a', 'b');
  const talks = path.join(claudeDir, 'projects', '-x-work');
  await Promise.all([sessions, talks, path.join(claudeDir, 'sessions')].map((d) => fs.mkdir(d, { recursive: true })));
  const processes = [{ pid: 1, ppid: 0, command: '/Applications/Claude.app/Contents/MacOS/Claude' }];
  const file = (id) => path.join(sessions, `${id}.json`);
  const talk = (cli) => path.join(talks, `${cli}.jsonl`);
  let tick = 0;
  /** 고친 때가 겹치지 않게 1초씩 밀어 적는다 */
  const write = async (f, text) => { await fs.writeFile(f, text); const t = new Date(1_700_000_000_000 + ++tick * 1000); await fs.utimes(f, t, t); };
  return {
    dir, appDir, claudeDir, processes, file, talk, write,
    async session(id, extra = {}) {
      const { drop = [], ...rest } = extra;
      const d = { recordKind: 'session', sessionId: id, cliSessionId: `cli-${id}`, title: '지어낸 세션', cwd: '/x/work', model: 'claude-opus-5-6', effort: 'high', isArchived: false, createdAt: 1000, lastActivityAt: 2000, ...rest };
      for (const k of drop) delete d[k];
      await write(file(id), JSON.stringify(d));
    },
    async live(pid, hostSessionId, extra = {}) {
      processes.push({ pid, ppid: 1, command: '/x/claude.app/Contents/MacOS/claude --args-from-env' });
      await fs.writeFile(path.join(claudeDir, 'sessions', `${pid}.json`), JSON.stringify({ pid, hostSessionId, status: 'idle', kind: 'interactive', ...extra }));
    },
    async dead(pid, hostSessionId, extra = {}) {
      await fs.writeFile(path.join(claudeDir, 'sessions', `${pid}.json`), JSON.stringify({ pid, hostSessionId, status: 'busy', ...extra }));
    },
    /** 하위 에이전트 하나. at은 시작했거나 다시 깨어난 때, wrote는 기록을 마지막으로 적은 때다. 앱처럼 파일을 통째로 바꿔 끼운다 */
    async helper(cli, id, { finished = false, at = Date.now(), wrote = at } = {}) {
      const to = path.join(talks, cli, 'subagents'), put = async (f, body, ms) => { await fs.writeFile(`${f}.tmp`, body); await fs.utimes(`${f}.tmp`, new Date(ms), new Date(ms)); await fs.rename(`${f}.tmp`, f); };
      await fs.mkdir(to, { recursive: true }); await fs.appendFile(talk(cli), '');
      await put(path.join(to, `agent-${id}.jsonl`), '{}\n', wrote);
      await put(path.join(to, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', requestShape: 'background', ...(finished && { finished }) }), at);
    },
    append: (cli, text) => fs.appendFile(talk(cli), text),
    say: (cli, ...records) => fs.appendFile(talk(cli), records.map((r) => JSON.stringify(r) + '\n').join('')),
    reader: (more = {}) => createReader({ appDir, claudeDir, ps: async () => processes, ...more }),
    cleanup: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

export const tool = (name, input, extra = {}) => ({ type: 'assistant', isSidechain: false, timestamp: stamp(extra.at), message: { role: 'assistant', content: [{ type: 'tool_use', id: extra.id ?? `t${clock}`, name, input }] }, ...extra.record });
export const plan = (input, extra) => tool('mcp__ccd_turn__update_plan', input, extra);
export const wrap = (input, extra) => tool('mcp__ccd_turn__wrap_up', input, extra);
export const text = (t, at) => ({ type: 'assistant', isSidechain: false, timestamp: stamp(at), message: { role: 'assistant', content: [{ type: 'text', text: t }] } });
export const human = (t, at) => ({ type: 'user', isSidechain: false, timestamp: stamp(at), origin: { kind: 'human' }, message: { role: 'user', content: t } });
/** 사람이 아닌 것이 시작한 차례: 다른 세션의 메시지(peer), 뒤에서 돌던 명령이 끝났다는 알림(task-notification) */
export const woken = (kind, at) => ({ type: 'user', isSidechain: false, timestamp: stamp(at), origin: { kind }, ...(kind === 'peer' && { isMeta: true }), message: { role: 'user', content: '알림' } });
export const result = (id, body = '됨') => ({ type: 'user', isSidechain: false, timestamp: stamp(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: body }] } });
export const broken = (error, more = {}) => ({ type: 'assistant', isSidechain: false, timestamp: stamp(), isApiErrorMessage: true, error, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'API Error' }] }, ...more });
export const steps = (...list) => list.map(([content, status]) => ({ content, status }));
