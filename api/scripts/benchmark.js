import { performance } from 'node:perf_hooks';
import { parsePcap } from '../src/pcap.js';
import { buildDemoPcap } from '../src/sample.js';

const packets = Math.max(1000, Number(process.env.BENCH_PACKETS || 20000));
const rounds = Math.max(1, Number(process.env.BENCH_ROUNDS || 3));
const portCount = Math.max(1, Number(process.env.BENCH_FLOWS || packets));
const hosts = Array.from({ length: packets }, (_, index) => {
  const catalog = [
    'youtube.com',
    'netflix.com',
    'tiktok.com',
    'github.com',
    'spotify.com',
    'discord.com',
    'wikipedia.org',
    'example.com'
  ];
  return catalog[index % catalog.length];
});

const capture = buildDemoPcap(hosts, { portCount });
const rules = { blockedApps: ['TikTok'], blockedDomains: ['example.com'], blockedIps: [] };
const latencies = [];
let parsed;

for (let round = 0; round < rounds; round += 1) {
  const started = performance.now();
  parsed = parsePcap(capture, { filename: 'benchmark.pcap', rules });
  latencies.push(performance.now() - started);
}

const best = Math.min(...latencies);
const totalPackets = parsed.packetCount * rounds;
const totalBytes = capture.length * rounds;

console.log(
  JSON.stringify(
    {
      packetsPerCapture: parsed.packetCount,
      captureBytes: capture.length,
      captureMb: Number((capture.length / 1024 / 1024).toFixed(2)),
      uniqueFlowsRequested: portCount,
      rounds,
      flows: parsed.flowCount,
      apps: parsed.appCount,
      latencyMs: {
        best: Number(best.toFixed(2)),
        mean: Number((latencies.reduce((sum, value) => sum + value, 0) / latencies.length).toFixed(2))
      },
      throughput: {
        packetsPerSecond: Math.round((parsed.packetCount / best) * 1000),
        megabytesPerSecond: Number(((capture.length / 1024 / 1024 / best) * 1000).toFixed(2))
      },
      totals: {
        packets: totalPackets,
        bytes: totalBytes
      },
      heapUsedMb: Number((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1))
    },
    null,
    2
  )
);

if (parsed.packetCount !== packets + 3) {
  console.error(`Expected ${packets + 3} packets, parsed ${parsed.packetCount}`);
  process.exitCode = 1;
} else {
  console.log('Parser benchmark invariants passed.');
}
