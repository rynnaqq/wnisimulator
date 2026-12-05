# Automatic skipped turns and Indonesian program cards

The requested behavior is already approved for implementation and publication.

1. Consume skip effects at the beginning of the affected player's scheduled turn in the authoritative engine. Advance through consecutive skips without recursion, preserve turn/round counters, and restore Planet Bekasi without resolving its return tile. Do not cancel an unfinished card, debt, purchase, or jail decision.
2. Resume old saved `skip_turn` checkpoints once through the existing server normalization/CAS path. Preserve compatibility with old clients and private admin actions.
3. Add 40 distinct cards: 20 per deck, each with 14 negative and six positive scenarios. Cover KOPDES, MBG, other programs, and Indonesian forest/land fires using dated primary sources. Personal scenes and amounts remain explicit game fiction. Preserve all 240 existing card mechanics.
4. Clarify automatic skipping in effect descriptions/rules and update catalog counts. Preserve board sizing, city wage snapshots, account behavior, and admin privacy.
5. Verify engine edge cases, cloud concurrency/idempotency, card branches, browser presentation, types, build, and Edge Function checks. Publish the checked game backend and standalone Pages build, verify the custom domain, and clean only synthetic test records.
