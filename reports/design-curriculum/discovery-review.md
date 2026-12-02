# Interview review of recommendations and discovery

| Question ID | Two designs | Case checked against the worked answer |
| --- | --- | --- |
| design-cold-start-recommendations | Regional editorial lists or content-based retrieval with exploration | A listener skips five tracks. Unseen rows supply no negative feedback. Recheck regional rights before serving a cached track. |
| design-ad-frequency | One admission writer per viewer and campaign, or disjoint regional permits | With two confirmed displays, concurrent devices compete for one permit. A missing receipt keeps its slot until 24 hours after the latest possible display. Reach counts unique viewers. |
| design-two-sided-discovery | Per-seller admission budgets or load-sensitive ranking with a separate admission check | A seller pauses after a search. Delivery must check current state. An invitation ID binds one accepted use of capacity. |
| design-federated-ranking | Fuse per-source rank positions or rerank a bounded candidate set | A timely book score of 90 has no common scale with an art score of 0.8. A late source stays outside the frozen result window. |
| design-game-rejoin | Restore an authoritative snapshot or replay recent deltas from a checkpoint | A second device takes control. The old generation cannot change the score. A missing replay log requires a snapshot. |
| design-season-leaderboard | An ordered rank index or score ranges with consistent counts | Moving Ada’s ten-point finish past Bo’s reverses their rank at equal totals. A reader must see one board revision across the affected ranks. |
| design-coupon-campaign | Reserve the winning discount at quote time or issue an indicative quote | At $50, ten dollars beats a 15% discount. A timed-out payment keeps its authorized reservation until reconciliation. A higher checkout price requires approval. |
| design-abuse-report-triage | A prioritised central queue or queues per allegation with a common audit sample | Two thousand coordinated reports cannot establish that the post was spam. Low-priority sampling covers otherwise unseen errors. Status reveals only the reporter’s own receipt. |
