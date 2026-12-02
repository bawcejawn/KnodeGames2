"""Python twin of web/within-worth.js (Block X within 5 / within 10 worth). Integers only. Must agree with the JS byte for
byte (tests/audit/blockx-within-worth.test.mjs). Used by the publish check and the recount."""
PPM = 1000000
RULES = {5: (7, 10, 100), 10: (1, 2, 50)}   # n: (f numerator, f denominator, floor in thousandths)


def worth_thousandths(s_ppm, top_ppm, n, cap):
    if n not in RULES: raise ValueError("within: n must be 5 or 10")
    if not all(type(v) is int for v in (s_ppm, top_ppm, cap)): raise ValueError("within: integer inputs only")
    if s_ppm < 1 or s_ppm >= PPM or top_ppm < s_ppm or top_ppm >= PPM or cap < 1:
        raise ValueError("within: shares must be 1 ... 999,999 ppm with top >= yours, cap >= 1")
    f_num, f_den, floor = RULES[n]
    num = min(top_ppm, cap * s_ppm)
    D = PPM ** n; Q = (PPM - s_ppm) ** n
    top = 1000 * f_num * num * D; bottom = f_den * (D - Q) * PPM
    w = (2 * top + bottom) // (2 * bottom)
    return min(max(w, floor), cap * 1000)


if __name__ == "__main__":
    import json, sys
    print(json.dumps([worth_thousandths(*row) for row in json.load(sys.stdin)]))
