# Submission remediation plan

The audit found a live administrator password in reachable README history, including the default branch. The reviewed implementation and documentation have since been merged into default `main`; the exposed password is omitted from its current README, but historical exposure remains. The application and Neon records do not need rebuilding or resetting.

## Prepared changes

- Remove the password from the current submission branch's README and point to the ignored local credentials file.
- Add the required root architecture document, AI usage log, feature status, environment-template guidance and explicit test-access instructions.
- Preserve the existing REST paths and runtime function identifiers.
- Record a fresh anonymous browser check, redacted history scan and limited contract checks.
- Keep the complete historic failures and provider limits distinct from current passing checks.

## Execution after owner approval

1. Generate a replacement admin password directly into a restricted ignored local file. Update only the known administrator's stored hash in Neon, preserving identity, roles and all match data. Update the ignored access file. Existing bearer sessions must also be considered; password rotation alone does not immediately revoke already issued stateless tokens.
2. Verify the replacement login and reject the old password without printing either credential. Supply reviewer/admin access privately, not in a committed README.
3. Create a private backup of all remote refs. In an isolated mirror, replace the exposed value in every affected blob while preserving all unrelated content. Run Gitleaks and exact-value scans over that candidate. Review changed refs, file diffs and the known placeholder false positive before publishing anything.
4. After explicit approval of the rewritten result, update the affected remote refs with checked expected old ref IDs; do not blindly overwrite newly arrived owner commits. Arrange cleanup of cached/unreachable pull-request views where necessary and notify collaborators to resynchronize clones. No database, Vercel project or unrelated credential is deleted by Git-history cleanup.
5. Preserve the now-published `main` implementation/docs, checks and current provider limitations through cleanup. Confirm GitHub's rendered default README and live project link again afterward.
6. Rescan all fetched published refs and the current tree. Report the actual scan scope and findings; do not claim that third-party forks or retained caches have been erased without evidence.

Password/session changes and history rewriting are pending approval. No paid upgrade, security-setting change or force-push has been executed. A normal default-branch publication merge was authorized and completed separately.
