"""Resume source references through the requested CLIProxyAPI helper, never with placeholders."""
import argparse
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from PIL import Image

SOURCE = Path(__file__).resolve().parent
CATALOG = json.loads((SOURCE / 'catalog.json').read_text(encoding='utf-8'))
WRAPPER = Path.home() / '.hermes/scripts/rygel-imagegen.py'
STYLE = ('Isolated three-quarter industrial design reference for a premium obsidian '
         'skyscraper at night. Black and graphite materials, controlled reflections, '
         'thin-film blue-violet accents on small metal hardware where appropriate. '
         'Bright neutral studio rim lighting so dark surfaces are legible. Include the entire '
         'object with generous margin. True transparent background; no stage, floor, cast '
         'shadow, extra objects, frame, callout or watermark. Subject: ')
FLAGS = ['--transparent', '--model', 'gpt-image-2.5-sunburst', '--quality', 'max']


def alpha_gate(path):
    with Image.open(path) as image:
        if image.format != 'PNG' or image.mode != 'RGBA':
            raise ValueError(f'{path}: expected RGBA PNG')
        a = image.getchannel('A')
        w, h = a.size
        clear = a.histogram()[0]
        opaque = sum(a.histogram()[248:])
        if not (min(a.getpixel(c) for c in [(0, 0), (w-1, 0), (0, h-1), (w-1, h-1)]) == 0
                and max(a.getpixel(c) for c in [(0, 0), (w-1, 0), (0, h-1), (w-1, h-1)]) < 12
                and clear > w*h*.03 and opaque > w*h*.015):
            raise ValueError(f'{path}: invalid cutout: {clear=} {opaque=} {a.getextrema()}')
        return w, h, a.getextrema()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--scratch', type=Path, required=True)
    p.add_argument('--jobs', type=int, default=1, choices=range(1, 7))
    p.add_argument('ids', nargs='*', choices=None)
    args = p.parse_args()
    ids = args.ids or list(CATALOG)
    args.scratch.mkdir(parents=True, exist_ok=True)
    pending = []
    for aid in ids:
        out = SOURCE / 'references' / CATALOG[aid].get('refFile', f'{aid}.png')
        if out.is_file():
            print(f'KEEP {aid} {alpha_gate(out)}', flush=True)
        elif 'subject' not in CATALOG[aid]:
            raise FileNotFoundError(out)
        else:
            pending.append(aid)
    if not pending:
        return 0
    subprocess.run([sys.executable, str(WRAPPER), '--check'], check=True)

    def generate(aid):
        attempt = Path(tempfile.mkdtemp(prefix=f'{aid}-', dir=args.scratch))
        result = subprocess.run([sys.executable, str(WRAPPER), STYLE + CATALOG[aid]['subject'],
                                 *FLAGS, '-n', aid, '-o', str(attempt)],
                                capture_output=True, text=True, encoding='utf-8', errors='replace')
        (attempt / 'attempt.log').write_text(result.stdout + result.stderr, encoding='utf-8')
        if result.returncode:
            raise RuntimeError(f'{aid}: helper exit={result.returncode}; {result.stdout[-1000:]} {result.stderr[-500:]}')
        files = list(attempt.glob('*.png'))
        if len(files) != 1:
            raise RuntimeError(f'{aid}: expected one PNG in {attempt}, found {len(files)}')
        checks = alpha_gate(files[0])
        out = SOURCE / 'references' / CATALOG[aid].get('refFile', f'{aid}.png')
        with files[0].open('rb') as src, out.open('xb') as dest:
            shutil.copyfileobj(src, dest)
        if files[0].read_bytes() != out.read_bytes():
            raise RuntimeError(f'{aid}: published PNG differs from image response')
        print(f'PASS {aid} {checks} source={files[0]}', flush=True)

    fail = False
    queue = iter(pending)
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        jobs = set()
        for _ in range(args.jobs):
            if aid := next(queue, None):
                jobs.add(pool.submit(generate, aid))
        while jobs:
            done, jobs = wait(jobs, return_when=FIRST_COMPLETED)
            for task in done:
                try:
                    task.result()
                except Exception as error:
                    print(f'FAIL {error}', file=sys.stderr, flush=True)
                    fail = True
            if not fail:
                for _ in done:
                    if aid := next(queue, None):
                        jobs.add(pool.submit(generate, aid))
    return int(fail)


if __name__ == '__main__':
    sys.exit(main())
