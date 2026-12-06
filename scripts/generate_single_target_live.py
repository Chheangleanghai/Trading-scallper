"""Append read-only live/reload observations to the FOREX.com OHLC Indicator."""

import argparse
from hashlib import sha256
from pathlib import Path
import re


EXPERIMENTS = Path(__file__).resolve().parent.parent / 'pine' / 'experiments'
PARENT = EXPERIMENTS / 'indicator_single_target_forexcom_ohlc_review.pine'
TAIL = EXPERIMENTS / 'single_target_ohlc_live_probe.pine.inc'
OUTPUT = EXPERIMENTS / 'indicator_single_target_forexcom_ohlc_live_probe.pine'
ENCODERS = {
    'bool': 'liveProbeBool', 'float': 'liveProbeNumber', 'int': 'liveProbeInt',
    'time': 'liveProbeInt', 'string': 'liveProbeString', 'timeframe': 'liveProbeString',
    'session': 'liveProbeString',
}


def build() -> bytes:
    parent = PARENT.read_bytes()
    keys = re.findall(r'^(\w+) = input\.(\w+)\(', parent.decode('utf-8'), re.M)
    if not keys or len({name for name, _ in keys}) != len(keys):
        raise ValueError('Unexpected Pine input declarations')
    encoded = []
    for index, (name, kind) in enumerate(keys):
        separator = ',' if index else ''
        encoded.append(f'    settings += \'{separator}"{name}":\' + {ENCODERS[kind]}({name})')
    tail = TAIL.read_text().replace('__PARENT_SHA256__', sha256(parent).hexdigest())
    tail = tail.replace('__SETTINGS_PAYLOAD__', '\n'.join(encoded))
    return parent + tail.encode('utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    output = build()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_bytes() != output:
            raise SystemExit('The OHLC live probe needs regeneration with scripts/generate_single_target_live.py')
    else:
        OUTPUT.write_bytes(output)
