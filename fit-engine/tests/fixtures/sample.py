def rank_candidates(scores):
    """Sort candidates by a synthetic relevance score."""
    return sorted(scores, key=lambda s: s.relevance_score, reverse=True)
