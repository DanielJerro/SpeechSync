from __future__ import annotations

import re
from dataclasses import dataclass


def normalize_words(text: str) -> list[str]:
    cleaned = re.sub(r"[^\w\s']", " ", text.lower())
    return [tok for tok in cleaned.split() if tok]


def normalize_chars(text: str) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text.lower().strip())
    return list(cleaned)


@dataclass(frozen=True)
class AccuracyBreakdown:
    substitutions: int
    deletions: int
    insertions: int
    reference_words: int
    wer_percent: float
    cer_percent: float


def _levenshtein_ops(ref: list[str], hyp: list[str]) -> tuple[int, int, int]:
    n, m = len(ref), len(hyp)
    if n == 0:
        return (0, 0, m)
    dp: list[list[tuple[int, int, int, int]]] = [
        [(0, 0, 0, 0) for _ in range(m + 1)] for _ in range(n + 1)
    ]
    for i in range(1, n + 1):
        dp[i][0] = (i, 0, i, 0)
    for j in range(1, m + 1):
        dp[0][j] = (j, 0, 0, j)

    for i in range(1, n + 1):
        for j in range(1, m + 1):
            if ref[i - 1] == hyp[j - 1]:
                dp[i][j] = dp[i - 1][j - 1]
            else:
                sub_c, sub_s, sub_d, sub_i = dp[i - 1][j - 1]
                del_c, del_s, del_d, del_i = dp[i - 1][j]
                ins_c, ins_s, ins_d, ins_i = dp[i][j - 1]
                dp[i][j] = min(
                    [
                        (sub_c + 1, sub_s + 1, sub_d, sub_i),
                        (del_c + 1, del_s, del_d + 1, del_i),
                        (ins_c + 1, ins_s, ins_d, ins_i + 1),
                    ],
                    key=lambda x: x[0],
                )
    _, s, d, ins = dp[n][m]
    return s, d, ins


def compute_wer_and_cer(reference_text: str, hypothesis_text: str) -> AccuracyBreakdown:
    """
    Compute exact Word Error Rate and Character Error Rate:
    WER = ((S + D + I) / N_words) * 100
    CER = ((S_c + D_c + I_c) / N_chars) * 100
    """
    ref_w = normalize_words(reference_text)
    hyp_w = normalize_words(hypothesis_text)
    s, d, ins = _levenshtein_ops(ref_w, hyp_w)
    n_words = len(ref_w)
    wer = 0.0 if (n_words == 0 and len(hyp_w) == 0) else (100.0 if n_words == 0 else ((s + d + ins) / n_words) * 100.0)

    ref_c = normalize_chars(reference_text)
    hyp_c = normalize_chars(hypothesis_text)
    cs, cd, cins = _levenshtein_ops(ref_c, hyp_c)
    n_chars = len(ref_c)
    cer = 0.0 if (n_chars == 0 and len(hyp_c) == 0) else (100.0 if n_chars == 0 else ((cs + cd + cins) / n_chars) * 100.0)

    return AccuracyBreakdown(
        substitutions=s,
        deletions=d,
        insertions=ins,
        reference_words=n_words,
        wer_percent=round(wer, 2),
        cer_percent=round(cer, 2),
    )
