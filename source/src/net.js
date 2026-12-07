/* The link between two phones. Each phone connects to several public message relays at once and uses
   whichever answer. A game's record is sent whole and left on each relay as its kept message, so a phone
   that arrives or comes back later is handed the latest copy at once. Nothing here knows the rules:
   what arrives is handed to the game, which decides what a received copy is worth (Record.merge).

     var net = Net.create({ mqtt, relays, prefix?, heartbeatMs?, awayMs?, settleMs?, retryMs?, probeMs? })
     net.join(code, playerId, { onRecord(object), onHere([playerId, ...]), onStatus({ up, total }) })
     net.send(record)   call it whenever this phone's record changes, including when it takes a received one
     net.wake()         call it when the app comes back to the front
     net.leave()

   This is the only file that speaks to the relays; swapping them for something else means replacing it. */
(function (root) {
  'use strict';
  var PID_RE = /^[A-Za-z0-9]{8,32}$/;
  var MAX_BYTES = 65536;   // a record of 600 moves is about 12,000; anything far beyond is not ours
  var MAX_HEARD = 24;      // how many others we keep track of on one game's line

  function create(opt) {
    var lib = opt.mqtt, relays = opt.relays || [];
    var prefix = opt.prefix || 'creaturechess/1/';
    var heartbeatMs = opt.heartbeatMs || 15000, awayMs = opt.awayMs || 40000;
    var settleMs = opt.settleMs === undefined ? 700 : opt.settleMs, retryMs = opt.retryMs || 3000, probeMs = opt.probeMs || 2500;
    var room = null;       // the game we are joined to; every callback checks it is still the same one

    function tellStatus(r) {
      var up = 0;
      r.links.forEach(function (l) { if (l.up) up++; });
      if (up === r.upCount) return;
      r.upCount = up;
      if (r.on.onStatus) r.on.onStatus({ up: up, total: r.links.length });
    }
    // Who else is on the line: anyone heard through any relay recently enough.
    function tellHere(r) {
      var now = Date.now(), list = [], who, i, alive;
      for (who in r.heard) {
        alive = false;
        for (i in r.heard[who]) { if (now - r.heard[who][i] <= awayMs) alive = true; else delete r.heard[who][i]; }
        if (alive) list.push(who); else delete r.heard[who];
      }
      list.sort();
      if (list.join(' ') === r.hereKey) return;
      r.hereKey = list.join(' ');
      if (r.on.onHere) r.on.onHere(list);
    }
    function say(r, word, only) {
      r.links.forEach(function (l) { if (l.up && (!only || only === l)) { try { l.client.publish(r.hereTopic + r.pid, word); } catch (e) {} } });
    }
    // Put our record on one relay, unless that relay is known to hold it already.
    function push(r, link) {
      clearTimeout(link.heal); link.heal = null;
      if (room !== r || !r.sent || !link.up || link.seen === r.sent) return;
      try { link.client.publish(r.recTopic, r.sent, { qos: 1, retain: true }); link.seen = r.sent; } catch (e) {}
    }
    function pushSoon(r, link) { if (!link.heal) link.heal = setTimeout(function () { push(r, link); }, settleMs); }

    function hear(r, link, index, topic, payload) {
      var text;
      if (topic === r.recTopic) {
        text = payload && payload.length <= MAX_BYTES ? payload.toString() : '';
        link.seen = text;
        if (text === r.sent) return;                       // our own, come back round
        if (text && text !== r.given) {
          var obj = null;
          try { obj = JSON.parse(text); } catch (e) {}
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            r.given = text;
            if (r.on.onRecord) r.on.onRecord(obj);         // the game may call send() right here if it takes this one
            if (room !== r) return;
          }
        }
        // The relay now holds something that is not our record. If ours is still different, put it back,
        // but only once for each thing we find there: two phones that disagree must not shout for ever.
        if (r.sent && link.seen !== r.sent && !link.over[text] && link.overCount < 8) {
          link.over[text] = true; link.overCount++;
          pushSoon(r, link);
        }
        return;
      }
      if (topic.indexOf(r.hereTopic) !== 0 || !payload || payload.length > 8) return;
      var who = topic.slice(r.hereTopic.length), word = payload.toString();
      if (who === r.pid || !PID_RE.test(who)) return;
      if (word === 'gone') { if (r.heard[who]) delete r.heard[who][index]; }
      else if (word === 'hi' || word === 'here') {
        if (!r.heard[who]) { if (Object.keys(r.heard).length >= MAX_HEARD) return; r.heard[who] = {}; }
        r.heard[who][index] = Date.now();
        if (word === 'hi') { say(r, 'here', link); if (r.sent && link.seen !== r.sent) pushSoon(r, link); } // greet a newcomer, and make sure the record is there for it
      } else return;
      tellHere(r);
    }

    function open(r, url, index) {
      var link = { client: null, up: false, seen: null, over: {}, overCount: 0, heal: null, probe: null };
      try {
        link.client = lib.connect(url, {
          clientId: 'cc' + r.pid.slice(0, 12) + Math.random().toString(36).slice(2, 10),
          protocolVersion: 4, clean: true, keepalive: 30, connectTimeout: 10000, reconnectPeriod: retryMs,
          resubscribe: false, queueQoSZero: false,
          will: { topic: r.hereTopic + r.pid, payload: 'gone', qos: 0, retain: false }
        });
      } catch (e) { return link; }
      link.client.on('connect', function () {
        if (room !== r) return;
        link.up = true; link.seen = null; link.over = {}; link.overCount = 0;
        try {
          link.client.subscribe([r.recTopic, r.hereTopic + '+'], { qos: 1 });
          link.client.publish(r.hereTopic + r.pid, 'hi');
        } catch (e) {}
        // Give the relay a moment to hand over what it holds before deciding whether it needs our copy.
        clearTimeout(link.heal); link.heal = setTimeout(function () { push(r, link); }, settleMs);
        tellStatus(r);
      });
      link.client.on('close', function () {
        if (room !== r) return;
        link.up = false; clearTimeout(link.heal); link.heal = null;
        tellStatus(r);
      });
      link.client.on('error', function () {});   // a relay that cannot be reached is ordinary; 'close' follows and it is tried again
      link.client.on('message', function (topic, payload) { if (room === r) hear(r, link, index, topic, payload); });
      return link;
    }

    function join(code, pid, on) {
      leave();
      var r = room = {
        pid: pid, on: on || {}, recTopic: prefix + code + '/rec', hereTopic: prefix + code + '/here/',
        links: [], sent: null, given: null, heard: {}, hereKey: '', upCount: -1, beat: null, sweep: null
      };
      relays.forEach(function (url, i) { r.links.push(open(r, url, i)); });
      r.beat = setInterval(function () { say(r, 'here'); }, heartbeatMs);
      r.sweep = setInterval(function () { tellHere(r); }, Math.max(200, Math.floor(awayMs / 4)));
      tellStatus(r);
    }

    function send(rec) {
      var r = room;
      if (!r) return;
      var text = JSON.stringify(rec);
      if (text !== r.sent) r.links.forEach(function (l) { l.over = {}; l.overCount = 0; });
      r.sent = text;
      r.links.forEach(function (l) { push(r, l); });
    }

    // Back from the background: a connection can look open and be dead. Ask each one for a sign of life
    // and replace the ones that give none; try the ones that are down straight away.
    function wake() {
      var r = room;
      if (!r) return;
      r.links.forEach(function (link) {
        if (!link.client) return;
        if (!link.up) { try { link.client.reconnect(); } catch (e) {} return; }
        if (link.probe) return;
        var alive = false;
        try { link.client.publish(r.hereTopic + r.pid, 'hi', { qos: 1 }, function (err) { if (!err) alive = true; }); } catch (e) {}
        link.probe = setTimeout(function () {
          link.probe = null;
          if (room !== r || alive) return;
          try { link.client.end(true, {}, function () { if (room === r) link.client.reconnect(); }); } catch (e) {}
        }, probeMs);
      });
    }

    function leave() {
      var r = room;
      if (!r) return;
      room = null;
      clearInterval(r.beat); clearInterval(r.sweep);
      r.links.forEach(function (link) {
        clearTimeout(link.heal); clearTimeout(link.probe);
        if (!link.client) return;
        var c = link.client;
        if (!link.up) { try { c.end(true); } catch (e) {} return; }
        try { c.publish(r.hereTopic + r.pid, 'gone'); } catch (e) {}
        // Close politely so the goodbye gets out, but do not wait on a connection that never answers.
        var hard = setTimeout(function () { try { c.end(true); } catch (e) {} }, 1500);
        if (hard.unref) hard.unref();
        try { c.end(false, {}, function () { clearTimeout(hard); }); } catch (e) { clearTimeout(hard); }
      });
    }

    return { join: join, send: send, wake: wake, leave: leave };
  }

  var Net = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = Net;
  root.Net = Net;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
