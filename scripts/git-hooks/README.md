# Git hook chainers

These wrappers chain to `$(git rev-parse --git-common-dir)/hooks/<name>`:

`applypatch-msg`, `pre-applypatch`, `post-applypatch`, `pre-commit`,
`pre-merge-commit`, `prepare-commit-msg`, `commit-msg`, `post-commit`,
`pre-rebase`, `post-checkout`, `post-merge`, `post-rewrite`,
`reference-transaction`, `pre-auto-gc`, `sendemail-validate`,
`fsmonitor-watchman`, `post-index-change`, `p4-changelist`,
`p4-prepare-changelist`, `p4-post-changelist`, and `p4-pre-submit`.

Server-side hooks are skipped: `pre-receive`, `update`, `proc-receive`,
`post-receive`, and `post-update`. `push-to-checkout` is also skipped because
the presence of any hook with that name replaces Git's built-in `updateInstead`
checkout.
