"""Make the pipeline scripts importable as flat modules (they import each other that way)."""
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "pipeline"))
