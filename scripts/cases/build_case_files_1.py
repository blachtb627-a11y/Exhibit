# Builds src/content/packs/case-files-1/file-NN.json from the source text in
# case_files_1_part1.py and case_files_1_part2.py. Run from the repo root:
#   python3 scripts/cases/build_case_files_1.py
# The correct option is written first in the source; here it is moved to a
# varied position so players can't learn a pattern.
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here))
from case_files_1_part1 import CASES as PART1  # noqa: E402
from case_files_1_part2 import CASES as PART2  # noqa: E402

out = here.parent.parent / "src/content/packs/case-files-1"
out.mkdir(parents=True, exist_ok=True)
LABELS = "ABCD"
# The rounds played, in order (src/lib/game.ts ROUND_KEYS). The source text
# keeps every question written, so rounds can be swapped back in later.
ROUNDS = ["what", "who", "how", "caught"]
# Answers shown per round (src/lib/game.ts OPTION_COUNT): the correct one plus
# the first wrong ones listed in the source.
OPTIONS = 4

for n, case in enumerate(PART1 + PART2, start=1):
    questions = []
    played = [q for q in case["questions"] if q[0] in ROUNDS]
    assert [q[0] for q in played] == ROUNDS, (n, [q[0] for q in played])
    for qi, (key, prompt, options, exhibits) in enumerate(played):
        assert len(options) >= OPTIONS, (n, key)
        assert len(exhibits) == 4, (n, key)
        pos = (n * 7 + qi * 5) % OPTIONS
        correct, wrong = options[0], options[1:OPTIONS]
        opts = wrong[:pos] + [correct] + wrong[pos:]
        questions.append({
            "key": key,
            "prompt": prompt,
            "options": opts,
            "correct_index": pos,
            "exhibits": [{"label": LABELS[i], "type": t, "text": text} for i, (t, text) in enumerate(exhibits)],
        })
    data = {
        "id": f"file-{n:02d}",
        "number": n,
        "publish_date": "",
        "title": case["title"],
        "difficulty": case["difficulty"],
        "status": "live",
        "search_terms": case["search_terms"],
        "questions": questions,
        "case_file": case["case_file"],
    }
    path = out / f"file-{n:02d}.json"
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(path.relative_to(here.parent.parent))
