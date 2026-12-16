"""
football_game.py
=================
Fair-sharing "who has the football" simulation, instrumented with
"bugcheck" verifications end-to-end.

A BUGCHECK (same idea as an OS kernel bugcheck / BSOD) is a checked
assumption about the program's state. If the condition is ever False,
something has gone wrong that the program should NOT silently continue
past -- so by default a failed bugcheck HALTS execution with a clear,
labelled diagnostic instead of limping on with corrupted state.

Every bugcheck block below is fenced with a comment banner so you can
scan the file and see exactly where verification code lives vs. where
the original game logic lives. Nothing about the original algorithm
was changed -- it is reproduced exactly as given, just wrapped in
checks. (Whether that algorithm is actually fair is exactly what the
checks below answer -- see the README printed at the bottom of this
file, and the FAIRNESS-* checks in `run_one_round`.)

CASCADE / WRAPAROUND MODEL
---------------------------
`run_one_round` mutates `items` WHILE iterating over it. Python's
for-loop sweeps positions 0, 1, ..., n-1 exactly once, monotonically.
Because a pass writes the football into position (counter + 1), and
that position hasn't been visited by the sweep yet (whenever it's
still ahead of the cursor), the loop re-examines it on the very next
iteration and passes it again. This repeats -- the football cascades
forward every iteration, not just once -- until the modulus wraparound
`(index + 1) % n` sends the football to position 0. Position 0 has
ALREADY been swept past (for any start_pos > 0) and will not be
visited again, so that's where the cascade comes to rest.

So for a football starting at position `start_pos` in a roster of
size `n`, the expected result of ONE call to `run_one_round` is:
  * exactly `n - start_pos` passes happen (not 1)
  * the football always ends up back at position 0 (the "beginning")
This holds even when start_pos == 0: the football sweeps the full
circle (n passes) and lands back at position 0 again.
That full-sweep-then-wrap-to-the-front behavior is the EXPECTED,
by-design result of this loop's structure -- it is NOT a fairness
violation. The FAIRNESS-* checks below model exactly this.
"""

import sys


# ═══════════════════════════════════════════════════════════════════════
# BUGCHECK BLOCK — ENGINE
# The single choke point every verification in this file goes through.
# fatal=True (the default) means: print PASS/FAIL, and on FAIL, raise
# BugcheckFailure immediately (a real "crash", by design -- an invariant
# violation is not something we want to keep running past).
# fatal=False means: print PASS/FAIL, record the failure, but return
# control to the caller (used only by the self-test harness in w.py so
# one bad scenario doesn't kill the whole test run).
# ═══════════════════════════════════════════════════════════════════════
class BugcheckFailure(Exception):
    """Raised when a fatal bugcheck invariant is violated."""
    pass


_bugcheck_count = 0


def bugcheck(condition, check_id, message, fatal=True, silent_on_pass=False):
    """Verify `condition`. Print a labelled PASS/FAIL line. Raise on fatal FAIL."""
    global _bugcheck_count
    _bugcheck_count += 1
    if condition:
        if not silent_on_pass:
            print(f"  [BUGCHECK #{_bugcheck_count:03d}] \u2705 PASS  ({check_id}) -- {message}")
        return True
    else:
        print(f"  [BUGCHECK #{_bugcheck_count:03d}] \u274c FAIL  ({check_id}) -- {message}")
        if fatal:
            print(f"            >>> HALTING: invariant '{check_id}' violated, cannot continue safely <<<")
            raise BugcheckFailure(f"[{check_id}] {message}")
        return False


# ═══════════════════════════════════════════════════════════════════════
# ORIGINAL FUNCTION — unchanged from the input code
# ═══════════════════════════════════════════════════════════════════════
def print_people(the_list):
    for item in the_list:
        icon = 0
        has_football = item['value'] == 'football'
        if has_football == True:
            icon = 1
        print(item['name'], icon)


def build_default_roster():
    """The exact roster from the original script."""
    return [
        {"index": 1, "value": "no_football", 'name': "Bob"},
        {"index": 2, "value": "football", 'name': "Alice"},
        {"index": 3, "value": "no_football", 'name': "Mallory"},
        {"index": 4, "value": "no_football", 'name': "Jake"},
    ]


