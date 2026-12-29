// runs every test that needs no browser, side by side, and FAILS (exit 1) when one of them reports a problem.
// The single tests mostly print what they saw and always exit 0, so what counts as a pass is written down here.
// node test/all.mjs [names...]   (run build.mjs first; `npm test` does both)
import { spawn } from 'child_process';
import os from 'os';
const wins = (t, re) => [...t.matchAll(re)].map(m => +m[1]);
const TESTS = {
  save: { say: '記録', ok: t => /ALL OK/.test(t) && !/SOME FAILED/.test(t) },
  net: { say: '2人プレイの同期', ok: t => /host result true/.test(t) && /mirror state result/.test(t) && /errors 0\b/.test(t) },
  drop: { say: '落ちた素材', ok: t => /DROP OK/.test(t) && !/FAIL/.test(t) },
  freeze: { say: '白い光で仲間が止まる', ok: t => /FREEZE OK/.test(t) && !/FAIL/.test(t) },
  rescue: { say: '人が仲間を助ける', ok: t => /RESCUE OK/.test(t) && !/FAIL/.test(t) },
  menu: { say: 'タイトル画面の軽さ', ok: t => /MENU OK/.test(t) && !/FAIL/.test(t) },
  fx: { say: '粒子の軽さ', ok: t => /FX OK/.test(t) && !/FAIL/.test(t) },
  hits: { say: '攻撃の当たり判定', ok: t => /HITS OK/.test(t) && !/FAIL/.test(t) },
  lasting: { say: '続く技の終わりと友だちの画面', ok: t => /LASTING OK/.test(t) && !/FAIL/.test(t) },
  dom: { say: '1人で一通り遊ぶ', retry: 1, ok: t => /result visible true/.test(t) && /errors 0 \[\]/.test(t) },
  dom2: { say: '2人で一通り遊ぶ', retry: 1, ok: t => /guest result true/.test(t) && /clear marks true/.test(t) && /rematch: guest mode mirror/.test(t) && /errors host \[\] guest \[\]/.test(t) },
  dom3: { say: '2人で遊ぶ（公開用のページ）', retry: 1, ok: t => /guest result true/.test(t) && /rematch: guest mode mirror/.test(t) && /errors host \[\] guest \[\]/.test(t) },
  friends: { say: 'フレンド', retry: 1, ok: t => /closed game offline: offline/.test(t) && /errors A \[\] B \[\]/.test(t) },
  models: { say: 'キャラの形', ok: t => /nan 0/.test(t) && !/nan [1-9]/.test(t) },
  stamina: { say: 'スタミナ', ok: t => /"tired":true/.test(t) && /"afterRevive":\[100,false\]/.test(t) && /"diagEqual":true/.test(t) && /"smallInputRuns":false/.test(t) },
  gauge: { say: '必殺技のたまる速さ', ok: t => /fills\/hero\/min/.test(t) },
  sim: { say: '8人それぞれで1戦', ok: t => (t.match(/│ true +│/g) || []).length >= 14 && !/timeout/.test(t) }, // 16 fights
  mission: { say: 'ミッション', ok: t => { const w = wins(t, /wins (\d+)\/3/g); return w.length === 3 && w.every(n => n >= 1) && !/ERR /.test(t); } },
  boss3: { say: 'ボス5体', ok: t => { const w = wins(t, /wins (\d+)\/3/g); return w.length === 5 && w.every(n => n >= 2) && !/ERR /.test(t); } },
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TESTS), LIMIT = 240000;
const once = n => new Promise(res => {
  const p = spawn(process.execPath, [`test/${n}.mjs`]); let out = '', late = false;
  const t = setTimeout(() => { late = true; p.kill('SIGKILL'); }, LIMIT);
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => { clearTimeout(t); let ok = false; try { ok = code === 0 && TESTS[n].ok(out); } catch (e) {} res({ ok, out: late ? out + '\n(時間切れ)' : out }); });
});
const quiet = t => t.split('\n').filter(l => !/^Not implemented: HTMLCanvas/.test(l)).join('\n');
const failed = [], queue = names.slice(), started = Date.now();
async function worker() {
  for (let n; (n = queue.shift());) {
    if (!TESTS[n]) { console.log('そのテストはありません: ' + n); failed.push(n); continue; }
    const t0 = Date.now(); let r = await once(n), again = '';
    for (let k = TESTS[n].retry || 0; !r.ok && k > 0; k--) { r = await once(n); again = '（2回目）'; } // these follow the clock and stumble now and then on a busy machine
    console.log(`${r.ok ? 'ok  ' : 'NG  '} ${n}: ${TESTS[n].say}${again} ${Math.round((Date.now() - t0) / 1000)}秒`);
    if (!r.ok) { failed.push(n); console.log(quiet(r.out).slice(-4000)); }
    else if (['mission', 'boss3', 'gauge'].includes(n)) console.log(quiet(r.out).trim());
  }
}
await Promise.all(Array.from({ length: Math.max(2, Math.min(4, os.cpus().length)) }, worker));
console.log(failed.length ? `だめだったテスト: ${failed.join(', ')}` : `全部通りました（${names.length}個、${Math.round((Date.now() - started) / 1000)}秒）`);
process.exit(failed.length ? 1 : 0);
