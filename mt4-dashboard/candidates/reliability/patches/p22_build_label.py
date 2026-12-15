#!/usr/bin/env python3
"""Patch 22 for candidate f: the build label of the follow-up (By magic pairs, pending references by generation, generation age, unavailable coverage, separate labels, open-only inventory)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep("const DASH_BUILD = 'v160-f (2026-12-15)';", "const DASH_BUILD = 'v161-f (2026-12-15)';", name='build label')
P.save()