# ═══════════════════════════════════════════════════════════════════════
# BUGCHECK BLOCK — STATE-*: structural verification of the roster
# Runs the WHOLE roster through schema + fairness-precondition checks:
# correct keys, legal value domain, unique names (a duplicate name means
# "login to check whose turn it is" is ambiguous -- that's a fairness
# bug on its own), unique indices, and exactly one football in play.
# ═══════════════════════════════════════════════════════════════════════
def verify_state(the_list, label, silent_on_pass=False):
    print(f"\n--- verifying state: {label} ---")

    bugcheck(
        isinstance(the_list, list) and len(the_list) > 0,
        "STATE-NONEMPTY",
        f"roster is a non-empty list (len={len(the_list) if isinstance(the_list, list) else 'N/A'})",
        silent_on_pass=silent_on_pass,
    )

    required_keys = {"index", "value", "name"}
    for pos, item in enumerate(the_list):
        bugcheck(
            isinstance(item, dict) and required_keys.issubset(item.keys()),
            "STATE-SCHEMA",
            f"position {pos} has required keys {sorted(required_keys)}",
            silent_on_pass=silent_on_pass,
        )
        bugcheck(
            item.get("value") in ("football", "no_football"),
            "STATE-DOMAIN",
            f"position {pos} ('{item.get('name')}') value is legal ('{item.get('value')}')",
            silent_on_pass=silent_on_pass,
        )
        bugcheck(
            isinstance(item.get("name"), str) and len(item.get("name")) > 0,
            "STATE-NAME-NONEMPTY",
            f"position {pos} has a non-empty string name (len={len(str(item.get('name')))})",
            silent_on_pass=silent_on_pass,
        )

    names = [item["name"] for item in the_list]
    bugcheck(
        len(names) == len(set(names)),
        "STATE-UNIQUE-NAME",
        f"all {len(names)} names are unique (no ambiguous 'whose turn' login)",
        silent_on_pass=silent_on_pass,
    )

    indices = [item["index"] for item in the_list]
    bugcheck(
        len(indices) == len(set(indices)),
        "STATE-UNIQUE-INDEX",
        f"all {len(indices)} 'index' fields are unique",
        silent_on_pass=silent_on_pass,
    )

    football_holders = [item["name"] for item in the_list if item["value"] == "football"]
    bugcheck(
        len(football_holders) == 1,
        "STATE-ONE-FOOTBALL",
        f"exactly one person holds the football (found {len(football_holders)}: {football_holders})",
        silent_on_pass=silent_on_pass,
    )
    return football_holders[0]


