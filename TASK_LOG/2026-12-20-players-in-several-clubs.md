# Let match-point players be in several clubs
Date: 2026-12-20
Status: done
What: A player has one card per club, linked by `players.person_id`; finished results from all their clubs now feed ratings and match-making. Organizers add or link players from clubs they run, or by a 7-day player code; names from clubs they aren't in stay hidden. Verified on scratch Postgres and in a browser. Migration 0003 still has to be run on the real Supabase project; nothing committed.
Files: match-point/supabase/migrations/0003_players_in_several_clubs.sql, match-point/src/data/ (links, snapshot, view, store, db, schemas, types, errors), match-point/src/lib/ (actions, ui), match-point/src/components/app/ (sheets-links, sheets-players, sheets, setup), match-point/DESIGN.md, match-point/README.md, match-point/CLAUDE.md
