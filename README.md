# Block 3.3 Life Cycle 2

A weekly study site for the batch: one card per week, practice mode on past paper questions with the key and the reasoning after each answer.

Plain HTML, CSS and JavaScript, no build step. Each week adds a `weekN.js` question file.

## Optional accounts and leaderboard

Off until a Supabase project is connected. Nothing breaks without it.

1. Create a free project at supabase.com.
2. SQL Editor, new query, paste all of `supabase/setup.sql`, Run.
3. Project Settings, API: copy the Project URL and the anon public key into `config.js`.
4. Push. The account button and the leaderboard switch on by themselves.

The anon key is public by design. The tables allow nothing directly, the site can only call the functions in `setup.sql`.
