// Leaves one retained message on a relay, as some other phone would have.
// Usage: node test/publish.js <ws-url> <topic> <payload>
'use strict';
const mqtt = require('mqtt');
const [url, topic, payload] = process.argv.slice(2);
if (!url || !topic || payload === undefined) { console.error('usage: node test/publish.js <ws-url> <topic> <payload>'); process.exit(2); }
const client = mqtt.connect(url, { protocolVersion: 4, clean: true, connectTimeout: 8000, reconnectPeriod: 0 });
client.on('connect', () => client.publish(topic, payload, { qos: 1, retain: true }, err => client.end(false, {}, () => process.exit(err ? 1 : 0))));
client.on('error', () => process.exit(1));
setTimeout(() => process.exit(1), 10000);
