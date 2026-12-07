// Checks for the link between two phones, against two relays running on this machine. Run: node test/net.test.js
'use strict';
const path = require('path');
const mqtt = require('mqtt');
const R = require(path.join(__dirname, '..', 'src', 'record.js'));
const Net = require(path.join(__dirname, '..', 'src', 'net.js'));
const relay = require('./relay.js');

let passed = 0, failed = 0, finished = false;
function ok(cond, name) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(20); } return !!fn(); }

const CODE = 'K7M2QX', PA = 'AAAAAAAA0001', PB = 'BBBBBBBB0002', PC = 'CCCCCCCC0003', PD = 'DDDDDDDD0004';
const TOPIC = 'creaturechess/1/' + CODE + '/rec', HERE = 'creaturechess/1/' + CODE + '/here/';
// A phone as the game uses the link: it keeps one record, takes a better one when handed it, and sends
// its record on whenever it changes. Short timings so the test is quick; the app uses the defaults.
function phone(relays, pid, stubborn) {
  const p = { pid, rec: null, got: [], here: [[]], status: [] };
  p.net = Net.create({ mqtt, relays, heartbeatMs: 250, awayMs: 900, settleMs: 80, retryMs: 150, probeMs: 300 });
  p.send = rec => { p.rec = rec; p.net.send(rec); };
  p.take = o => {
    p.got.push(o);
    if (stubborn) return;                       // a phone that never gives way, to test that the line still settles
    const m = R.merge(p.rec, o);
    if (m && !R.same(m, p.rec)) p.send(m);
  };
  p.join = code => p.net.join(code || CODE, pid, { onRecord: p.take, onHere: l => p.here.push(l.slice()), onStatus: s => p.status.push(s) });
  p.has = rec => p.got.some(o => R.same(o, rec));
  p.sees = who => p.here[p.here.length - 1].indexOf(who) >= 0;
  p.up = () => (p.status.length ? p.status[p.status.length - 1].up : 0);
  return p;
}
const rec1 = R.create(CODE, PA);
const rec2 = R.claim(rec1, PB);
const rec3 = R.setHosts(rec2, 0, { 12: 'CR' });
const rec4 = R.setReady(rec3, 0, true);
const rec5 = R.setReady(rec4, 1, true);

