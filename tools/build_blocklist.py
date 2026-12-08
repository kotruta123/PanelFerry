"""Extract exact hosts and literal URL prefixes from an EasyList release."""
import re
import sys
from pathlib import Path


RULE = re.compile(r"(@@)?\|\|([a-z0-9]+(?:[.-][a-z0-9]+)+)(\^|/[a-z0-9%_/.~+=,&?@-]+)", re.I)


def main(source, destination):
    lines = Path(source).read_text(encoding="utf-8").splitlines()
    version = next(line.removeprefix("! Version: ") for line in lines if line.startswith("! Version: "))
    rules = set()
    for line in lines:
        match = RULE.fullmatch(line)
        if match:
            exception, host, path = match.groups()
            if path == "^":
                path = ""
            rules.add(("-" if exception else "+") + host.lower() + path.lower())
    header = [
        "# Based on EasyList " + version + " by The EasyList authors (https://easylist.to/)",
        "# Modified by Panel Ferry to keep unconditional host rules and literal URL prefixes.",
        "# CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/)",
        "# Source list: https://easylist.to/easylist/easylist.txt",
    ]
    Path(destination).write_text("\n".join(header + sorted(rules)) + "\n", encoding="utf-8")
    print(f"Extracted {len(rules):,} network rules from EasyList {version}")


if __name__ == "__main__":
    main(*sys.argv[1:])
