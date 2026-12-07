// A local relay for tests: the same kind of server the public relays are, running on this machine.
//   const relay = await require('./relay.js').start(port)   (port 0 picks a free one)
//   relay.url, relay.port, relay.connects(), relay.drop(part), relay.freeze(part), await relay.stop()
// From a shell: node test/relay.js 9101 9102   (prints "relays ready" and runs until it is stopped)
'use strict';
const http = require('http');
const { WebSocketServer, createWebSocketStream } = require('ws');

async function start(port) {
  const { Aedes } = await import('aedes');
  const broker = await Aedes.createBroker();
  const server = http.createServer();
  const wss = new WebSocketServer({ server });
  const sockets = new Map(); // the stream the broker reads -> the socket under it
  let connects = 0;
  wss.on('connection', (socket, req) => {
    const stream = createWebSocketStream(socket);
    connects++; sockets.set(stream, socket);
    socket.on('close', () => sockets.delete(stream));
    stream.on('error', () => {});
    broker.handle(stream, req);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port || 0, '127.0.0.1', resolve); });
  // The sockets of every client whose id contains `part` (all of them when no part is given).
  const pick = part => Object.keys(broker.clients).filter(id => !part || id.indexOf(part) >= 0).map(id => sockets.get(broker.clients[id].conn)).filter(Boolean);
  return {
    port: server.address().port,
    url: 'ws://127.0.0.1:' + server.address().port,
    connects: () => connects,
    // Cut connections with no goodbye, as a lost signal does. The relay then sends out each one's farewell.
    drop(part) { pick(part).forEach(s => s.terminate()); },
    // Leave connections open but dead: nothing goes in or out any more, and neither end is told.
    freeze(part) { pick(part).forEach(s => { s._socket.pause(); s.send = () => {}; }); },
    stop() {
      return new Promise(resolve => {
        for (const s of sockets.values()) s.terminate();
        wss.close(); broker.close(() => server.close(() => resolve()));
      });
    }
  };
}

module.exports = { start };

if (require.main === module) {
  Promise.all(process.argv.slice(2).map(p => start(+p))).then(list => {
    console.log('relays ready ' + list.map(r => r.port).join(' '));
  }, err => { console.error(String(err)); process.exit(1); });
}
