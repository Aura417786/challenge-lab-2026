"""Alternate single-word substitutions, independent of the acoustic scores."""

from reeldata import draw


def swapped(first, other, key, variant=0):
    a, b = first.split(), other.split()
    if not a or not b or type(variant) is not int or variant < 0:
        raise ValueError("Bad word proposal")
    index = int(draw(f"spot/{variant}/{key}")[:12], 16) % len(a)
    target = a[index]
    # Use the order in the partner line as a deterministic tie breaker.
    alt = [w for w in b if w != target]
    if not alt:
        raise ValueError("Identical word")
    a[index] = min(alt, key=lambda word: abs(len(word) - len(target)))
    return index, " ".join(a)
