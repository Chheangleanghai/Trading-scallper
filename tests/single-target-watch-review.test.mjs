import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';
import { expect, it } from 'vitest';

const experiments = new URL('../pine/experiments/', import.meta.url);
const read = (name) => readFileSync(new URL(name, experiments), 'utf8');
const baseline = read('indicator_single_target_forexcom_ohlc_review.pine');
const review = read('indicator_single_target_forexcom_watch_review.pine');

function sourceBlock(source, start, end) {
  const first = source.indexOf(start);
  const following = source.indexOf(end, first + start.length);
  expect(first).toBeGreaterThan(-1);
  expect(following).toBeGreaterThan(first);
  return source.slice(first, following);
}

const panelUpdates = '\nif barstate.islast or barstate.islastconfirmedhistory';
const watch = sourceBlock(review, 'singleWatchBlock(', panelUpdates);

it('keeps the OHLC Indicator engine, chart drawing and alert fields apart from the new review caption', () => {
  const previousWatch = sourceBlock(baseline, 'singleWatchSetup(', panelUpdates);
  expect(review.replace(watch, previousWatch)
    .replace('FOREX.com Setup Watch Review', 'FOREX.com OHLC Execution Review')
    .replace('0.9.0-forexcom-watch.1', '0.9.0-forexcom-ohlc.1')).toBe(baseline);
});

it('appends read-only candle coverage and binds it to the byte-identical watch Indicator', () => {
  const generator = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
  const args = [generator, '--audit-watch-runtime'];
  const parent = execFileSync('python3', [...args, '--parent-only'], { encoding: 'utf8' });
  const audit = execFileSync('python3', args, { encoding: 'utf8' });
  expect(parent).toBe(review);
  expect(audit.startsWith(parent)).toBe(true);
  const tail = audit.slice(parent.length);
  expect(tail).toContain(createHash('sha256').update(parent).digest('hex'));
  expect(tail).toContain('"confirmationBodyAtr"');
  expect(tail).toContain("log.info('SINGLE_TARGET_COVERAGE ' + coverage)");
});

it('prioritizes a possible next-close setup and keeps exhausted cases as a fallback', () => {
  const source = `//@version=6
indicator('Single-target setup watch fixture')
${sourceBlock(review, 'type Candidate\n', '\nmethod begin(')}
${sourceBlock(review, 'directionAllowed(', 'planSlotAvailable(')}
strategyName(string id) => id
roundPrice(float value) => math.round_to_mintick(value)
priceText(float value) => str.tostring(value, format.mintick)
bool enableA = true
var int stage = 1
int dir = 1
var int setupBar = 80
var string tradeSide = 'Both'
int expiry = 20
int maxZoneTests = 2
float gapBottom = 95.0
float gapTop = 96.0
float breakLevel = 105.0
float minDisp = 0.7
bool requireCrtDisplacement = false
var Candidate candA = Candidate.new('A_SWEEP_MSS_FVG', true)
var Candidate candB = Candidate.new('B_CRT', true, 1, 1, 99)
var Candidate candD = Candidate.new('D_SNR')
var Candidate candE = Candidate.new('E_DEMAND', true, 1, 1, 96)
var Candidate candF = Candidate.new('F_TREND_PULLBACK', true, 1, 1, 94)
var Candidate candG = Candidate.new('G_AMD')
var Candidate candH = Candidate.new('H_QUASIMODO')
var array<Candidate> candidates = array.from(candA, candB, candD, candE, candF, candG, candH)
${sourceBlock(review, 'singleWatchClose(', 'singleWatchBlock(')}
${watch}
if barstate.isfirst
    candB.trigger := 100.0
    candE.tests := 2
    candE.ready := true
    candF.trigger := 103.0
    [fresh, freshPrice, freshCondition] = singleWatchSetup(100)
    if fresh != 'B_CRT · Buy setup' or freshPrice == '' or freshCondition != 'Close directionally'
        runtime.error('An expired sweep must not hide actionable CRT')
    setupBar := 81
    [sweep, _, _] = singleWatchSetup(100)
    if sweep != 'A_SWEEP_MSS_FVG · Buy setup'
        runtime.error('A sweep still eligible on the next close retains priority')
    stage := 0
    candB.direction := -1
    tradeSide := 'BUY only'
    [pullback, pullbackPrice, _] = singleWatchSetup(100)
    if pullback != 'F_TREND_PULLBACK · Buy setup' or pullbackPrice == ''
        runtime.error('An exhausted ready zone and disabled sell cannot hide the pullback')
    candF.enabled := false
    [exhausted, exhaustedPrice, exhaustedReason] = singleWatchSetup(100)
    if exhausted != 'E_DEMAND · Buy setup' or exhaustedPrice != '' or exhaustedReason != 'Zone retest limit reached'
        runtime.error('Only an exhausted warning is shown when no eligible next-close setup remains')
    tradeSide := 'SELL only'
    candB.setupBar := 80
    candB.ready := true
    [expired, expiredPrice, expiredReason] = singleWatchSetup(100)
    if expired != 'B_CRT · Sell setup' or expiredPrice != '' or expiredReason != 'Setup expires before next close'
        runtime.error('Expiry takes priority over the previous trigger status')
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: 'single-target-setup-watch', source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
});
