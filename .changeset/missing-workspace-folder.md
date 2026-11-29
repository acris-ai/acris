---
"@acrisai/cli": patch
---

A `--workspace` or `ACRIS_WORKSPACE` folder that does not exist now gives a clear error instead of `ENOENT`. `acris new` creates the folder when it does not exist yet.
