#!/usr/bin/env python3
"""Make a checkout with the iOS port applied testable with `cargo test --lib` on Linux.

Run after scripts/ios_apply_port.sh, in a copy or in CI. Modules marked
`cfg(any(target_os = "ios", test))` compile in tests everywhere. Those that exist on iOS only don't,
so their commands are taken out of `generate_handler!`.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

IOS_ONLY_MOD_RE = re.compile(r'#\[cfg\(target_os = "ios"\)\]\n(?:pub )?mod (\w+);')


def without_ios_commands(source: str) -> tuple[str, int]:
    """The text of lib.rs without the commands of modules that only iOS compiles, and how many there were."""
    names = IOS_ONLY_MOD_RE.findall(source)
    if not names:
        return source, 0
    return re.subn(rf"^[ \t]*(?:{'|'.join(names)})::[\w:]+,\n", "", source, flags=re.MULTILINE)


def main() -> int:
    lib = Path(__file__).resolve().parent.parent / "src-tauri" / "src" / "lib.rs"
    source, count = without_ios_commands(lib.read_text(encoding="utf-8"))
    if not count:
        print("ios_host_tests: no iOS commands in lib.rs, is the port applied?", file=sys.stderr)
        return 1
    lib.write_text(source, encoding="utf-8", newline="\n")
    print(f"ios_host_tests: left {count} iOS commands out")
    return 0


if __name__ == "__main__":
    sys.exit(main())
