"""Rebuild and re-import the slab; uses the shared Forma/Blender pack pipeline."""
from pathlib import Path
import runpy

runpy.run_path(str(Path(__file__).with_name('build_pack.py')))['main'](['floor-slab'])