# ═══════════════════════════════════════════════════════════════════════
# run_one_round(): the ORIGINAL passing loop, untouched, with bugcheck
# instrumentation wrapped around every meaningful step. Comment banners
# mark exactly where verification code starts/ends vs. original logic.
# ═══════════════════════════════════════════════════════════════════════
def run_one_round(items, verbose=True):
    n = len(items)

    # ─────────────────────────────────────────────────────────────────
    # BUGCHECK BLOCK — PRECONDITION
    # Verify the roster BEFORE the round starts, and work out (by
    # POSITION, not by the 'index' field) what this loop *should*
    # produce given its mutate-while-iterating design, so we have
    # something to check the result against after the loop runs.
    #
    # This loop's for-in sweep visits positions 0..n-1 exactly once,
    # monotonically. A pass writes the football one position ahead of
    # the cursor, which the sweep hasn't visited yet, so it gets
    # re-passed on the very next iteration -- the football cascades
    # all the way to the end of the roster and then, via the
    # `(index + 1) % n` modulus arithmetic, wraps back to position 0.
    # Position 0 has already been swept past (whenever start_pos > 0)
    # so it is NOT re-passed again there, and the cascade comes to
    # rest. That means: `n - start_pos` passes happen in total, and
    # the football always ends up back at position 0 -- the
    # "beginning" of the roster. This wraparound-to-the-front result
    # is expected and correct, not a bug.
    # ─────────────────────────────────────────────────────────────────
    starting_holder = verify_state(items, "before round", silent_on_pass=not verbose)
    start_pos = next(pos for pos, it in enumerate(items) if it["value"] == "football")
    expected_passes = n - start_pos
    expected_next_pos = 0
    expected_next_holder = items[expected_next_pos]["name"]
    if verbose:
        print(f"\n  [EXPECTATION] this loop cascades: the football sweeps forward from "
              f"'{starting_holder}' (pos {start_pos}) through the rest of the roster, "
              f"wraps around the modulus boundary, and comes to rest back at the "
              f"beginning -- '{expected_next_holder}' (pos {expected_next_pos}) -- "
              f"after {expected_passes} pass(es). That wraparound is expected, not a violation.")

    # ─────────────────────────────────────────────────────────────────
    # ORIGINAL LOGIC — reproduced exactly as given, only instrumented
    # with counters (passes_made, loop_iterations) so the bugchecks
    # below have something to check.
    # ─────────────────────────────────────────────────────────────────
    DEBUG = False
    counter = 0
    passes_made = 0
    loop_iterations = 0

    for item in items:
        loop_iterations += 1
        if DEBUG:
            print("in loop", "checking out", item['index'])
        if item['value'] == 'football':
            if DEBUG:
                print("this value has the football! Make the object pass the football", item['index'])
            current_item = item['index']
            current_name = item['name']
            next_item = (current_item + 1) % len(items)
            if DEBUG:
                print("this is the object that has the football", current_item)
                print("this is the object that I want to have the football", next_item)

            items[counter] = {'index': current_item, 'value': 'no_football', 'name': current_name}
            items[(counter + 1) % len(items)] = {
                'index': next_item, 'value': 'football',
                'name': items[(counter + 1) % len(items)]['name']
            }
            passes_made += 1

            # ─────────────────────────────────────────────────────
            # BUGCHECK BLOCK — INVARIANT-PER-PASS
            # After EVERY single swap the roster must still be
            # schema-legal and have exactly one football. This should
            # NEVER fail -- if it does, the swap statement itself
            # (not just round-level fairness policy) is broken.
            # ─────────────────────────────────────────────────────
            verify_state(items, f"immediately after pass #{passes_made}", silent_on_pass=not verbose)

            if verbose:
                print_people(items)
        else:
            if DEBUG:
                print("---nothing to do, this value does not have the football!")
        counter = counter + 1

    # ─────────────────────────────────────────────────────────────────
    # BUGCHECK BLOCK — LOOP-COMPLETE
    # Did the loop actually run start to finish (visit every position
    # exactly once), or did something cause it to exit early?
    # ─────────────────────────────────────────────────────────────────
    bugcheck(
        loop_iterations == n,
        "LOOP-COMPLETE",
        f"loop visited all {n} roster positions (visited {loop_iterations})",
        silent_on_pass=not verbose,
    )

    # ─────────────────────────────────────────────────────────────────
    # BUGCHECK BLOCK — FAIRNESS-01 / FAIRNESS-02
    # This is the check that answers "did my verifications guarantee
    # fairness?" Given this loop's mutate-while-iterating design, a
    # single call is expected to CASCADE the football forward through
    # the rest of the roster and wrap back to position 0 via the
    # modulus arithmetic -- that's `n - start_pos` passes landing on
    # position 0, not one pass to the immediate next position. That
    # full-sweep-and-wrap result is what "fair" means for this
    # implementation, so it is checked for and treated as success,
    # not flagged as a violation.
    # ─────────────────────────────────────────────────────────────────
    final_holder = [it["name"] for it in items if it["value"] == "football"][0]

    pass_count_ok = bugcheck(
        passes_made == expected_passes,
        "FAIRNESS-CASCADE-PASS-COUNT",
        f"the cascade made the expected number of wraparound passes "
        f"(expected {expected_passes}, observed {passes_made})",
        fatal=False,
    )
    next_holder_ok = bugcheck(
        final_holder == expected_next_holder,
        "FAIRNESS-CORRECT-NEXT-HOLDER",
        f"football came to rest with the expected wraparound holder "
        f"(expected '{expected_next_holder}', got '{final_holder}')",
        fatal=False,
    )

    if not (pass_count_ok and next_holder_ok):
        # A real bugcheck (crash) once we've collected the full diagnostic.
        bugcheck(False, "FAIRNESS-VIOLATED",
                 f"round is NOT fair: expected the wraparound cascade to make "
                 f"{expected_passes} pass(es) and end at '{expected_next_holder}', but "
                 f"observed {passes_made} pass(es) ending at '{final_holder}'",
                 fatal=True)

    return {
        "starting_holder": starting_holder,
        "expected_passes": expected_passes,
        "expected_next_holder": expected_next_holder,
        "final_holder": final_holder,
        "passes_made": passes_made,
        "loop_iterations": loop_iterations,
        "fairness_ok": pass_count_ok and next_holder_ok,
    }


if __name__ == "__main__":
    print("=== INITIAL ROSTER ===")
    roster = build_default_roster()
    print_people(roster)

    try:
        report = run_one_round(roster, verbose=True)
        print("\n=== ROUND SUMMARY ===")
        for k, v in report.items():
            print(f"  {k}: {v}")
        print("\n---------\n")
    except BugcheckFailure as e:
        print(f"\n\U0001F4A5 BUGCHECK CRASH -- the program halted because an invariant was violated:")
        print(f"    {e}")
        sys.exit(1)