(async () => {
  let r1 = await relay.start(0), r2 = await relay.start(0);
  const urls = [r1.url, r2.url];
  const A = phone(urls, PA), B = phone(urls, PB);
  A.join(); B.join();
  ok(await until(() => A.up() === 2 && B.up() === 2, 4000), 'both phones reach both relays');
  ok(A.status[A.status.length - 1].total === 2, 'status counts the relays it was given');

  // ---- records ----
  A.send(rec1);
  ok(await until(() => B.has(rec1), 3000), 'a record sent by one phone reaches the other');
  await sleep(250);
  ok(A.got.length === 0, 'a phone is not handed its own record back');
  ok(B.got.length === 1, 'a record is handed over once even though both relays deliver it');
  const C = phone(urls, PC, true); C.join();   // one that only listens, as a watching phone does
  ok(await until(() => C.has(rec1), 3000), 'late joiner gets the retained record');
  await sleep(250);
  ok(C.got.length === 1, 'the same kept record coming from two relays is handed over once');

  // ---- presence ----
  ok(await until(() => A.sees(PB) && B.sees(PA) && A.sees(PC), 2500), 'friend presence goes true on join');
  C.net.leave();
  ok(await until(() => !A.sees(PC) && !B.sees(PC), 1500), 'presence goes false after leave, at once');
  ok(A.sees(PB), 'and only for the one who left');
  const mark = A.here.length;
  r1.drop(PB.slice(0, 12)); r2.drop(PB.slice(0, 12));
  ok(await until(() => A.here.slice(mark).some(l => l.indexOf(PB) < 0), 1500), 'presence: a phone that drops off with no goodbye is noticed');
  ok(await until(() => A.sees(PB), 3000), 'presence: and seen again when it reconnects by itself');
  const quiet = mqtt.connect(r1.url, { reconnectPeriod: 0 });
  await new Promise(res => quiet.on('connect', res));
  quiet.publish(HERE + PD, 'here');
  ok(await until(() => A.sees(PD), 1500), 'presence: anyone heard on the game\'s line counts as here');
  ok(await until(() => !A.sees(PD), 2500), 'presence: silence for long enough counts as gone');

  // ---- garbage ----
  const before = A.got.length;
  quiet.publish(TOPIC, 'not json', { retain: true });
  quiet.publish(TOPIC, '{"big":"' + 'x'.repeat(200 * 1024) + '"}');
  quiet.publish(TOPIC, '[1,2,3]');
  quiet.publish(TOPIC, 'null');
  quiet.publish(HERE + 'not a player id!', 'here');
  quiet.publish(HERE + 'X'.repeat(200), 'here');
  quiet.publish(TOPIC, '{"hello":1}');
  ok(await until(() => A.got.length > before, 2000), 'garbage: a JSON object that is not a record is handed over for the game to judge');
  await sleep(300);
  ok(A.got.length === before + 1 && A.got[before].hello === 1, 'garbage is ignored: not JSON, 200 KB, a list and null never arrive');
  ok(R.same(R.merge(rec1, A.got[before]), rec1), 'garbage: the record keeps its own copy when handed the stray object');
  ok(A.here[A.here.length - 1].every(id => /^[A-Za-z0-9]{8,32}$/.test(id)), 'garbage: a made-up name on the presence line is not a player');
  // the junk was left as the relay's kept message; the phone that knows better puts the real record back
  const D = phone([r1.url], PD); D.join();
  ok(await until(() => D.has(rec1), 3000), 'garbage: a kept message that is junk gets replaced by the real record');
  D.net.leave(); quiet.end(true);

  // ---- a record sent before any connection is up (a game is created the moment the screen opens) ----
  const L = phone(urls, 'LLLLLLLL0008'), early = R.create('QQQQQQ', 'LLLLLLLL0008');
  L.join('QQQQQQ'); L.send(early);
  await sleep(700); L.net.leave(); await sleep(200);
  const later = mqtt.connect(r2.url, { reconnectPeriod: 0 }); let kept = null;
  await new Promise(res => later.on('connect', res));
  later.on('message', (t, m) => { kept = m.toString(); }); later.subscribe('creaturechess/1/QQQQQQ/rec');
  ok(await until(() => kept === JSON.stringify(early), 2000), 'a record sent before the connection is up is on the relay once it is, with nobody else around');
  later.end(true);

  // ---- one relay down ----
  const port1 = r1.port, port2 = r2.port;
  await r2.stop();
  ok(await until(() => A.up() === 1 && B.up() === 1, 3000), 'status shows one relay of two');
  A.send(rec2);
  ok(await until(() => B.has(rec2), 3000), 'works with one of two relays down');

  // ---- both relays restart, forgetting everything ----
  await r1.stop();
  ok(await until(() => A.up() === 0 && B.up() === 0, 3000), 'status shows no relay');
  A.send(rec3);                  // sent with no connection at all: remembered
  await sleep(200);
  r1 = await relay.start(port1); r2 = await relay.start(port2);
  ok(await until(() => A.up() === 2 && B.up() === 2, 5000), 'relay restarts: both phones reconnect');
  ok(await until(() => B.has(rec3), 3000), 'relay restarts: and the newest record arrives');
  const E2 = phone([r2.url], PD); E2.join();
  ok(await until(() => E2.has(rec3), 3000), 'relay restarts: the record is kept on the relay again for whoever comes later');
  E2.net.leave();

  // ---- a connection that is open but dead (a phone back from the background) ----
  const seen = r1.connects() + r2.connects();
  r1.freeze(PA.slice(0, 12)); r2.freeze(PA.slice(0, 12));
  B.send(rec4);
  await sleep(400);
  ok(!A.has(rec4), '(the frozen phone hears nothing, as intended by the test)');
  A.net.wake();
  ok(await until(() => A.has(rec4), 4000), 'wake: a phone with dead connections reconnects and catches up without being asked twice');
  ok(r1.connects() + r2.connects() === seen + 2, 'wake: it did so on one fresh connection to each relay (' + (r1.connects() + r2.connects() - seen) + ')');
  const steady = r1.connects() + r2.connects();
  B.net.wake(); await sleep(700);
  ok(r1.connects() + r2.connects() === steady, 'wake: healthy connections are left alone');

  // ---- waking a phone whose connections are not up yet (the app has only just opened) ----
  const opened = r1.connects() + r2.connects();
  const W = phone(urls, 'WWWWWWWW0009'); W.join('WAKEWK'); W.net.wake();
  await sleep(40); W.net.wake();
  ok(await until(() => W.up() === 2, 3000), 'wake while still connecting: the phone gets connected');
  await sleep(1500);
  ok(r1.connects() + r2.connects() === opened + 2 && W.up() === 2 && W.status.length <= 3,
    'wake while still connecting opens no extra connections and the link stays steady (opened ' + (r1.connects() + r2.connects() - opened) + ', status changes ' + W.status.length + ')');
  W.net.leave();

  // ---- phones that share no relay still reach each other through one that sees both ----
  const X = phone([r1.url], PC), Z = phone([r2.url], PD);
  X.join('ZZZZZZ'); Z.join('ZZZZZZ');
  const Y = phone(urls, 'YYYYYYYY0005'); Y.join('ZZZZZZ');
  const other = R.create('ZZZZZZ', PC);
  await sleep(500);
  X.send(other);
  ok(await until(() => Z.has(other), 3000), 'a record crosses from one relay to another through a phone on both');
  const spy = mqtt.connect(r1.url, { reconnectPeriod: 0 }), spy2 = mqtt.connect(r2.url, { reconnectPeriod: 0 });
  let chatter = 0;
  for (const s of [spy, spy2]) { await new Promise(res => s.on('connect', res)); s.subscribe('creaturechess/1/ZZZZZZ/rec'); s.on('message', () => chatter++); }
  await sleep(300); chatter = 0; await sleep(900);
  ok(chatter === 0, 'and then the line goes quiet: no record is sent round and round (heard ' + chatter + ')');
  // two phones that each insist on their own record must not shout at each other for ever
  const S1 = phone(urls, 'SSSSSSSS0006', true), S2 = phone(urls, 'TTTTTTTT0007', true);
  S1.join('ZZZZZZ'); S2.join('ZZZZZZ');
  await sleep(400);
  S1.send(R.setHosts(R.claim(other, 'SSSSSSSS0006'), 0, { 12: 'CR' })); S2.send(R.setHosts(R.claim(other, 'TTTTTTTT0007'), 0, { 12: 'PA' }));
  await sleep(1200); chatter = 0; await sleep(900);
  ok(chatter === 0, 'two phones that will not give way still fall silent (heard ' + chatter + ')');
  S1.net.leave(); S2.net.leave();
  spy.end(true); spy2.end(true);

  // ---- leaving ----
  const last = B.got.length;
  B.net.leave();
  A.send(rec5); await sleep(400);
  ok(B.got.length === last, 'leave: nothing more is handed over after leaving');
  B.send(rec5); B.net.wake(); B.net.leave();
  ok(true, 'leave: send, wake and leave after leaving do nothing and do not throw');
  // leaving on a dead connection that still owes an answer must not wait for it
  const G = phone(urls, 'GGGGGGGG0010'); G.join('GHSTGM');
  await until(() => G.up() === 2, 3000);
  r1.freeze('GGGGGGGG0010'.slice(0, 12)); r2.freeze('GGGGGGGG0010'.slice(0, 12));
  G.send(R.create('GHSTGM', 'GGGGGGGG0010')); await sleep(150);
  G.net.leave();
  for (const p of [A, X, Y, Z]) p.net.leave();
  await sleep(300);
  await r1.stop(); await r2.stop();
  finished = true;
})().catch(e => { failed++; console.log('FAIL: the test itself broke: ' + (e && e.stack || e)); finished = true; });

// The test must end by itself: anything still ticking after leave() would keep it alive.
const watchdog = setInterval(() => {
  if (!finished) return;
  clearInterval(watchdog);
  setTimeout(() => { console.log('FAIL: leave stops all timers (something was still running 4 s after everything was closed)'); console.log('\n' + passed + ' passed, ' + (failed + 1) + ' failed'); process.exit(1); }, 4000).unref();
}, 100);
process.on('exit', code => {
  if (code === 0 || code === undefined) { passed++; console.log('\n' + passed + ' passed, ' + failed + ' failed'); process.exitCode = failed ? 1 : 0; }
});
